import { z } from "zod";
import { fetchToolModel, type AgentMessage, type ToolModel, type ToolSpec } from "./agent";
import type { ConversationTurn } from "./conversation-context";
import { getSetting } from "./db";
import { isVisitorEscalation } from "./escalate";
import { chatModelName, temperatureFor } from "./graph";
import type { HelpCenter } from "./help-center";
import type { RagResult } from "./rag";
import { modelBudgetLeft, recordModelCall } from "./rate-limit";
import { withSpan } from "./trace";
import { fetchPublic, publicUrl, type PublicReply } from "./web-import";

/*
 * Lookups: things a business lets the chat read from its own system, such as an order's status.
 * The model only picks the lookup and copies the customer's reference out of their message. The
 * reply is the owner's template filled from the JSON the address returns, so what the address
 * sends back never reaches a model and can't steer one.
 */

export const LOOKUPS_SETTING = "lookups";
export const MAX_LOOKUPS = 5;
const MAX_VALUE = 100;
const MAX_FIELD = 200;
const MAX_REPLY = 1_000;

export const Lookup = z.object({
  /** "Order status" */
  name: z.string().trim().min(2, "name it").max(40),
  /** When the chat should use it: "The customer asks where their order is." */
  when: z.string().trim().min(5, "say when to use it").max(200),
  /** What the customer has to give: "order number". */
  asks: z.string().trim().min(2, "say what the customer gives").max(60),
  /** Where to read it, with {value} where the customer's reference goes. */
  url: z
    .string()
    .trim()
    .max(500)
    .refine((url) => url.includes("{value}"), "put {value} in the address where the customer's reference goes")
    .refine((url) => {
      try {
        publicUrl(url.replaceAll("{value}", "x"));
        // {value} belongs in the path or query; in the host, a customer could pick the server.
        return /^https?:\/\//i.test(url) && !new URL(url).origin.includes("{");
      } catch {
        return false;
      }
    }, "use a public http or https address"),
  /** "Order {value} is {status}. It should arrive {delivery.eta}." */
  reply: z.string().trim().min(1, "write the reply").max(500),
});
export type Lookup = z.infer<typeof Lookup>;

export const Lookups = z
  .array(Lookup)
  .max(MAX_LOOKUPS, `At most ${MAX_LOOKUPS} lookups.`)
  .refine((list) => new Set(list.map((l) => l.name.toLowerCase())).size === list.length, "Two lookups share a name.");

export async function getLookups(businessId: string): Promise<Lookup[]> {
  const saved = await getSetting(businessId, LOOKUPS_SETTING);
  if (!saved) return [];
  const parsed = Lookups.safeParse(JSON.parse(saved));
  return parsed.success ? parsed.data : [];
}

/** The template with each {field} read from `data` ("a.b" reaches into objects). Undefined when a field is missing. */
export function fillTemplate(template: string, data: unknown, value: string): string | undefined {
  let missing = false;
  const filled = template.replace(/\{([\w.]+)\}/g, (_, path: string) => {
    let at: unknown = path === "value" ? value : data;
    if (path !== "value") {
      for (const key of path.split(".")) {
        at = at !== null && typeof at === "object" && Object.hasOwn(at, key) ? (at as Record<string, unknown>)[key] : undefined;
      }
    }
    if (typeof at !== "string" && typeof at !== "number" && typeof at !== "boolean") {
      missing = true;
      return "";
    }
    // Control characters out, so a field can't break the chat's layout.
    return String(at).replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, MAX_FIELD);
  });
  return missing ? undefined : filled.slice(0, MAX_REPLY);
}

function routerSystem(businessName: string, lookups: Lookup[]): string {
  const list = lookups.map((l) => `- "${l.name}": ${l.when} Needs the customer's ${l.asks}.`).join("\n");
  return `You route messages in the ${businessName} support chat. The business can look these up for a customer:
${list}
If the customer's latest message asks for one of them, call look_up with its name and the reference copied exactly as the customer wrote it. Use an empty value when they haven't given the reference yet. If the assistant just asked for a reference and the latest message supplies it, call look_up. For anything else, call no_lookup. Never guess, complete, or invent a reference.`;
}

