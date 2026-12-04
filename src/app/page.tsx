import type { Metadata } from "next";
import Link from "next/link";
import { HeroChat, InboxSwitch, Reveal, RevealHeadline, StepArt } from "@/components/landing";
import { IconChevron } from "@/components/ui";
import { Brand } from "@/components/Brand";

const REPO = "https://github.com/JohnCarl-30/relaydesk";
// Until the product has its own domain and mailbox (#18), the maker's address.
const CONTACT_EMAIL = "johncarlsantos30@gmail.com";

const description =
  "A help desk for Philippine clinics, online brands, and service businesses. It answers customers from your FAQ and passes the questions it can't answer to your team.";

export const metadata: Metadata = {
  title: "Relaydesk, answers your customers from your own FAQ",
  description,
  openGraph: { title: "Relaydesk", description, siteName: "Relaydesk", type: "website" },
};

const PROMISES = [
  {
    title: "Answers from your FAQ",
    body: "Every reply links the FAQ entry it came from, so customers can check it and you can see why it said what it said.",
  },
  {
    title: "Taglish is fine",
    body: "Customers can ask in English or Taglish, typed or by voice, in the chat on your site.",
  },
  {
    title: "Passes on what it can't answer",
    body: "When your FAQ doesn't cover a question, the customer leaves an email and your team gets a ticket with the whole conversation.",
  },
];

const STEPS = [
  { title: "Paste your FAQ", body: "Or import a Markdown file where each heading is a question. Relaydesk answers only from what's in it." },
  { title: "Add the widget", body: "Copy one script tag into your site. The chat bubble shows up in the corner." },
  { title: "Work the inbox", body: "Only the questions it couldn't answer land here, with the conversation attached." },
];

const UNDER_THE_HOOD = [
  { stat: "55 of 60", label: "test questions where it found the FAQ entry with the answer", href: `${REPO}/blob/main/eval/README.md`, link: "Retrieval test" },
  { stat: "0", label: "tickets opened for questions the FAQ already answered, in 23 tests", href: `${REPO}/blob/main/eval/escalation.md`, link: "Escalation test" },
  { stat: "Every", label: "update has to pass these tests before it reaches your site", href: `${REPO}/blob/main/.github/workflows/experiments.yml`, link: "The release check" },
  { stat: "Postgres", label: "keeps your tickets and conversations, and can be restored to an earlier point in time", href: `${REPO}/blob/main/RUNBOOK.md#restore`, link: "Runbook" },
];

const PAGE = "mx-auto max-w-[73rem] px-6";
const PILL =
  "group inline-flex items-center gap-2 rounded-full text-sm font-medium transition active:scale-[0.97]";

