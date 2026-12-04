import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, it } from "node:test";
import { InngestTestEngine, mockCtx } from "@inngest/test";
import type { InngestFunction } from "inngest";
import * as db from "@/lib/db";
import { PENDING_TICKET_EMAIL } from "@/lib/escalate";
import { DEMO_BUSINESS_ID } from "@/lib/help-center";
import {
  closeQuietTicket,
  emailCustomerReply,
  emailStaffNewTicket,
  remindUnansweredTicket,
  weeklyGapReport,
} from "./functions";

process.env.RELAYDESK_DB_PATH = join(tmpdir(), `relaydesk-inngest-${process.pid}-${Date.now()}.db`);
process.env.RESEND_API_KEY = "re_test";
process.env.RESEND_BASE_URL = "http://resend.test";

/** Every email the functions tried to send, and what Resend answers next. */
let sent: { to: string[]; subject: string; text: string; key: string }[] = [];
let resendStatus = 200;
globalThis.fetch = async (url, init) => {
  assert.equal(String(url), "http://resend.test/emails");
  const headers = init?.headers as Record<string, string>;
  sent.push({ ...JSON.parse(init?.body as string), key: headers["Idempotency-Key"] });
  return new Response("{}", { status: resendStatus });
};

beforeEach(() => {
  sent = [];
  resendStatus = 200;
  delete process.env.RELAYDESK_AUTO_CLOSE_DAYS;
});

let nextBusiness = 0;
/** A business with two staff and one open ticket asking `question`. */
async function seed(question = "Do you take Maxicare HMO?", email = "ana@example.ph") {
  const businessId = `luma${++nextBusiness}`;
  await db.createBusiness({ id: businessId, name: "Luma Dental" });
  await db.createStaff({ businessId, email: `front@${businessId}.ph`, name: "Bea", password: "pw-12345678" });
  await db.createStaff({ businessId, email: `dr@${businessId}.ph`, name: "Dr. Cruz", password: "pw-12345678" });
  const ticket = await ask(businessId, question, email);
  return { businessId, ticket, front: `front@${businessId}.ph`, dr: `dr@${businessId}.ph` };
}

async function ask(businessId: string, question: string, email = "ana@example.ph") {
  const conversation = await db.createConversation(businessId);
  await db.addMessage(conversation.id, "visitor", question);
  return db.createTicket(conversation.id, email);
}

type Events = NonNullable<InngestTestEngine.Options["events"]>;

const opened = (businessId: string, ticketId: string) =>
  [{ name: "relaydesk/ticket.opened", data: { businessId, ticketId, origin: "https://help.luma.ph" } }] satisfies Events;

const replied = (businessId: string, ticketId: string, messageId: string) =>
  [{ name: "relaydesk/ticket.staff_replied", data: { businessId, ticketId, messageId } }] satisfies Events;

/** What each waitForEvent was asked for, by step id, in the latest run. */
let waits: Record<string, { timeout: string; match: string }> = {};

/**
 * Runs a function once. `woke` maps a waitForEvent step id to the event that woke it; any other wait
 * times out. waitForEvent is stubbed here because @inngest/test 1.0.0 hands the SDK an unresolved
 * promise for a mocked wait, and inngest 4 rejects it as an event with no name.
 * A fresh engine per run: one engine reuses a step's result in its later executions.
 */
const run = (fn: InngestFunction.Like, events?: InngestTestEngine.Options["events"], woke: Record<string, unknown> = {}) => {
  waits = {};
  return new InngestTestEngine({
    function: fn,
    transformCtx: (raw) => {
      const ctx = mockCtx(raw);
      ctx.step.waitForEvent = (async (id: string, opts: { timeout: string; match: string }) => {
        waits[id] = { timeout: opts.timeout, match: opts.match };
        return woke[id] ?? null;
      }) as typeof ctx.step.waitForEvent;
      return ctx;
    },
  }).execute({ events });
};

describe("emailStaffNewTicket", () => {
  it("mails every staff member once per ticket", async () => {
    const { businessId, ticket, front, dr } = await seed();
    const { result } = await run(emailStaffNewTicket, opened(businessId, ticket.id));
    assert.equal(result, "sent");
    assert.deepEqual(sent.map((m) => [m.to, m.key]), [[[front, dr], `ticket-opened/${ticket.id}`]]);
    assert.match(sent[0].text, new RegExp(`https://help\\.luma\\.ph/inbox/${ticket.id}`));
  });

  it("skips the demo's made-up staff", async () => {
    const ticket = await ask(DEMO_BUSINESS_ID, "Do you sell laptops?");
    const { result } = await run(emailStaffNewTicket, opened(DEMO_BUSINESS_ID, ticket.id));
    assert.equal(result, "skipped");
    assert.equal(sent.length, 0);
  });

  it("retries a Resend outage but not a rejected request", async () => {
    const { businessId, ticket } = await seed();
    resendStatus = 503;
    const outage = await run(emailStaffNewTicket, opened(businessId, ticket.id));
    assert.equal((outage.error as Error).name, "Error");
    resendStatus = 422;
    const rejected = await run(emailStaffNewTicket, opened(businessId, ticket.id));
    assert.equal((rejected.error as Error).name, "NonRetriableError");
  });
});