function routerTools(lookups: Lookup[]): ToolSpec[] {
  return [
    {
      type: "function",
      function: {
        name: "look_up",
        description: "Look something up for the customer.",
        parameters: {
          type: "object",
          properties: {
            name: { type: "string", enum: lookups.map((l) => l.name) },
            value: { type: "string", description: "The customer's reference, exactly as they wrote it, or empty." },
          },
          required: ["name", "value"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "no_lookup",
        description: "The message doesn't ask for any of the lookups.",
        parameters: { type: "object", properties: {} },
      },
    },
  ];
}

const LookUpArgs = z.object({ name: z.string(), value: z.string().trim().max(MAX_VALUE) });

const answered = (answer: string): RagResult => ({ answer, citations: [], confident: true, usedLlm: true, escalated: false });

/**
 * Answers from one of the business's lookups when the message asks for it. Undefined means
 * "not a lookup, or it didn't work": the caller then answers the usual way, which opens a
 * ticket when the help center can't help.
 */
export async function answerFromLookup(options: {
  lookups: Lookup[];
  businessName: string;
  question: string;
  history: ConversationTurn[];
  model: ToolModel;
  fetch?: (address: string, accept: string) => Promise<PublicReply>;
}): Promise<RagResult | undefined> {
  const { lookups, question, history } = options;
  // Someone asking for a person gets one, whatever else the message mentions.
  if (lookups.length === 0 || isVisitorEscalation(question)) return undefined;

  const messages: AgentMessage[] = [
    { role: "system", content: routerSystem(options.businessName, lookups) },
    ...history.slice(-4).map(
      (turn): AgentMessage =>
        turn.role === "visitor" ? { role: "user", content: turn.body } : { role: "assistant", content: turn.body },
    ),
    { role: "user", content: question },
  ];
  let call;
  try {
    call = (await options.model(messages, routerTools(lookups))).message.tool_calls?.[0];
  } catch {
    return undefined;
  }
  if (call?.function.name !== "look_up") return undefined;
  let args;
  try {
    args = LookUpArgs.safeParse(JSON.parse(call.function.arguments));
  } catch {
    return undefined;
  }
  const lookup = args.success ? lookups.find((l) => l.name === args.data.name) : undefined;
  if (!args.success || !lookup) return undefined;

  // The reference must be something the customer typed, so the model can't make one up.
  const value = args.data.value;
  const typed = [...history.filter((t) => t.role === "visitor").map((t) => t.body), question].join("\n").toLowerCase();
  if (!value || !typed.includes(value.toLowerCase())) {
    return answered(`I can check that. What is your ${lookup.asks}?`);
  }

  let reply: PublicReply;
  try {
    reply = await (options.fetch ?? fetchPublic)(lookup.url.replaceAll("{value}", encodeURIComponent(value)), "application/json");
  } catch {
    return undefined;
  }
  if (reply.status === 404) {
    return answered(`I couldn't find ${lookup.asks} "${value}". Check it and send it again, or ask for a person.`);
  }
  if (reply.status !== 200) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(reply.body);
  } catch {
    return undefined;
  }
  const text = fillTemplate(lookup.reply, data, value);
  return text ? answered(text) : undefined;
}

/** The widget's and the preview's entry: loads the business's lookups and uses the server's model. Inert without a model key. */
export async function lookupAnswer(
  center: HelpCenter,
  question: string,
  history: ConversationTurn[],
): Promise<RagResult | undefined> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || !modelBudgetLeft()) return undefined;
  const lookups = await getLookups(center.businessId);
  if (lookups.length === 0) return undefined;
  return withSpan("support.lookup", { "business.id": center.businessId, question }, async (span) => {
    const model = fetchToolModel({
      baseUrl: process.env.OPENAI_BASE_URL,
      apiKey,
      model: chatModelName(),
      ...temperatureFor(chatModelName(), 0),
    });
    const result = await answerFromLookup({
      lookups,
      businessName: center.name,
      question,
      history,
      model: (messages, tools) => {
        recordModelCall();
        return model(messages, tools);
      },
    });
    span.setAttribute("lookup.answered", Boolean(result));
    return result;
  });
}
