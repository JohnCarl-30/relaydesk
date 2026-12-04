"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Article } from "@/lib/articles";
import { IconChevron, IconSearch } from "@/components/ui";

export function HelpIndex({
  articles,
  base,
  intro,
  categoryBlurbs = {},
}: {
  articles: Article[];
  /** Path the article links hang off, e.g. "/help" or "/h/acme". */
  base: string;
  intro: string;
  categoryBlurbs?: Record<string, string>;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const groups = useMemo(() => {
    const filtered = q
      ? articles.filter(
          (a) =>
            a.title.toLowerCase().includes(q) ||
            a.summary.toLowerCase().includes(q) ||
            a.body.toLowerCase().includes(q) ||
            a.category.toLowerCase().includes(q),
        )
      : articles;
    const map = new Map<string, Article[]>();
    for (const article of filtered) {
      const list = map.get(article.category) ?? [];
      list.push(article);
      map.set(article.category, list);
    }
    return [...map.entries()];
  }, [articles, q]);

  return (
    <main className="mx-auto max-w-4xl px-6 py-16">
      <h1 className="text-center font-serif text-5xl leading-[1.02] tracking-[-0.025em] sm:text-6xl">
        How can we help?
      </h1>
      <p className="mx-auto mt-3 max-w-lg text-center text-muted">{intro}</p>
      <label className="relative mx-auto mt-8 block max-w-xl">
        <span className="sr-only">Search articles</span>
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted">
          <IconSearch className="h-[18px] w-[18px]" />
        </span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Describe your issue"
          className="w-full rounded-full border border-line bg-card py-3.5 pl-11 pr-5 text-sm outline-none ring-forest/20 focus:ring-2"
        />
      </label>

      {groups.length === 0 ? (
        <p className="mt-12 text-center text-sm text-muted">
          No articles match &ldquo;{query}&rdquo;.
        </p>
      ) : q ? (
        <ul className="mx-auto mt-10 max-w-xl divide-y divide-line overflow-hidden rounded-xl border border-line bg-card">
          {groups.flatMap(([, list]) => list).map((article) => (
            <li key={article.slug}>
              <Link href={`${base}/${article.slug}`} className="block px-5 py-4 transition-colors hover:bg-paper">
                <p className="text-xs font-medium text-muted">
                  {article.category}
                </p>
                <p className="mt-1 font-medium">{article.title}</p>
                <p className="mt-0.5 text-sm text-muted">{article.summary}</p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mx-auto mt-14 max-w-4xl divide-y divide-line border-y border-line">
          {groups.map(([category, list]) => (
            <section
              key={category}
              className="grid gap-3 py-7 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-10"
            >
              <div>
                <h2 className="font-serif text-xl tracking-tight">{category}</h2>
                <p className="mt-1 text-sm text-muted">{categoryBlurbs[category] ?? ""}</p>
                <p className="mt-2 text-xs tabular-nums text-muted">
                  {list.length} {list.length === 1 ? "article" : "articles"}
                </p>
              </div>
              <ul className="-mx-3">
                {list.map((article) => (
                  <li key={article.slug}>
                    <Link
                      href={`${base}/${article.slug}`}
                      className="group flex items-center justify-between gap-4 rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-card"
                    >
                      <span>{article.title}</span>
                      <IconChevron className="h-4 w-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-forest" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