function PrimaryCta({ onDeep = false, large = false }: { onDeep?: boolean; large?: boolean }) {
  return (
    <Link
      href="/signup"
      className={`${PILL} ${large ? "px-7 py-4 text-base" : "px-5 py-3.5"} ${
        onDeep ? "bg-paper text-deep hover:bg-card" : "bg-forest text-paper hover:bg-forest-2"
      }`}
    >
      Set up your help desk
      <IconChevron className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

const fadeUp =
  "translate-y-2 opacity-0 transition duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-data-seen:translate-y-0 group-data-seen:opacity-100";
const eyebrow = "text-sm text-muted";

export default function LandingPage() {
  return (
    <div className="min-h-full bg-paper text-ink">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-paper px-3 py-2 text-sm text-deep focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
      >
        Skip to content
      </a>
      <header data-surface="dark" className="sticky top-0 z-30 bg-deep/95 backdrop-blur">
        <div className={`${PAGE} flex h-[4.5rem] items-center justify-between text-sm`}>
          <Link href="/">
            <Brand onDeep />
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1 text-on-deep-muted sm:gap-5">
            <a href="#how" className="hidden px-2 py-1.5 transition-colors hover:text-paper sm:block">
              How it works
            </a>
            <Link href="/demo" className="hidden px-2 py-1.5 transition-colors hover:text-paper sm:block">
              Demo
            </Link>
            <a href="#contact" className="hidden px-2 py-1.5 transition-colors hover:text-paper sm:block">
              Contact
            </a>
            <Link href="/login" className="px-2 py-1.5 transition-colors hover:text-paper">
              Log in
            </Link>
            <Link
              href="/signup"
              className="rounded-full bg-paper px-4 py-2 font-medium text-deep transition hover:bg-card active:scale-[0.97]"
            >
              Start free
            </Link>
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="outline-none">
        <section data-surface="dark" className="bg-deep text-paper">
          <div
            className={`${PAGE} grid items-center gap-12 pb-24 pt-14 xl:grid-cols-[minmax(0,1fr)_460px] xl:gap-10 xl:pb-28 xl:pt-16`}
          >
            <Reveal>
              <p className={`max-w-sm text-sm text-on-deep-muted ${fadeUp}`}>
                For clinics, online brands, and service businesses that answer the same questions all day
              </p>
              <RevealHeadline
                className="mt-6 font-serif text-[2.6rem] leading-[1.04] tracking-[-0.025em] sm:text-6xl xl:whitespace-nowrap xl:text-[3.625rem]"
                lines={[
                  "Answers your customers",
                  "from your own FAQ.",
                  <em key="hand-off" className="text-copper-on-deep">
                    The hard ones come to you.
                  </em>,
                ]}
              />
              <p className={`mt-7 max-w-xl text-lg leading-[1.55] text-on-deep-muted delay-500 ${fadeUp}`}>
                Relaydesk sits on your website, answers from your FAQ, and links the entry it used. When your FAQ
                doesn&apos;t cover a question, it opens a ticket for your team.
              </p>
              <div className={`mt-9 flex flex-wrap items-center gap-3 delay-[600ms] ${fadeUp}`}>
                <PrimaryCta onDeep large />
                <Link
                  href="/demo"
                  className={`${PILL} px-7 py-4 text-base shadow-[inset_0_0_0_1px_rgb(243_238_228/0.35)] hover:bg-paper/10`}
                >
                  Try the demo
                </Link>
              </div>
              <p className={`mt-5 text-sm text-on-deep-muted delay-700 ${fadeUp}`}>
                Paste your FAQ, add one line to your site. No call with sales.
              </p>
            </Reveal>
            <HeroChat />
          </div>
        </section>

        <section className={`${PAGE} pb-24 pt-24 sm:pt-28`}>
          <InboxSwitch />
          <Reveal className="mt-24 grid gap-10 border-t border-line pt-10 sm:grid-cols-3 sm:gap-12">
            {PROMISES.map((p, i) => (
              <div key={p.title} style={{ transitionDelay: `${i * 100}ms` }} className={fadeUp}>
                <h3 className="font-serif text-2xl tracking-tight">{p.title}</h3>
                <p className="mt-2.5 text-sm leading-[1.65] text-muted">{p.body}</p>
              </div>
            ))}
          </Reveal>
        </section>

        <section id="how" className="scroll-mt-[4.5rem] bg-card">
          <div className={`${PAGE} py-24 sm:py-28`}>
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className={eyebrow}>How it works</p>
                <h2 className="mt-3 font-serif text-4xl leading-[1.05] tracking-[-0.02em] sm:text-[2.75rem]">
                  Set up in three steps.
                </h2>
              </div>
              <PrimaryCta />
            </div>
            <Reveal>
              <ol className="mt-14 grid gap-12 md:grid-cols-3 md:gap-8">
                {STEPS.map((step, i) => (
                  <li key={step.title} style={{ transitionDelay: `${i * 120}ms` }} className={fadeUp}>
                    <StepArt step={i} />
                    <span className="mt-6 flex h-7 w-7 items-center justify-center rounded-full bg-forest text-sm font-medium tabular-nums text-paper">
                      {i + 1}
                    </span>
                    <h3 className="mt-3.5 font-serif text-2xl tracking-tight">{step.title}</h3>
                    <p className="mt-2 text-sm leading-[1.6] text-muted">{step.body}</p>
                  </li>
                ))}
              </ol>
            </Reveal>
          </div>
        </section>

        <section data-surface="dark" className="bg-deep text-paper">
          <div className={`${PAGE} py-24 sm:py-28`}>
            <p className="text-sm text-on-deep-muted">How it&apos;s tested</p>
            <div className="mt-3 grid items-end gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-[4.5rem]">
              <h2 className="font-serif text-4xl leading-[1.08] tracking-[-0.02em] sm:text-[2.75rem]">
                We check it against customer questions before every update.
              </h2>
              <p className="leading-[1.65] text-on-deep-muted">
                The test questions come with the right answers written down, so we can see when it gets one wrong.
                Each number links to its test if you or your developer want to check it.
              </p>
            </div>
            <ul className="mt-16 grid gap-10 border-t border-line-on-deep pt-10 sm:grid-cols-2 lg:grid-cols-4">
              {UNDER_THE_HOOD.map((item) => (
                <li key={item.label}>
                  <a href={item.href} className="group flex flex-col gap-2.5">
                    <span className="whitespace-nowrap font-serif text-6xl leading-none tracking-[-0.02em] tabular-nums">
                      {item.stat}
                    </span>
                    <span className="max-w-[15rem] text-sm leading-normal text-on-deep-muted">{item.label}</span>
                    <span className="mt-1 text-xs font-medium underline underline-offset-[3px] group-hover:text-copper-on-deep">
                      {item.link} <span aria-hidden>↗</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="contact" className="scroll-mt-[4.5rem]">
          <div className={`${PAGE} grid gap-10 py-24 sm:py-28 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-[4.5rem]`}>
            <div>
              <p className={eyebrow}>Get in touch</p>
              <h2 className="mt-3 font-serif text-5xl leading-[1.02] tracking-[-0.025em] sm:text-6xl">
                Run it on your questions <em>for free.</em>
              </h2>
            </div>
            <div className="lg:pt-9">
              <p className="text-lg leading-[1.6]">
                Relaydesk is looking for its first few pilots: a dental or medical clinic with a receptionist, a
                Facebook or Instagram brand with one to three people on chat, or a salon, repair shop, or tutoring
                centre.
              </p>
              <p className="mt-5 leading-[1.7] text-muted">
                The pilot is free. In return, the conversations it handles, with customer details removed, become
                test questions every change has to pass before it ships.
              </p>
              <p className="mt-4 leading-[1.7] text-muted">
                Send the questions your customers ask most and a link to your page, and you&apos;ll get a working help
                desk on them within the week.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-4">
                <a
                  href={`mailto:${CONTACT_EMAIL}?subject=Relaydesk%20pilot`}
                  className={`${PILL} bg-forest px-7 py-4 text-base text-paper hover:bg-forest-2`}
                >
                  Email about a pilot
                </a>
                <span className="text-sm text-muted">{CONTACT_EMAIL}</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className={`${PAGE} pb-12`}>
        <div className="flex flex-col gap-6 border-t border-line pt-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
          <Brand />
          <div className="flex flex-wrap gap-x-7 gap-y-2">
            <Link href="/demo" className="transition-colors hover:text-ink">
              Try the demo
            </Link>
            <Link href="/login" className="transition-colors hover:text-ink">
              Log in
            </Link>
            <a href={REPO} className="transition-colors hover:text-ink">
              GitHub
            </a>
            <a href={`mailto:${CONTACT_EMAIL}`} className="transition-colors hover:text-ink">
              {CONTACT_EMAIL}
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
