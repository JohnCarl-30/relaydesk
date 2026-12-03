"use client";

import { useEffect, useRef, useState } from "react";

const EASE = "ease-[cubic-bezier(0.22,1,0.36,1)]";

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True once the element has scrolled into view. Never flips back, so motion runs once. */
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, seen] as const;
}

/** Fades and lifts its children in when they scroll into view. Children can use `group-data-seen:`. */
export function Reveal({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  return (
    <div ref={ref} data-seen={seen || undefined} className={`group ${className}`}>
      {children}
    </div>
  );
}

/** A headline whose lines slide up out of a mask, one after another. */
export function RevealHeadline({ lines, className = "" }: { lines: React.ReactNode[]; className?: string }) {
  const [ref, seen] = useSeen<HTMLHeadingElement>();
  return (
    <h1 ref={ref} data-seen={seen || undefined} className={`group ${className}`}>
      {lines.map((line, i) => (
        <span key={i} className="block overflow-hidden pb-[0.08em]">
          <span
            style={{ transitionDelay: `${100 + i * 90}ms` }}
            className={`inline-block translate-y-[105%] transition-transform duration-700 ${EASE} group-data-seen:translate-y-0`}
          >
            {line}
          </span>
        </span>
      ))}
    </h1>
  );
}

type Line = { from: "customer" | "bot"; text: React.ReactNode; source?: string };

const CHAT: Line[] = [
  { from: "customer", text: "Hi po! Pwede ba i-move yung cleaning ko bukas sa Saturday?" },
  {
    from: "bot",
    text: (
      <>
        Yes. You can reschedule up to 24 hours before your appointment from{" "}
        <b className="font-medium">My Bookings → Reschedule</b>.
      </>
    ),
    source: "Rescheduling an appointment",
  },
  { from: "customer", text: "May discount ba kung buong pamilya kami, 5 kami?" },
  {
    from: "bot",
    text: "I don't have an answer on group discounts, so I've passed this to the team. They'll email you.",
  },
];

const TRANSCRIPT =
  "Example conversation. Customer: Hi po! Pwede ba i-move yung cleaning ko bukas sa Saturday? " +
  "Assistant: Yes. You can reschedule up to 24 hours before your appointment from My Bookings, Reschedule. Source: Rescheduling an appointment. " +
  "Customer: May discount ba kung buong pamilya kami, 5 kami? " +
  "Assistant: I don't have an answer on group discounts, so I've passed this to the team. They'll email you. " +
  "A new ticket, Group discount for 5, lands in the staff inbox.";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The hero's scripted widget conversation. It plays once, when it scrolls into view. */
export function HeroChat() {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const [shown, setShown] = useState(0);
  const [typing, setTyping] = useState(false);
  const [ticket, setTicket] = useState(false);

  useEffect(() => {
    if (!seen) return;
    // Reduced motion: same steps, no pauses, so the finished conversation shows at once.
    const pause = reducedMotion() ? () => wait(0) : wait;
    let live = true;
    (async () => {
      await pause(500);
      for (let i = 0; i < CHAT.length && live; i++) {
        if (CHAT[i].from === "bot") {
          setTyping(true);
          await pause(900);
          if (!live) return;
          setTyping(false);
        }
        setShown(i + 1);
        await pause(CHAT[i].from === "bot" ? 1200 : 650);
      }
      if (live) setTicket(true);
    })();
    return () => {
      live = false;
    };
  }, [seen]);

  return (
    <div ref={ref} className="flex flex-col">
      <p className="sr-only">{TRANSCRIPT}</p>
      {/* On the customer's side: the widget on the business's website. */}
      <div
        aria-hidden
        className="flex min-h-[26.5rem] w-full max-w-[372px] flex-col gap-2.5 self-end rounded-3xl bg-paper p-[18px] text-ink shadow-[0_30px_60px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex items-center gap-2 border-b border-line pb-3 text-xs text-muted">
          <span className="h-[7px] w-[7px] rounded-full bg-[#3c9a6e]" />
          <b className="font-semibold text-ink">Luma Dental</b> usually answers instantly
        </div>
        {CHAT.slice(0, shown).map((line, i) => (
          <div
            key={i}
            className={`max-w-[86%] animate-rise px-3.5 py-2.5 text-sm leading-[1.45] ${
              line.from === "customer"
                ? "self-end rounded-[18px] rounded-br-[5px] bg-forest text-paper"
                : "self-start rounded-[18px] rounded-bl-[5px] bg-card shadow-[inset_0_0_0_1px_var(--line)]"
            }`}
          >
            {line.text}
            {line.source && (
              <span className="mt-2 block border-t border-line pt-2 text-xs font-medium text-forest">
                {line.source}
              </span>
            )}
          </div>
        ))}
        {typing && (
          <div className="flex gap-1 self-start rounded-[18px] bg-card px-3.5 py-3 shadow-[inset_0_0_0_1px_var(--line)]">
            {[0, 150, 300].map((d) => (
              <span
                key={d}
                style={{ animationDelay: `${d}ms` }}
                className="h-1.5 w-1.5 animate-typing rounded-full bg-muted"
              />
            ))}
          </div>
        )}
      </div>
      {/* The relay: the unanswered question crosses to the staff side as a ticket. */}
      <svg
        aria-hidden
        viewBox="0 0 120 80"
        fill="none"
        className={`ml-[32%] h-20 w-[120px] transition-opacity duration-500 ${ticket ? "opacity-100" : "opacity-0"}`}
      >
        <path
          d="M112 2C112 44 40 20 22 70"
          stroke="var(--copper-on-deep)"
          strokeWidth="2"
          strokeDasharray="2 7"
          strokeLinecap="round"
        />
        <path
          d="M12 60 21 73 33 64"
          stroke="var(--copper-on-deep)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div
        aria-hidden
        className={`w-full max-w-[316px] self-start rounded-2xl bg-card p-[18px] text-ink shadow-[0_30px_60px_-20px_rgb(0_0_0/0.5)] transition duration-500 ease-[cubic-bezier(0.34,1.4,0.64,1)] ${
          ticket ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="rounded-full bg-copper px-2.5 py-1 text-xs font-medium leading-none text-paper">
            New ticket
          </span>
          <span className="text-xs text-muted">In your inbox · just now</span>
        </div>
        <p className="mt-3 font-serif text-2xl leading-[1.15] tracking-tight">Group discount for 5</p>
        <p className="mt-1.5 text-sm leading-[1.45] text-muted">Customer email and the whole conversation attached.</p>
      </div>
    </div>
  );
}

const INBOX: { q: string; needsYou?: boolean }[] = [
  { q: "Magkano po yung cleaning?" },
  { q: "Open ba kayo ng Sunday?" },
  { q: "Paano mag-reschedule?" },
  { q: "Do you accept HMO?" },
  { q: "May parking ba?" },
  { q: "Pwede ba GCash?" },
  { q: "Masakit ngipin ko since last week, emergency ba?", needsYou: true },
  { q: "Group discount for 5?", needsYou: true },
];
const NEEDS_YOU = INBOX.filter((m) => m.needsYou).length;

/** "Without / with relaydesk" over the same morning's messages. Flips itself once, then it's the visitor's. */
export function InboxSwitch() {
  const [ref, seen] = useSeen<HTMLDivElement>();
  const [on, setOn] = useState(false);
  const [count, setCount] = useState(INBOX.length);
  const target = on ? NEEDS_YOU : INBOX.length;

  useEffect(() => {
    if (!seen) return;
    const t = setTimeout(() => setOn(true), 900);
    return () => clearTimeout(t);
  }, [seen]);

  useEffect(() => {
    if (count === target) return;
    const fast = reducedMotion();
    const t = setTimeout(() => setCount((c) => (fast ? target : c + (c < target ? 1 : -1))), fast ? 0 : 55);
    return () => clearTimeout(t);
  }, [count, target]);

  return (
    <div ref={ref} className="grid items-center gap-12 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-[4.5rem]">
      <div>
        <h2 className="font-serif text-5xl leading-[1.02] tracking-[-0.025em] sm:text-6xl">
          {INBOX.length} new messages since lunch. Only <span className="text-copper">{NEEDS_YOU}</span> need you.
        </h2>
        <p className="mt-6 max-w-md text-lg leading-[1.55] text-muted">
          Most of what customers ask is already in your FAQ. Relaydesk answers those on your website and leaves you
          the questions that need a person.
        </p>
        <div role="group" aria-label="Compare" className="relative mt-8 inline-flex rounded-full bg-panel p-1 text-sm">
          <span
            aria-hidden
            className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-card shadow-sm transition-transform duration-300 ${EASE} ${
              on ? "translate-x-full" : ""
            }`}
          />
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={on === value}
              onClick={() => setOn(value)}
              className={`relative w-40 rounded-full py-2 font-medium transition-colors ${
                on === value ? "text-ink" : "text-muted hover:text-ink"
              }`}
            >
              {value ? "With Relaydesk" : "Without Relaydesk"}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="flex items-baseline justify-between px-1 pb-3 text-sm text-muted">
          <span>Luma Dental, since lunch</span>
          <span>
            Waiting on you: <span className="font-semibold tabular-nums text-ink">{count}</span>
          </span>
        </p>
        <ul className="divide-y divide-line overflow-hidden rounded-2xl bg-card shadow-[inset_0_0_0_1px_var(--line),0_24px_48px_-24px_rgb(27_61_49/0.28)]">
          {INBOX.map((m, i) => {
            const state = !on ? "unread" : m.needsYou ? "you" : "done";
            const delay = { transitionDelay: on ? `${i * 90}ms` : "0ms" };
            return (
              <li
                key={m.q}
                style={delay}
                className={`grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-3 px-[18px] py-[13px] text-sm transition-colors duration-300 ${
                  state === "you" ? "bg-copper-soft" : ""
                }`}
              >
                <span
                  style={delay}
                  className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border-[1.5px] transition-colors duration-300 ${
                    state === "done" ? "border-[#3c9a6e] bg-[#3c9a6e]" : state === "you" ? "border-copper" : "border-line"
                  }`}
                >
                  {state === "done" && (
                    <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden>
                      <path d="M2 6.5l2.5 2.5L10 3" fill="none" stroke="#fff" strokeWidth="2.5" />
                    </svg>
                  )}
                </span>
                <span
                  style={delay}
                  className={`truncate transition-colors duration-300 ${
                    state === "done" ? "text-muted" : state === "you" ? "font-medium" : ""
                  }`}
                >
                  {m.q}
                </span>
                <span className={`text-xs ${state === "you" ? "font-semibold text-copper" : "text-muted"}`}>
                  {state === "unread" ? "Unread" : state === "you" ? "Needs you" : "Answered from FAQ"}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

const ART = "flex h-[200px] items-center justify-center overflow-hidden rounded-2xl bg-panel p-5";
const ART_SHADOW = "shadow-[0_12px_24px_-12px_rgb(27_61_49/0.3)]";

/** A small picture of each setup step: the FAQ you paste, the script tag, the inbox. */
export function StepArt({ step }: { step: number }) {
  if (step === 0) {
    return (
      <div aria-hidden className={ART}>
        <div
          className={`-mb-9 w-full self-end rounded-[10px] bg-card px-[18px] py-4 font-mono text-xs leading-[1.75] text-muted ${ART_SHADOW}`}
        >
          <span className="font-medium text-ink">## Do you accept HMO?</span>
          <br />
          Yes. Bring your HMO card and a valid ID.
          <br />
          <span className="font-medium text-ink">## Open ba kayo ng Sunday?</span>
          <br />
          Open kami 9 am to 3 pm tuwing Linggo.
          <br />
          <span className="font-medium text-ink">## Pwede ba GCash?</span>
        </div>
      </div>
    );
  }
  if (step === 1) {
    return (
      <div aria-hidden className={ART}>
        <div className="relative h-full w-full">
          <div className="overflow-hidden whitespace-nowrap rounded-[10px] bg-deep px-4 py-3.5 font-mono text-xs leading-[1.7] text-paper">
            {'<script src="…/embed.js"'}
            <br />
            {'  data-business="luma-dental"'}
            <br />
            {"  async></script>"}
          </div>
          <span className="absolute bottom-0 right-0 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-forest shadow-[0_12px_24px_-8px_rgb(27_61_49/0.5)]">
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none">
              <path d="M5 5h11a4 4 0 0 1 4 4v3a4 4 0 0 1-4 4h-4l-4 3v-3H7a2 2 0 0 1-2-2V5Z" fill="var(--paper)" />
            </svg>
          </span>
        </div>
      </div>
    );
  }
  const rows = [
    { initial: "A", name: "ana.reyes", time: "Just now", preview: "Group discount for 5?", flag: "Needs you" },
    { initial: "P", name: "paolo.cruz", time: "18m", preview: "Masakit ngipin ko since last week", flag: "Draft ready" },
  ];
  return (
    <div aria-hidden className={ART}>
      <div className={`-mb-[52px] w-full self-end divide-y divide-line overflow-hidden rounded-[10px] bg-card ${ART_SHADOW}`}>
        {rows.map((row) => (
          <div key={row.name} className="flex gap-3 px-4 py-3.5">
            <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-panel text-sm font-medium">
              {row.initial}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-semibold">{row.name}</span>
                <span className="text-xs text-muted">{row.time}</span>
              </p>
              <p className="mt-0.5 truncate text-sm text-muted">{row.preview}</p>
              <p className="mt-2 flex items-center gap-2 text-xs">
                <span className="rounded-full bg-panel px-2 py-1 font-medium leading-none">Open</span>
                <span
                  className={`rounded-full px-2 py-1 font-medium leading-none ${
                    row.flag === "Needs you"
                      ? "bg-copper-soft text-copper"
                      : "text-forest shadow-[inset_0_0_0_1px_var(--forest)]"
                  }`}
                >
                  {row.flag}
                </span>
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
