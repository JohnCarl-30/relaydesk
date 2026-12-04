import { eventType } from "inngest";
import { z } from "zod";

/*
 * Events carry ids, never what anyone wrote. Inngest keeps event payloads and step results in its own
 * run history, so names, emails and messages stay in the database and each step reads them there: the same
 * line the Langfuse spans hold with redaction.
 */
const TicketRef = z.object({ businessId: z.string(), ticketId: z.string() });

// The public address for links in staff emails, taken from the request that caused the event,
// since a step runs inside Inngest's request to /api/inngest, not the visitor's.
const TicketRefWithOrigin = TicketRef.extend({ origin: z.string() });

/** The bot couldn't answer, so Relaydesk opened a ticket. */
export const ticketOpened = eventType("relaydesk/ticket.opened", { schema: TicketRefWithOrigin });

/** The customer wrote again on their ticket, so it needs a reply again. */
export const customerWrote = eventType("relaydesk/ticket.customer_wrote", { schema: TicketRefWithOrigin });

/** Staff sent a reply, typed or from a co-pilot draft. */
export const staffReplied = eventType("relaydesk/ticket.staff_replied", {
  schema: TicketRef.extend({ messageId: z.string() }),
});

/** Staff closed the ticket, in the inbox or over MCP. */
export const ticketClosed = eventType("relaydesk/ticket.closed", { schema: TicketRef });
