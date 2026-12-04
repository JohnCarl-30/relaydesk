import { NonRetriableError } from "inngest";
import { runCopilot } from "@/lib/copilot";
import { getBusiness, getMessage, getTicket, listStaff, ticketsCreatedSince, updateTicket } from "@/lib/db";
import { PENDING_TICKET_EMAIL } from "@/lib/escalate";
import { gapGroups } from "@/lib/gap-report";
import { DEMO_BUSINESS_ID } from "@/lib/help-center";
import { gapReportRequest, newTicketRequest, reminderRequest, replyRequest, resendConfig } from "@/lib/notify";
import { tokenize } from "@/lib/tokenize";
import { inngest } from "./client";
import { customerWrote, staffReplied, ticketClosed, ticketOpened } from "./events";

/*
 * What happens to a ticket after the bot opens it. Each function replaces a fire-once `after()` call
 * or adds something that had no home before (reminders, auto-close). Steps re-read the database for
 * anything a person wrote; events.ts says why.
 *
 *   ticket.opened ────────┬─► email-staff-new-ticket
 *                         ├─► draft-reply-new-ticket
 *                         └─► remind-unanswered-ticket ◄── ticket.customer_wrote
 *                               waits for ticket.staff_replied: 2h, then 22h more
 *   ticket.staff_replied ─┬─► email-customer-reply
 *                         └─► close-quiet-ticket (only with RELAYDESK_AUTO_CLOSE_DAYS)
 *   ticket.closed cancels the reminder and auto-close waits.
 *   every Monday 9:00 Manila ──► weekly-gap-report
 */

/** How long a ticket can go without a staff reply before each nudge. Wall-clock, not business hours. */
const REMINDERS = [
  { after: "2h", waited: "2 hours" },
  { after: "22h", waited: "a day" },
] as const;

type ResendRequest = { url: string; init: RequestInit };

/**
 * One Resend call from a step. A 429 or a 5xx throws, so Inngest retries the step. The idempotency
 * key turns a retry after a lost response into a no-op instead of a second email.
 */
async function sendEmail(request: ResendRequest, idempotencyKey: string): Promise<"sent"> {
  const headers = { ...(request.init.headers as Record<string, string>), "Idempotency-Key": idempotencyKey };
  const res = await fetch(request.url, { ...request.init, headers, signal: AbortSignal.timeout(10_000) });
  if (res.ok) return "sent";
  // Resend's error can quote the address it rejected, so it goes to the server log, not Inngest's run history.
  console.error("resend failed", res.status, await res.text());
  // A bad key, sender or address won't fix itself on a retry.
  if (res.status < 500 && res.status !== 429) throw new NonRetriableError(`resend ${res.status}`);
  throw new Error(`resend ${res.status}`);
}

async function businessName(businessId: string): Promise<string> {
  return (await getBusiness(businessId))?.name ?? businessId;
}

/** Was notifyNewTicket in the chat route's after(). Now retried, and sent at most once per ticket. */
export const emailStaffNewTicket = inngest.createFunction(
  { id: "email-staff-new-ticket", triggers: [ticketOpened], retries: 4 },
  async ({ event, step }) =>
    step.run("send", async () => {
      const { businessId, ticketId, origin } = event.data;
      const config = resendConfig();
      const ticket = await getTicket(businessId, ticketId);
      // notifyNewTicket's skips: no Resend key, the demo's made-up staff, nobody on the team.
      if (!config || !ticket || businessId === DEMO_BUSINESS_ID) return "skipped";
      const staffEmails = (await listStaff(businessId)).map((s) => s.email);
      if (!staffEmails.length) return "skipped";
      return sendEmail(
        newTicketRequest(config, { businessName: await businessName(businessId), ticket, staffEmails, origin }),
        `ticket-opened/${ticketId}`,
      );
    }),
);

/** Was runCopilot in the same after(). Its own function now, so a failing email can't touch it. */
export const draftReplyNewTicket = inngest.createFunction(
  {
    id: "draft-reply-new-ticket",
    triggers: [ticketOpened],
    // Every attempt is a co-pilot run, and a ticket gets MAX_RUNS_PER_DAY (5): this leaves two for Regenerate.
    retries: 2,
    // A burst of tickets from one business queues instead of spending its model calls all at once.
    concurrency: { key: "event.data.businessId", limit: 2 },
  },
  async ({ event, step }) =>
    step.run("copilot", async () => {
      const { businessId, ticketId } = event.data;
      const { outcome } = await runCopilot(businessId, ticketId, "ticket_created");
      // runCopilot records and swallows its errors; "error" is the one outcome another try can fix.
      if (outcome === "error") throw new Error("co-pilot run failed, see agent_runs");
      // Only the outcome: the draft quotes the customer, and Inngest stores step results.
      return outcome;
    }),
);

