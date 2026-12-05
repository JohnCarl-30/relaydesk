import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Fragment } from "react";
import { formatClock, IconSend, Initials, StatusPill } from "@/components/ui";
import { currentStaff } from "@/lib/auth";
import { helpCenterPath, loadHelpCenter } from "@/lib/business";
import { copilotEnabled } from "@/lib/copilot";
import { getPendingDraft, getTicket, listMessages, listRuns, listStaff } from "@/lib/db";
import { slugForTitle } from "@/lib/help-center";
import { INTENT_LABEL } from "@/lib/models";
import { DraftCard, type DraftView } from "./draft-card";
import { ReplyForm } from "./reply-form";
import { TicketActions } from "./ticket-actions";

const RUN_LABEL: Record<string, string> = {
  answer: "Drafted an answer",
  holding: "Drafted a holding reply",
  disabled: "Skipped: co-pilot off",
  rate_limited: "Skipped: daily limit",
  error: "Drafting failed",
};

export default async function TicketPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const staff = await currentStaff();
  if (!staff) redirect("/login");
  const ticket = await getTicket(staff.business_id, id);
  const center = await loadHelpCenter(staff.business_id);
  if (!ticket || !center) notFound();
  const helpHref = (title: string) =>
    helpCenterPath(center.businessId, slugForTitle(center, title) ?? undefined);
  const messages = await listMessages(ticket.conversation_id);
  const name = ticket.email.split("@")[0];
  const pending = await getPendingDraft(ticket.id);
  const draft: DraftView | null = pending
    ? {
        id: pending.id,
        kind: pending.kind,
        body: pending.body,
        rationale: pending.rationale,
        model: pending.model,
        related: (pending.citations ? (JSON.parse(pending.citations) as string[]) : []).map(
          (title) => ({ title, href: helpHref(title) }),
        ),
      }
    : null;
  const runs = await listRuns(ticket.id, 4);
  // The handoff line sits after the last message before staff first replied.
  const firstAgent = messages.findIndex((message) => message.role === "agent");
  const handoffAfter = (firstAgent === -1 ? messages.length : firstAgent) - 1;

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-card px-7 py-4 md:flex-nowrap">
          <div className="min-w-0">
            <Link href="/inbox" className="text-xs text-muted hover:text-ink lg:hidden">
              Inbox
            </Link>
            <h1 className="truncate font-serif text-xl leading-tight tracking-tight">{ticket.summary ?? ticket.preview}</h1>
            <p className="mt-0.5 truncate text-xs text-muted">
              {ticket.email} · opened {formatClock(ticket.created_at)}
            </p>
          </div>
          <TicketActions
            ticketId={ticket.id}
            status={ticket.status}
            assignee={ticket.assignee}
            staffNames={(await listStaff(staff.business_id)).map((member) => member.name)}
          />
        </header>

        <ol className="flex-1 space-y-[18px] overflow-y-auto px-7 py-7">
          {messages.map((message, index) => {
            const visitor = message.role === "visitor";
            const agent = message.role === "agent";
            const label = visitor ? name : agent ? "You" : "Nimbus bot";
            // Bot replies store the articles they drew on; the first is the one quoted.
            const source =
              !visitor && !agent && message.citations
                ? (JSON.parse(message.citations) as string[])[0]
                : undefined;
            return (
              <Fragment key={message.id}>
              <li className={visitor ? "mr-10 flex max-w-[35rem] gap-3" : "ml-auto flex max-w-[35rem] flex-row-reverse gap-3"}>
                {visitor ? (
                  <Initials email={ticket.email} />
                ) : (
                  <span
                    className={`flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full text-sm font-medium ${
                      agent ? "bg-forest text-paper" : "bg-forest-soft text-forest shadow-[inset_0_0_0_1px_rgb(27_61_49/0.2)]"
                    }`}
                    aria-hidden
                  >
                    {agent ? "Y" : <span className="h-2 w-2 rounded-full bg-forest" />}
                  </span>
                )}
                <div className={`min-w-0 ${visitor ? "" : "flex flex-col items-end"}`}>
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs tabular-nums text-muted">
                    <span className="font-semibold text-ink">{label}</span>
                    {!visitor && !agent ? (
                      <span className="rounded-full bg-forest-soft px-1.5 py-0.5 text-[10px] font-medium leading-none text-forest">
                        Bot
                      </span>
                    ) : null}
                    <span>· {formatClock(message.created_at)}</span>
                  </p>
                  <div
                    className={
                      visitor
                        ? "rounded-[18px] rounded-bl-[5px] bg-card px-4 py-3 shadow-[inset_0_0_0_1px_var(--line)]"
                        : agent
                          ? "rounded-[18px] rounded-br-[5px] bg-forest px-4 py-3 text-paper"
                          : "rounded-[18px] rounded-br-[5px] bg-forest-soft px-4 py-3"
                    }
                  >
                    <p className="whitespace-pre-wrap text-sm leading-6">{message.body}</p>
                  </div>
                  {source ? (
                    <p className="mt-1.5 text-[11px] text-muted">
                      Answer based on{" "}
                      <Link
                        href={helpHref(source)}
                        className="text-ink underline-offset-2 hover:text-forest hover:underline"
                      >
                        {source}
                      </Link>
                    </p>
                  ) : null}
                </div>
              </li>
              {index === handoffAfter ? (
                <li className="flex items-center gap-3.5 text-xs font-medium text-copper">
                  <span className="h-px flex-1 bg-copper-soft" aria-hidden />
                  <span className="flex min-w-0 items-center gap-2">
                    <IconSend className="h-3.5 w-3.5 shrink-0" />
                    <span>Passed to your team · {formatClock(ticket.created_at)}</span>
                  </span>
                  <span className="h-px flex-1 bg-copper-soft" aria-hidden />
                </li>
              ) : null}
              </Fragment>
            );
          })}
        </ol>

        {ticket.status === "closed" ? (
          <p className="border-t border-line bg-card px-7 py-4 text-sm text-muted">
            Closed. Reopen to reply.
          </p>
        ) : (
          <>
            <DraftCard
              key={draft?.id ?? "none"}
              ticketId={ticket.id}
              draft={draft}
              needsHumanReason={ticket.needs_human_reason}
              enabled={await copilotEnabled(staff.business_id)}
            />
            {/* One composer: a pending draft is the reply box, already filled in. */}
            {draft ? null : <ReplyForm ticketId={ticket.id} email={ticket.email} />}
          </>
        )}
      </section>

      <aside className="hidden w-[300px] shrink-0 flex-col border-l border-line bg-card xl:flex">
        <div className="border-b border-line px-5 py-5">
          <p className="text-xs font-medium text-muted">
            Customer
          </p>
          <div className="mt-3 flex items-center gap-3">
            <Initials email={ticket.email} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{name}</p>
              <p className="truncate text-xs text-muted">{ticket.email}</p>
            </div>
          </div>
        </div>
        <dl className="divide-y divide-line px-5 text-sm">
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Status</dt>
            <dd className="text-right tabular-nums"><StatusPill status={ticket.status} /></dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Given to</dt>
            <dd className="text-right tabular-nums">{ticket.assignee ?? "Unassigned"}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Ticket</dt>
            <dd className="text-right tabular-nums"><span className="font-mono text-xs">{ticket.id}</span></dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Opened</dt>
            <dd className="text-right tabular-nums">{formatClock(ticket.created_at)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Updated</dt>
            <dd className="text-right tabular-nums">{formatClock(ticket.updated_at)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Messages</dt>
            <dd className="text-right tabular-nums">{messages.length}</dd>
          </div>
        </dl>
        {ticket.summary || ticket.intent || runs.length ? (
          <div className="border-t border-line px-5 py-5">
            <p className="text-xs font-medium text-muted">Co-pilot</p>
            {ticket.summary ? (
              <p className="mt-2 text-sm">
                {ticket.topic ? (
                  <span className="mr-1.5 rounded-full bg-forest-soft px-2 py-1 text-xs font-medium leading-none text-forest">{ticket.topic}</span>
                ) : null}
                {ticket.summary}
              </p>
            ) : null}
            {ticket.intent && ticket.intent !== "none" ? (
              <p className="mt-2 text-sm">
                <span
                  className={`mr-1.5 rounded-full px-2 py-1 text-xs font-medium leading-none ${
                    ticket.intent === "churn_risk" ? "bg-copper-soft text-copper" : "bg-forest-soft text-forest"
                  }`}
                >
                  {INTENT_LABEL[ticket.intent]}
                </span>
                {ticket.intent_reason}
              </p>
            ) : null}
            {runs.length ? (
              <ol className="mt-3 space-y-1.5 text-xs text-muted">
                {runs.map((run) => (
                  <li key={run.id} className="flex justify-between gap-2 tabular-nums">
                    <span>{RUN_LABEL[run.outcome] ?? run.outcome}</span>
                    <span>{formatClock(run.created_at)}</span>
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
        ) : null}
      </aside>
    </div>
  );
}
