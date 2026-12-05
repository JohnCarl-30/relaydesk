import { NextResponse } from "next/server";
import { z } from "zod";
import { emitTicketEvent } from "@/inngest/emit";
import { customerWrote, ticketOpened } from "@/inngest/events";
import { chatRateLimited, Email, readBody } from "@/lib/api";
import {
  addMessage,
  createConversation,
  createTicket,
  getConversation,
  getTicketByConversation,
  listMessages,
  updateTicket,
} from "@/lib/db";
import { loadLiveHelpCenter, type HelpCenter } from "@/lib/business";
import { runCopilot } from "@/lib/copilot";
import { PENDING_TICKET_EMAIL } from "@/lib/escalate";
import { answerQuestion } from "@/lib/graph";
import { lookupAnswer } from "@/lib/lookups";
import { slugForTitle } from "@/lib/help-center";
import { notifyNewTicket } from "@/lib/notify";
import { publicOrigin } from "@/lib/origin";
import { parseChannel } from "@/lib/voice";

/*
 * The widget's API. Every call names the business whose widget sent it, and a
 * conversation id only resolves inside that business.
 */

// The message is saved, searched and sent to the model, so its length is the visitor's to abuse.
const ChatMessage = z.object({
  business: z.string().trim().max(100).optional(),
  conversationId: z.string().max(100).nullish(),
  message: z.string().trim().min(1, "write a message first").max(2_000, "keep it under 2,000 characters"),
  email: Email.optional(),
  /** "voice" when the widget transcribed the message from speech. */
  channel: z.string().max(20).optional(),
});

function ticketEmail(bodyEmail: string | undefined, visitorEmail: string | null): string {
  if (bodyEmail) return bodyEmail;
  if (visitorEmail?.includes("@")) return visitorEmail;
  return PENDING_TICKET_EMAIL;
}

async function serializeMessages(center: HelpCenter, conversationId: string) {
  return (await listMessages(conversationId)).map((m) => ({
    id: m.id,
    role: m.role,
    body: m.body,
    citations: (m.citations ? (JSON.parse(m.citations) as string[]) : []).map((title) => ({
      title,
      slug: slugForTitle(center, title),
    })),
    createdAt: m.created_at,
  }));
}

function unknownBusiness(business: string | undefined) {
  return NextResponse.json(
    { error: business ? "business not found" : "business required" },
    { status: business ? 404 : 400 },
  );
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const business = params.get("business")?.trim();
  const center = business ? await loadLiveHelpCenter(business) : undefined;
  if (!center) return unknownBusiness(business);
  const conversationId = params.get("conversationId")?.trim();
  if (!conversationId) {
    return NextResponse.json({ error: "conversationId required" }, { status: 400 });
  }
  if (!await getConversation(center.businessId, conversationId)) {
    return NextResponse.json({ error: "conversation not found" }, { status: 404 });
  }
  return NextResponse.json({
    conversationId,
    ticketId: (await getTicketByConversation(conversationId))?.id ?? null,
    messages: await serializeMessages(center, conversationId),
  });
}

export async function POST(request: Request) {
  // Before any work, so a flood never reaches the model.
  const limited = chatRateLimited(request);
  if (limited) return limited;
  const read = await readBody(request, ChatMessage);
  if ("error" in read) return read.error;
  const body = read.data;
  const center = body.business ? await loadLiveHelpCenter(body.business) : undefined;
  if (!center) return unknownBusiness(body.business);
  const businessId = center.businessId;
  const text = body.message;

  let conversationId = body.conversationId;
  if (!conversationId || !await getConversation(businessId, conversationId)) {
    conversationId = (await createConversation(businessId, body.email)).id;
  }

  const history = (await listMessages(conversationId)).map(({ role, body: messageBody }) => ({
    role,
    body: messageBody,
  }));
  await addMessage(conversationId, "visitor", text);
  // The customer wrote again, so their ticket goes back to open and to the top of the inbox. Before the
  // model runs, so a staff reply or close made while it thinks isn't overwritten afterwards.
  const existing = await getTicketByConversation(conversationId);
  if (existing) {
    await updateTicket(businessId, existing.id, { status: "open" });
    // It needs a reply again, which starts the reminder clock unless one is already running.
    emitTicketEvent(async () =>
      customerWrote.create({ businessId, ticketId: existing.id, origin: await publicOrigin() }),
    );
  }
  // A lookup the business connected answers first; anything else goes through the help center.
  const rag =
    (await lookupAnswer(center, text, history)) ??
    (await answerQuestion(text, {
      history,
      sessionId: conversationId,
      helpCenter: center,
      channel: parseChannel(body.channel),
    }));
  const conversation = await getConversation(businessId, conversationId);
  let ticket = await getTicketByConversation(conversationId);
  let reply = rag.answer;
  if (rag.escalated) {
    if (!ticket) {
      const created = await createTicket(
        conversationId,
        ticketEmail(body.email, conversation?.visitor_email ?? null),
      );
      ticket = created;
      // After the response is sent, so the visitor never waits on it. With Inngest the email and the
      // draft retry, and the reminder clock starts (src/inngest/functions.ts).
      emitTicketEvent(
        async () => ticketOpened.create({ businessId, ticketId: created.id, origin: await publicOrigin() }),
        async () => {
          const origin = await publicOrigin();
          // Side by side: a slow or failing email must not hold up or skip the draft.
          await Promise.allSettled([
            notifyNewTicket({ businessId, businessName: center.name, ticket: created, origin }),
            runCopilot(businessId, created.id, "ticket_created"),
          ]);
        },
      );
    }
    if (ticket) {
      reply = `${rag.answer}\n\nTicket ${ticket.id} is in the staff inbox.`;
    }
  }
  await addMessage(
    conversationId,
    "assistant",
    reply,
    rag.citations.map((c) => c.title),
  );

  return NextResponse.json({
    conversationId,
    reply,
    citations: rag.citations,
    confident: rag.confident,
    usedLlm: rag.usedLlm,
    escalated: rag.escalated,
    ticketId: ticket?.id ?? null,
    messages: await serializeMessages(center, conversationId),
  });
}
