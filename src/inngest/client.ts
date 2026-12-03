import { Inngest } from "inngest";

/*
 * Inngest runs the work that follows a ticket: the staff email, the co-pilot draft, a reminder when
 * nobody answers, and the reply email to the customer. It's optional. Without INNGEST_EVENT_KEY (or
 * INNGEST_DEV=1 for the local dev server) that work runs once, in-process, after the response, the
 * way it always has. RUNBOOK.md → Ticket follow-ups.
 *
 * The SDK reads the rest from the environment: INNGEST_SIGNING_KEY, and INNGEST_BASE_URL when the
 * server is the self-hosted one in docker-compose.yml.
 */
export const inngest = new Inngest({ id: "relaydesk" });

export function inngestEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.INNGEST_EVENT_KEY?.trim()) || env.INNGEST_DEV === "1";
}