describe("remindUnansweredTicket", () => {
  it("sends nothing when staff reply inside the first 2 hours", async () => {
    const { businessId, ticket } = await seed();
    const { result } = await run(remindUnansweredTicket, opened(businessId, ticket.id), {
      "wait-for-staff-1": replied(businessId, ticket.id, "m1")[0],
    });
    assert.equal(result, "answered");
    assert.equal(sent.length, 0);
  });

  it("nudges the assignee at 2 hours, then everyone at a day", async () => {
    const { businessId, ticket, front, dr } = await seed();
    await db.updateTicket(businessId, ticket.id, { assignee: "Bea" });
    const { result } = await run(remindUnansweredTicket, opened(businessId, ticket.id));
    assert.equal(result, "reminded");
    assert.deepEqual(waits, {
      "wait-for-staff-1": { timeout: "2h", match: "data.ticketId" },
      "wait-for-staff-2": { timeout: "22h", match: "data.ticketId" },
    });
    assert.deepEqual(sent.map((m) => m.to), [[front], [front, dr]]);
    assert.match(sent[0].text, /waited 2 hours/);
    assert.match(sent[1].text, /waited a day/);
    assert.notEqual(sent[0].key, sent[1].key);
  });

  it("trusts the ticket's status over a reply event it never got", async () => {
    const { businessId, ticket } = await seed();
    // What the reply route does. The event was lost, say because Inngest was down.
    await db.updateTicket(businessId, ticket.id, { status: "waiting" });
    const { result } = await run(remindUnansweredTicket, opened(businessId, ticket.id));
    assert.equal(result, "answered");
    assert.equal(sent.length, 0);
  });

  it("does nothing for the demo business", async () => {
    const ticket = await ask(DEMO_BUSINESS_ID, "Do you sell laptops?");
    const { result } = await run(remindUnansweredTicket, opened(DEMO_BUSINESS_ID, ticket.id));
    assert.equal(result, "demo");
  });
});

describe("emailCustomerReply", () => {
  it("mails the reply to the customer once per message", async () => {
    const { businessId, ticket } = await seed();
    const reply = await db.addMessage(ticket.conversation_id, "agent", "Yes, we take Maxicare.");
    const { result } = await run(emailCustomerReply, replied(businessId, ticket.id, reply.id));
    assert.equal(result, "sent");
    assert.deepEqual(sent.map((m) => [m.to, m.key]), [[["ana@example.ph"], `staff-reply/${reply.id}`]]);
    assert.match(sent[0].text, /^Yes, we take Maxicare\./);
  });

  it("skips a customer who left no email", async () => {
    const { businessId, ticket } = await seed("Any HMO?", PENDING_TICKET_EMAIL);
    const reply = await db.addMessage(ticket.conversation_id, "agent", "Yes.");
    const { result } = await run(emailCustomerReply, replied(businessId, ticket.id, reply.id));
    assert.equal(result, "skipped");
    assert.equal(sent.length, 0);
  });
});

describe("closeQuietTicket", () => {
  const quiet = (businessId: string, ticketId: string, customerWrote: unknown = null) =>
    run(closeQuietTicket, replied(businessId, ticketId, "m1"), { "wait-for-customer": customerWrote });

  it("is off until RELAYDESK_AUTO_CLOSE_DAYS is set", async () => {
    const { businessId, ticket } = await seed();
    await db.updateTicket(businessId, ticket.id, { status: "waiting" });
    assert.equal((await quiet(businessId, ticket.id)).result, "off");
    assert.equal((await db.getTicket(businessId, ticket.id))?.status, "waiting");
  });

  it("closes a ticket the customer left waiting", async () => {
    process.env.RELAYDESK_AUTO_CLOSE_DAYS = "7";
    const { businessId, ticket } = await seed();
    await db.updateTicket(businessId, ticket.id, { status: "waiting" });
    assert.equal((await quiet(businessId, ticket.id)).result, "closed");
    assert.equal(waits["wait-for-customer"].timeout, "7d");
    assert.equal((await db.getTicket(businessId, ticket.id))?.status, "closed");
  });

  it("leaves it alone when the customer wrote, or staff reopened it", async () => {
    process.env.RELAYDESK_AUTO_CLOSE_DAYS = "7";
    const { businessId, ticket } = await seed();
    await db.updateTicket(businessId, ticket.id, { status: "waiting" });
    assert.equal((await quiet(businessId, ticket.id, opened(businessId, ticket.id)[0])).result, "customer wrote");
    await db.updateTicket(businessId, ticket.id, { status: "open" });
    assert.equal((await quiet(businessId, ticket.id)).result, "skipped");
    assert.equal((await db.getTicket(businessId, ticket.id))?.status, "open");
  });
});

describe("weeklyGapReport", () => {
  it("mails each business its repeated questions, and never the demo", async () => {
    const { businessId, front, dr } = await seed("Do you take Maxicare HMO?");
    await ask(businessId, "Is Intellicare HMO accepted?");
    await ask(businessId, "Are you open on Sundays?");
    await ask(DEMO_BUSINESS_ID, "Do you sell laptops?");
    await ask(DEMO_BUSINESS_ID, "Which laptops do you sell?");

    const { result } = await run(weeklyGapReport);
    // Every business seeded above had a ticket this week; the demo isn't counted.
    assert.equal((result as { businesses: number }).businesses, nextBusiness);
    // One email: the demo's two laptop questions and the other businesses' single questions send none.
    assert.deepEqual(sent.map((m) => m.to), [[front, dr]]);
    assert.match(sent[0].key, new RegExp(`^gap-report/${businessId}/\\d{4}-\\d{2}-\\d{2}$`));
    assert.match(sent[0].text, /"hmo": 2 questions/);
    assert.doesNotMatch(sent[0].text, /Sundays/);
  });
});
