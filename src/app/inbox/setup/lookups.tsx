"use client";

import { useState } from "react";
import { ErrorLine, inputClass, primaryButton, secondaryButton, useApi } from "@/components/admin";
import type { Lookup } from "@/lib/lookups";

const EMPTY: Lookup = { name: "", when: "", asks: "", url: "", reply: "" };

const FIELDS: { key: keyof Lookup; label: string; placeholder: string }[] = [
  { key: "name", label: "Name", placeholder: "Order status" },
  { key: "when", label: "When to use it", placeholder: "The customer asks where their order is." },
  { key: "asks", label: "What the customer gives", placeholder: "order number" },
  { key: "url", label: "Address to read, with {value} for what they give", placeholder: "https://yourshop.com/api/orders/{value}" },
  { key: "reply", label: "Reply, with {field} for each value the address returns", placeholder: "Order {value} is {status}. It should arrive {eta}." },
];

export function LookupSettings({ lookups, hasModel, max }: { lookups: Lookup[]; hasModel: boolean; max: number }) {
  const [draft, setDraft] = useState(EMPTY);
  const { call, pending, error } = useApi();
  const save = (next: Lookup[]) => call("/api/lookups", "PUT", { lookups: next });

  async function add(event: React.FormEvent) {
    event.preventDefault();
    if (await save([...lookups, draft])) setDraft(EMPTY);
  }

  return (
    <div className="space-y-4">
      {!hasModel ? (
        <p className="text-xs text-muted">
          Lookups need a model key on the server (<span className="font-mono">OPENAI_API_KEY</span>). Until then the chat ignores them.
        </p>
      ) : null}
      {lookups.length ? (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
          {lookups.map((lookup) => (
            <li key={lookup.name} className="flex items-start justify-between gap-4 px-4 py-3">
              <div className="min-w-0 text-sm">
                <p className="font-medium">{lookup.name}</p>
                <p className="mt-0.5 text-muted">{lookup.when}</p>
                <p className="mt-0.5 truncate font-mono text-xs text-muted">{lookup.url}</p>
              </div>
              <button
                type="button"
                disabled={pending}
                aria-label={`Remove ${lookup.name}`}
                className={secondaryButton}
                onClick={() => void save(lookups.filter((l) => l.name !== lookup.name))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {lookups.length < max ? (
        <form onSubmit={add} className="space-y-3">
          {FIELDS.map(({ key, label, placeholder }) => (
            <label key={key} className="block text-sm">
              <span className="text-muted">{label}</span>
              <input
                required
                value={draft[key]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                placeholder={placeholder}
                className={`${inputClass} mt-1`}
              />
            </label>
          ))}
          <button type="submit" disabled={pending} className={primaryButton}>
            Add lookup
          </button>
        </form>
      ) : null}
      <ErrorLine error={error} />
    </div>
  );
}
