/**
 * Inbox co-pilot triage on realistic tickets.
 *
 *   npx --yes tsx eval/copilot.ts
 *
 * Keyless. Replays each conversation through answerQuestion the way the chat
 * route does (opening a ticket on escalation), runs the co-pilot, and checks
 * why the ticket exists, its topic, and which question it is about. Uses a
 * temporary database and writes eval/copilot.json. eval/copilot.test.ts runs the
 * same cases in `npm test`, so a PR that breaks one fails.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readTicket, runCopilot } from "../src/lib/copilot";
import * as db from "../src/lib/db";
import { answerQuestion } from "../src/lib/graph";
import { DEMO_BUSINESS_ID } from "../src/lib/help-center";
import { forceExtractiveAnswers } from "../src/lib/keyless";

type Expect = { reason: string; topic: string; question: string };
type Case = { id: string; why: string; visitor: string[]; expect: Expect };

forceExtractiveAnswers();
process.env.RELAYDESK_DB_PATH = join(tmpdir(), `relaydesk-copilot-eval-${process.pid}-${Date.now()}.db`);

const here = dirname(fileURLToPath(import.meta.url));

async function replay(turns: string[]) {
  const conversation = await db.createConversation(DEMO_BUSINESS_ID, null);
  let ticket: db.Ticket | undefined;
  for (const text of turns) {
    const history = (await db.listMessages(conversation.id)).map(({ role, body }) => ({ role, body }));
    await db.addMessage(conversation.id, "visitor", text);
    const rag = await answerQuestion(text, { history });
    let reply = rag.answer;
    if (rag.escalated) {
      ticket ??= await db.createTicket(conversation.id, "unassigned@nimbus.demo");
      reply = `${rag.answer}\n\nTicket ${ticket.id} is in the staff inbox.`;
    }
    await db.addMessage(conversation.id, "assistant", reply, rag.citations.map((c) => c.title));
  }
  return ticket;
}

export type CopilotScore = {
  n: number;
  correct: Record<"reason" | "topic" | "question", number>;
  failures: { id: string; field: string; want: string; got: string }[];
};

/** Runs every case. eval/copilot.test.ts gates PRs on it; `log` prints a line per case for the terminal. */
export async function scoreCopilot(log: (...line: string[]) => void = () => {}): Promise<CopilotScore> {
  const cases = readFileSync(join(here, "copilot-tickets.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Case);

  const fields = ["reason", "topic", "question"] as const;
  const tally = Object.fromEntries(fields.map((f) => [f, 0])) as CopilotScore["correct"];
  const failures: CopilotScore["failures"] = [];

  for (const c of cases) {
    const ticket = await replay(c.visitor);
    if (!ticket) {
      failures.push({ id: c.id, field: "ticket", want: "a ticket", got: "no escalation" });
      log("FAIL ".padEnd(5), c.id.padEnd(24), "no ticket was opened");
      continue;
    }
    await runCopilot(DEMO_BUSINESS_ID, ticket.id, "ticket_created");
    const filed = await db.getTicket(DEMO_BUSINESS_ID, ticket.id);
    const context = readTicket(ticket, await db.listMessages(ticket.conversation_id));
    const got: Expect = { reason: context.reason, topic: filed?.topic ?? "", question: context.question };
    const misses = fields.filter((f) => got[f] !== c.expect[f]);
    for (const f of fields) if (!misses.includes(f)) tally[f] += 1;
    for (const f of misses) failures.push({ id: c.id, field: f, want: c.expect[f], got: got[f] });
    log(
      (misses.length ? "FAIL" : "pass").padEnd(5),
      c.id.padEnd(24),
      misses.length ? misses.map((f) => `${f}: want "${c.expect[f]}", got "${got[f]}"`).join("; ") : `${got.reason} · ${got.topic}`,
    );
  }
  return { n: cases.length, correct: tally, failures };
}

async function main() {
  const score = await scoreCopilot(console.log);
  console.log("");
  for (const [field, correct] of Object.entries(score.correct)) console.log(field.padEnd(10), `${correct}/${score.n}`);
  writeFileSync(join(here, "copilot.json"), `${JSON.stringify(score, null, 2)}\n`);
  await db.closeDb();
}

// Only when run from a terminal: the test imports scoreCopilot and must not rewrite copilot.json.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