/** New: staff hear about a ticket nobody has answered, at 2 hours and again at a day. */
export const remindUnansweredTicket = inngest.createFunction(
  {
    id: "remind-unanswered-ticket",
    triggers: [ticketOpened, customerWrote],
    // One clock per ticket. The customer writing again while it runs doesn't restart it.
    singleton: { key: "event.data.ticketId", mode: "skip" },
    cancelOn: [{ event: ticketClosed, match: "data.ticketId" }],
  },
  async ({ event, step, runId }) => {
    const { businessId, ticketId, origin } = event.data;
    // The demo's staff addresses are made up, so there's nobody to remind.
    if (businessId === DEMO_BUSINESS_ID) return "demo";

    for (let round = 1; round <= REMINDERS.length; round++) {
      const reminder = REMINDERS[round - 1];
      const reply = await step.waitForEvent(`wait-for-staff-${round}`, {
        event: staffReplied,
        match: "data.ticketId",
        timeout: reminder.after,
      });
      if (reply) return "answered";

      // Events wake this up; the database decides. A reply saved before the wait started, or while Inngest
      // was down, never arrives here as an event, but it did set the ticket to waiting.
      const unanswered = await step.run(`check-${round}`, async () => (await getTicket(businessId, ticketId))?.status === "open");
      if (!unanswered) return "answered";

      await step.run(`remind-${round}`, async () => {
        const config = resendConfig();
        const ticket = await getTicket(businessId, ticketId);
        if (!config || !ticket) return "skipped";
        const staff = await listStaff(businessId);
        // The first nudge goes to whoever has the ticket; the second, or an unassigned ticket, to everyone.
        const assignee = round === 1 && ticket.assignee ? staff.find((s) => s.name === ticket.assignee) : undefined;
        const staffEmails = assignee ? [assignee.email] : staff.map((s) => s.email);
        if (!staffEmails.length) return "skipped";
        return sendEmail(
          reminderRequest(config, {
            businessName: await businessName(businessId),
            ticket,
            staffEmails,
            origin,
            waited: reminder.waited,
          }),
          `ticket-reminder/${runId}/${round}`,
        );
      });
    }
    return "reminded";
  },
);

/** Was notifyCustomerReply in the reply routes' after(). Now retried, and sent at most once per reply. */
export const emailCustomerReply = inngest.createFunction(
  { id: "email-customer-reply", triggers: [staffReplied], retries: 4 },
  async ({ event, step }) =>
    step.run("send", async () => {
      const { businessId, ticketId, messageId } = event.data;
      const config = resendConfig();
      const ticket = await getTicket(businessId, ticketId);
      // notifyCustomerReply's skips: no Resend key, demo tickets, no address left in the widget.
      if (!config || !ticket || businessId === DEMO_BUSINESS_ID || ticket.email === PENDING_TICKET_EMAIL) {
        return "skipped";
      }
      const message = await getMessage(ticket.conversation_id, messageId);
      if (!message) return "skipped";
      return sendEmail(
        replyRequest(config, { businessName: await businessName(businessId), ticket, body: message.body }),
        `staff-reply/${messageId}`,
      );
    }),
);

/**
 * New, and off unless RELAYDESK_AUTO_CLOSE_DAYS is set: closes a ticket when the customer goes quiet
 * after a staff reply. The clock runs from the latest reply, so a newer reply replaces the older wait.
 */
export const closeQuietTicket = inngest.createFunction(
  {
    id: "close-quiet-ticket",
    triggers: [staffReplied],
    singleton: { key: "event.data.ticketId", mode: "cancel" },
    cancelOn: [{ event: ticketClosed, match: "data.ticketId" }],
  },
  async ({ event, step }) => {
    const days = Number(process.env.RELAYDESK_AUTO_CLOSE_DAYS);
    if (!(days > 0)) return "off";
    const { businessId, ticketId } = event.data;
    const wrote = await step.waitForEvent("wait-for-customer", {
      event: customerWrote,
      match: "data.ticketId",
      timeout: `${days}d`,
    });
    if (wrote) return "customer wrote";
    return step.run("close", async () => {
      // Only if it's still waiting on the customer: staff may have reopened or closed it since.
      if ((await getTicket(businessId, ticketId))?.status !== "waiting") return "skipped";
      await updateTicket(businessId, ticketId, { status: "closed" });
      return "closed";
    });
  },
);

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * New: every Monday, each business's staff get the questions that became tickets more than once last
 * week, grouped by topic (src/lib/gap-report.ts), so they know which articles to write.
 */
export const weeklyGapReport = inngest.createFunction(
  { id: "weekly-gap-report", triggers: [{ cron: "TZ=Asia/Manila 0 9 * * 1" }], retries: 4 },
  async ({ step }) => {
    // In a step so a retry reuses the same week, and with it the same idempotency keys.
    const since = await step.run("since", () => new Date(Date.now() - WEEK_MS).toISOString());
    const businessIds = await step.run("businesses", async () =>
      // The demo's staff addresses are made up, so there's nobody to tell.
      [...new Set((await ticketsCreatedSince(since)).map((t) => t.business_id))].filter((id) => id !== DEMO_BUSINESS_ID),
    );
    for (const businessId of businessIds) {
      // One step per business, so one failing send retries alone. It returns only an outcome: the
      // questions are what customers wrote, and Inngest stores step results.
      await step.run(`report-${businessId}`, async () => {
        const config = resendConfig();
        if (!config) return "skipped";
        const name = await businessName(businessId);
        const questions = (await ticketsCreatedSince(since))
          .filter((t) => t.business_id === businessId)
          .map((t) => t.preview);
        const groups = gapGroups(questions, tokenize(name));
        const staffEmails = (await listStaff(businessId)).map((s) => s.email);
        if (!groups.length || !staffEmails.length) return "nothing to report";
        return sendEmail(
          gapReportRequest(config, {
            businessName: name,
            groups,
            staffEmails,
            origin: process.env.RELAYDESK_PUBLIC_URL?.replace(/\/+$/, ""),
          }),
          `gap-report/${businessId}/${since.slice(0, 10)}`,
        );
      });
    }
    return { businesses: businessIds.length };
  },
);

export const functions = [
  emailStaffNewTicket,
  draftReplyNewTicket,
  remindUnansweredTicket,
  emailCustomerReply,
  closeQuietTicket,
  weeklyGapReport,
];
