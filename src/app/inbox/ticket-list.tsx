"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { formatRelative, IconSearch, Initials, StatusPill } from "@/components/ui";
import { INTENT_LABEL, type Ticket } from "@/lib/models";

const FILTERS = ["all", "review", "open", "waiting", "closed"] as const;

/** A draft waiting for review, or a ticket only a person can answer. */
function needsReview(ticket: Ticket): boolean {
  return Boolean(ticket.has_draft) || Boolean(ticket.needs_human_reason);
}

function CopilotToggle({ on }: { on: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  async function toggle() {
    setPending(true);
    const res = await fetch("/api/copilot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !on }),
    });
    // The public demo can't switch it, and a switch that ignores the click looks broken.
    setRefused(res.ok ? null : (((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't change that."));
    setPending(false);
    router.refresh();
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={pending}
      onClick={() => void toggle()}
      className="flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink disabled:opacity-50"
    >
      <span className={`h-[7px] w-[7px] rounded-full ${on ? "bg-[#3c9a6e]" : "bg-line"}`} aria-hidden />
      {refused ? <span role="alert">{refused}</span> : `AI drafts ${on ? "on" : "off"}`}
    </button>
  );
}

export function TicketList({
  tickets,
  activeId,
  copilotOn,
}: {
  tickets: Ticket[];
  activeId: string | null;
  copilotOn: boolean;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const q = query.trim().toLowerCase();

  const visible = useMemo(() => {
    return tickets.filter((ticket) => {
      if (filter === "review" ? !needsReview(ticket) : filter !== "all" && ticket.status !== filter) {
        return false;
      }
      if (!q) return true;
      return (
        ticket.email.toLowerCase().includes(q) ||
        ticket.preview.toLowerCase().includes(q) ||
        ticket.id.toLowerCase().includes(q)
      );
    });
  }, [tickets, filter, q]);

  // Tickets a person has to act on come first, under their own heading.
  const groups = [
    { label: "Needs you", accent: true, tickets: visible.filter((t) => t.status !== "closed" && needsReview(t)) },
    { label: "Everything else", accent: false, tickets: visible.filter((t) => t.status === "closed" || !needsReview(t)) },
  ].filter((group) => group.tickets.length > 0);

  return (
    <section className="flex h-full min-h-0 w-full flex-col border-r border-line bg-card">
      <header className="border-b border-line px-4 pb-3.5 pt-5">
        <div className="flex items-baseline justify-between">
          <h1 className="font-serif text-2xl tracking-tight">
            Inbox <span className="ml-1 font-sans text-xs tabular-nums text-muted">{tickets.length}</span>
          </h1>
          <CopilotToggle on={copilotOn} />
        </div>
        <label className="relative mt-3.5 block">
          <span className="sr-only">Search tickets</span>
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
            <IconSearch className="h-3.5 w-3.5" />
          </span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tickets"
            className="w-full rounded-[10px] border border-line bg-paper py-2 pl-9 pr-3 text-sm outline-none ring-forest/20 focus:ring-2"
          />
        </label>
        <div className="mt-3 flex gap-0.5">
          {FILTERS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
              className={
                filter === key
                  ? "rounded-full bg-forest px-3 py-1.5 text-xs font-medium capitalize text-paper"
                  : "rounded-full px-3 py-1.5 text-xs font-medium capitalize text-muted transition-colors hover:bg-paper hover:text-ink"
              }
            >
              {key}
            </button>
          ))}
        </div>
      </header>
      {visible.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted">
          {tickets.length === 0
            ? "No tickets yet. Escalate one from the widget."
            : "Nothing in this view."}
        </p>
      ) : (
        <div className="flex-1 overflow-y-auto">
          {groups.map((group) => (
            <section key={group.label} aria-label={group.label}>
              {/* With nothing waiting on a person there is one plain list, so no heading. */}
              {groups.length > 1 || group.accent ? (
                <h2 className={`px-4 pb-2 pt-3.5 text-xs font-medium ${group.accent ? "text-copper" : "text-muted"}`}>
                  {group.label} · <span className="tabular-nums">{group.tickets.length}</span>
                </h2>
              ) : null}
              <ul>
                {group.tickets.map((ticket) => {
                  const active = ticket.id === activeId;
                  return (
                    <li key={ticket.id} className="border-b border-line">
                      <Link
                        href={`/inbox/${ticket.id}`}
                        aria-current={active ? "page" : undefined}
                        className={
                          active
                            ? "flex gap-3 border-l-[3px] border-forest bg-forest-soft py-3.5 pl-[13px] pr-4"
                            : "flex gap-3 border-l-[3px] border-transparent py-3.5 pl-[13px] pr-4 transition-colors hover:bg-paper"
                        }
                      >
                        <Initials email={ticket.email} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="truncate text-sm font-semibold">{ticket.email.split("@")[0]}</p>
                            <p className="shrink-0 text-xs tabular-nums text-muted">
                              {formatRelative(ticket.updated_at)}
                            </p>
                          </div>
                          <p className="mt-0.5 truncate text-sm text-muted">{ticket.summary ?? ticket.preview}</p>
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                            <StatusPill status={ticket.status} />
                            {ticket.has_draft ? (
                              <span className="rounded-full px-2 py-1 font-medium leading-none text-forest shadow-[inset_0_0_0_1px_var(--forest)]">
                                Draft ready
                              </span>
                            ) : null}
                            {ticket.intent && ticket.intent !== "none" ? (
                              <span
                                className={`rounded-full px-2 py-1 font-medium leading-none ${
                                  ticket.intent === "churn_risk"
                                    ? "bg-copper-soft text-copper"
                                    : "bg-forest-soft text-forest"
                                }`}
                              >
                                {INTENT_LABEL[ticket.intent]}
                              </span>
                            ) : null}
                            {ticket.topic ? <span>{ticket.topic}</span> : null}
                            <span>{ticket.assignee ?? "Unassigned"}</span>
                          </div>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
