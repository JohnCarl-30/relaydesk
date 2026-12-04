"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DashboardPreview } from "@/components/DashboardPreview";
import { Logo } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      setError("Wrong email or password.");
      return;
    }
    router.push("/inbox");
    router.refresh();
  }

  return (
    <main className="grid min-h-dvh lg:grid-cols-2">
      <section className="flex flex-col bg-card px-6 py-8">
        <Link href="/" className="text-sm">
          <Logo />
        </Link>
        <form onSubmit={onSubmit} className="m-auto w-full max-w-sm py-16">
          <h1 className="font-serif text-4xl leading-[1.05] tracking-[-0.02em]">Staff inbox</h1>
          <p className="mt-3 text-sm leading-[1.6] text-muted">
            Nimbus demo: <code className="text-ink">staff@nimbus.demo</code> with password{" "}
            <code className="text-ink">nimbus-demo</code>.
          </p>
          <label className="mt-8 block text-sm">
            <span className="text-muted">Email</span>
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-[10px] border border-line bg-paper px-3.5 py-3 text-sm outline-none ring-forest/30 focus:ring-2"
              autoFocus
            />
          </label>
          <label className="mt-4 block text-sm">
            <span className="text-muted">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              className="mt-1.5 w-full rounded-[10px] border border-line bg-paper px-3.5 py-3 text-sm outline-none ring-forest/30 focus:ring-2"
            />
          </label>
          {error ? <p className="mt-2 text-sm text-copper">{error}</p> : null}
          <button
            type="submit"
            className="mt-5 w-full rounded-full bg-forest py-3.5 text-sm font-medium text-paper transition hover:bg-forest-2 active:scale-[0.98]"
          >
            Sign in
          </button>
          <p className="mt-6 text-center text-sm text-muted">
            New business?{" "}
            <Link href="/signup" className="text-forest underline underline-offset-2">
              Set up your help center
            </Link>
          </p>
          <Link href="/demo" className="mt-3 block text-center text-sm text-muted hover:text-ink">
            Back to Nimbus
          </Link>
        </form>
        <p className="text-xs text-muted">Nimbus · Relaydesk demo</p>
      </section>
      <section data-surface="dark" className="relative hidden overflow-hidden bg-deep p-12 lg:flex lg:flex-col lg:justify-end">
        <p className="max-w-lg font-serif text-[2.75rem] leading-[1.08] tracking-[-0.02em] text-paper">
          &ldquo;Seat count on the invoice is a snapshot. If someone left on day 28
          they still appear.&rdquo;
        </p>
        <p className="mt-5 text-sm text-on-deep-muted">
          From How billing works: seats and the invoice
        </p>
        <div className="mt-12 origin-bottom-left scale-[0.92] overflow-hidden rounded-2xl shadow-[0_30px_60px_-20px_rgb(0_0_0/0.45)]">
          <DashboardPreview />
        </div>
      </section>
    </main>
  );
}
