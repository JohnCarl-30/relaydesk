import Link from "next/link";
import { redirect } from "next/navigation";
import { Section } from "@/components/admin";
import { currentStaff } from "@/lib/auth";
import { chatResults, getBusiness } from "@/lib/db";
import { gapGroups } from "@/lib/gap-report";
import { tokenize } from "@/lib/tokenize";

const DAYS = 30;

export default async function ResultsPage() {
  const staff = await currentStaff();
  if (!staff) redirect("/login");
  const business = await getBusiness(staff.business_id);
  if (!business) redirect("/login");
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  const results = await chatResults(business.id, since);
  const gaps = gapGroups(results.missed, tokenize(business.name));
  const answered = results.chats - results.ticketed;

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="font-serif text-4xl leading-[1.05] tracking-[-0.02em]">Results</h1>
      <p className="mt-3 text-sm leading-[1.6] text-muted">What the chat did for {business.name} in the last {DAYS} days.</p>

      <dl className="mt-8 grid gap-3 sm:grid-cols-3">
        {[
          { label: "Chats", value: results.chats },
          {
            label: "Answered without a ticket",
            value: answered,
            note: results.chats ? `${Math.round((answered / results.chats) * 100)}% of chats` : undefined,
          },
          { label: "Became tickets", value: results.ticketed },
        ].map((stat) => (
          <div key={stat.label} className="rounded-2xl bg-card px-4 py-3.5 shadow-[inset_0_0_0_1px_var(--line)]">
            <dt className="text-sm text-muted">{stat.label}</dt>
            <dd className="mt-1 font-serif text-3xl tracking-tight">{stat.value}</dd>
            {stat.note ? <dd className="mt-0.5 text-xs text-muted">{stat.note}</dd> : null}
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs leading-[1.6] text-muted">
        A chat counts as answered when it never became a ticket. That includes visitors who left without saying whether the answer helped.
      </p>

      <div className="mt-10">
        <Section title="Articles the chat used most" description="The articles it cited in its answers.">
          {results.cited.length ? (
            <ol className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
              {results.cited.map(({ title, uses }) => (
                <li key={title} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                  <span className="min-w-0 truncate">{title}</span>
                  <span className="shrink-0 text-muted">
                    {uses} {uses === 1 ? "answer" : "answers"}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">No cited answers yet.</p>
          )}
        </Section>

        <Section
          title="Questions it couldn't answer"
          description="Questions that became tickets more than once, grouped by the word they share. Each group is an article worth writing."
        >
          {gaps.length ? (
            <ul className="space-y-3">
              {gaps.map((gap) => (
                <li key={gap.term} className="rounded-xl border border-line bg-card px-4 py-3">
                  <p className="text-sm font-medium">
                    {gap.term} <span className="font-normal text-muted">· {gap.questions.length} questions</span>
                  </p>
                  <ul className="mt-1.5 space-y-1 text-sm text-muted">
                    {gap.questions.map((question, i) => (
                      // The same question can be asked twice, so the text alone is no key.
                      <li key={`${i}-${question}`}>{question}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              {results.ticketed
                ? "No question came up twice. The tickets are in the inbox."
                : "Nothing became a ticket."}
            </p>
          )}
          <p className="mt-4 text-sm">
            <Link href="/inbox/articles" className="text-forest underline underline-offset-2">
              Write an article
            </Link>
          </p>
        </Section>
      </div>
    </main>
  );
}
