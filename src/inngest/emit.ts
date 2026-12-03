import { after } from "next/server";
import { inngest, inngestEnabled } from "./client";

type TicketEvent = Parameters<typeof inngest.send>[0];

/**
 * Hands a ticket event to Inngest after the response is sent, so nobody waits on it.
 *
 * Without Inngest, or when the send fails, `inProcess` runs instead: the old fire-once path, with no
 * retries. The event is built inside `after`, so with Inngest off a route never reads the request
 * for it, and the route tests (which call handlers outside a request) see no change.
 */
export function emitTicketEvent(
  makeEvent: () => Promise<TicketEvent> | TicketEvent,
  inProcess?: () => Promise<unknown>,
): void {
  if (!inngestEnabled()) {
    if (inProcess) after(inProcess);
    return;
  }
  after(async () => {
    try {
      await inngest.send(await makeEvent());
    } catch (error) {
      console.error("inngest send failed, running in-process", error);
      await inProcess?.();
    }
  });
}
