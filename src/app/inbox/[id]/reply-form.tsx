"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ReplyForm({ ticketId, email }: { ticketId: string; email: string }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send() {
    const text = body.trim();
    if (!text || pending) return;
    setError(null);
    setPending(true);
    const res = await fetch(`/api/tickets/${ticketId}/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: text }),
    });
    setPending(false);
    if (!res.ok) {
      setError("Could not send");
      return;
    }
    setBody("");
    router.refresh();
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    void send();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void send();
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="mx-7 mb-6 mt-3 overflow-hidden rounded-2xl bg-card shadow-[inset_0_0_0_1px_var(--line),0_20px_40px_-24px_rgb(27_61_49/0.3)]"
    >
      <textarea
        required
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={onKeyDown}
        rows={3}
        placeholder={`Reply to ${email}…`}
        className="block w-full resize-none bg-transparent px-[18px] pb-2 pt-4 text-base leading-[1.6] outline-none placeholder:text-muted"
      />
      {error ? <p role="alert" className="px-[18px] pb-2 text-sm text-copper">{error}</p> : null}
      <div className="flex items-center justify-between gap-3 border-t border-line px-[18px] py-3">
        <p className="truncate text-xs text-muted">Replies go to {email} · ⌘ Enter to send</p>
        <button
          type="submit"
          disabled={pending}
          className="shrink-0 rounded-full bg-forest px-4 py-2.5 text-sm font-medium leading-none text-paper transition hover:bg-forest-2 active:scale-[0.98] disabled:opacity-50"
        >
          Send
        </button>
      </div>
    </form>
  );
}
