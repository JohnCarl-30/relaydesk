"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DraftKind } from "@/lib/models";

export type DraftView = {
  id: string;
  kind: DraftKind;
  body: string;
  rationale: string;
  model: string;
  /** Articles the draft drew on, with their help-center links. */
  related: { title: string; href: string }[];
};

const REJECT_REASONS = [
  { value: "wrong", label: "Wrong facts" },
  { value: "not_helpful", label: "Not helpful" },
  { value: "tone", label: "Tone" },
  { value: "other", label: "Other" },
];

const OUTCOME_NOTE: Record<string, string> = {
  disabled: "AI drafts are off.",
  rate_limited: "Draft limit reached for this ticket today.",
  error: "Drafting failed. Try again or reply yourself.",
};

export function DraftCard({
  ticketId,
  draft,
  needsHumanReason,
  enabled,
}: {
  ticketId: string;
  draft: DraftView | null;
  needsHumanReason: string | null;
  enabled: boolean;
}) {
  const router = useRouter();
  const [text, setText] = useState(draft?.body ?? "");
  const [reason, setReason] = useState("wrong");
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function call(url: string, payload?: object) {
    setPending(true);
    setNote(null);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload ?? {}),
    });
    setPending(false);
    const data = (await res.json().catch(() => ({}))) as { outcome?: string; error?: string };
    if (!res.ok) {
      setNote(data.error ?? "Something went wrong.");
      return;
    }
    if (data.outcome && OUTCOME_NOTE[data.outcome]) setNote(OUTCOME_NOTE[data.outcome]);
    router.refresh();
  }

  const regenerate = () => void call(`/api/tickets/${ticketId}/draft`);

  if (!draft) {
    return (
      <section aria-label="Suggested reply" className="mx-7 mt-3 rounded-[10px] bg-forest-soft px-[18px] py-2.5 text-sm">
        <div className="flex items-center justify-between gap-3">
          <p className="text-muted">
            {enabled ? "No suggested reply yet." : "AI drafts are off."}
            {needsHumanReason ? <span className="ml-1 text-ink">{needsHumanReason}</span> : null}
          </p>
          {enabled ? (
            <button
              type="button"
              onClick={regenerate}
              disabled={pending}
              className="shrink-0 text-xs font-medium text-forest transition-colors hover:text-forest-2 disabled:opacity-50"
            >
              {pending ? "Drafting…" : "Draft a reply"}
            </button>
          ) : null}
        </div>
        {note ? <p role="status" className="mt-1 text-xs text-copper">{note}</p> : null}
      </section>
    );
  }

  const send = () => void call(`/api/tickets/${ticketId}/draft/${draft.id}`, { action: "send", body: text });
  const outlined =
    "rounded-full px-4 py-2.5 text-sm font-medium leading-none shadow-[inset_0_0_0_1px_var(--line)] transition hover:bg-paper active:scale-[0.98] disabled:opacity-50";

  return (
    <section
      aria-label="Suggested reply"
      className="mx-7 mb-6 mt-3 overflow-hidden rounded-2xl bg-card shadow-[inset_0_0_0_1px_var(--line),0_20px_40px_-24px_rgb(27_61_49/0.3)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 bg-forest-soft px-[18px] py-3">
        <p className="flex items-center gap-2.5 text-sm">
          <span className="font-medium text-forest">Suggested reply</span>
          <span className="rounded-full px-2 py-1 text-xs font-medium leading-none text-forest shadow-[inset_0_0_0_1px_var(--forest)]">
            {draft.kind === "answer" ? "Answer" : "Holding reply"}
          </span>
          <span className="text-xs text-muted">{draft.model}</span>
        </p>
        <button
          type="button"
          onClick={regenerate}
          disabled={pending}
          className="text-xs text-muted transition-colors hover:text-ink disabled:opacity-50"
        >
          Regenerate
        </button>
      </div>
      <textarea
        aria-label="Suggested reply text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !pending && text.trim()) {
            e.preventDefault();
            send();
          }
        }}
        rows={4}
        className="block w-full resize-none bg-transparent px-[18px] pb-1.5 pt-4 text-base leading-[1.6] outline-none"
      />
      <div className="space-y-1 px-[18px] pb-3.5 text-xs text-muted">
        <p>{draft.rationale}</p>
        {draft.related.length ? (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            Related:
            {draft.related.map(({ title, href }) => (
              <Link key={title} href={href} className="text-ink underline underline-offset-[3px] hover:text-forest">
                {title}
              </Link>
            ))}
          </p>
        ) : null}
      </div>
      {note ? <p role="status" className="px-[18px] pb-3 text-xs text-copper">{note}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-[18px] py-3">
        <p className="text-xs text-muted">Edit the text before sending if you like · ⌘ Enter to send</p>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor={`reject-${draft.id}`}>Reject reason</label>
          <select
            id={`reject-${draft.id}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="rounded-full border border-line bg-card px-3 py-2 text-xs"
          >
            {REJECT_REASONS.map((r) => (
              <option key={r.value} value={r.value}>{r.label}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={pending}
            onClick={() => void call(`/api/tickets/${ticketId}/draft/${draft.id}`, { action: "reject", reason })}
            className={outlined}
          >
            Reject
          </button>
          <button
            type="button"
            disabled={pending || !text.trim()}
            onClick={send}
            className="rounded-full bg-forest px-4 py-2.5 text-sm font-medium leading-none text-paper transition hover:bg-forest-2 active:scale-[0.98] disabled:opacity-50"
          >
            {text.trim() === draft.body ? "Send" : "Send edited"}
          </button>
        </div>
      </div>
    </section>
  );
}
