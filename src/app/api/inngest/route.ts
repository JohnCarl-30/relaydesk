import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { functions } from "@/inngest/functions";

/*
 * Inngest calls this to run each step, and to sync the function list. Calls are signed with
 * INNGEST_SIGNING_KEY; outside dev mode, unsigned ones are refused. RUNBOOK.md → Ticket follow-ups.
 */
export const { GET, POST, PUT } = serve({ client: inngest, functions });
