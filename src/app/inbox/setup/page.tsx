import Link from "next/link";
import { redirect } from "next/navigation";
import { CopyField, Section } from "@/components/admin";
import { currentStaff } from "@/lib/auth";
import { helpCenterPath } from "@/lib/business";
import { getBusiness, listArticles, listMcpTokens, listStaff } from "@/lib/db";
import { embedSnippet, publicOrigin } from "@/lib/origin";
import { voiceStatus } from "@/lib/server-voice";
import { getLookups, MAX_LOOKUPS } from "@/lib/lookups";
import { GoLive } from "./go-live";
import { LookupSettings } from "./lookups";
import { McpTokens } from "./mcp-tokens";
import { PreviewChat } from "./preview-chat";
import { VoiceSetting } from "./voice-setting";

export default async function SetupPage() {
  const staff = await currentStaff();
  if (!staff) redirect("/login");
  const business = await getBusiness(staff.business_id);
  if (!business) redirect("/login");
  const articles = (await listArticles(business.id)).length;
  const team = (await listStaff(business.id)).length;
  const origin = await publicOrigin();
  const live = Boolean(business.live);

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="font-serif text-4xl leading-[1.05] tracking-[-0.02em]">Set up {business.name}</h1>
      <p className="mt-3 text-sm leading-[1.6] text-muted">
        Add articles, try the chat, then go live and paste the widget into your site.
      </p>

      <ol className="mt-8 grid gap-3 sm:grid-cols-3">
        {[
          { done: articles > 0, text: articles > 0 ? `${articles} help ${articles === 1 ? "article" : "articles"}` : "Add help articles", href: "/inbox/articles" },
          { done: live, text: live ? "Live" : "Go live", href: "#go-live" },
          { done: team > 1, text: team > 1 ? `${team} people on the team` : "Invite your team", href: "/inbox/team" },
        ].map((step, i) => (
          <li key={step.text}>
            <Link href={step.href} className="flex items-center gap-3 rounded-2xl bg-card px-4 py-3.5 text-sm shadow-[inset_0_0_0_1px_var(--line)] transition hover:shadow-[inset_0_0_0_1px_var(--forest)]">
              <span
                className={
                  step.done
                    ? "flex h-6 w-6 items-center justify-center rounded-full bg-forest text-xs text-paper"
                    : "flex h-6 w-6 items-center justify-center rounded-full bg-panel text-xs font-medium text-muted"
                }
                aria-hidden
              >
                {step.done ? "✓" : i + 1}
              </span>
              {step.text}
            </Link>
          </li>
        ))}
      </ol>

      <div className="mt-10">
        <Section
          title="Try the chat"
          description="Ask what your customers ask. It answers from your articles exactly like the widget will, but nothing is saved and no ticket is opened."
        >
          <PreviewChat businessName={business.name} disabled={articles === 0} />
        </Section>

        <Section
          title="Go live"
          description={
            live ? (
              <>
                Your help center is public at{" "}
                <Link href={helpCenterPath(business.id)} className="text-forest underline underline-offset-2">
                  {origin}
                  {helpCenterPath(business.id)}
                </Link>{" "}
                and the widget answers on any site with the snippet below.
              </>
            ) : (
              "Until you go live, your help center and widget show nothing to the public. Only your team can see this page."
            )
          }
        >
          <div id="go-live">
            <GoLive live={live} canGoLive={articles > 0} />
          </div>
        </Section>

        <Section
          title="Put the widget on your site"
          description="Paste this before </body> on every page that should have the chat. It works on any site builder that lets you add custom code."
        >
          <CopyField label="Embed snippet" value={embedSnippet(origin, business.id)} />
          <p className="mt-2 text-xs text-muted">
            Or link customers straight to your help center:{" "}
            <span className="font-mono">
              {origin}
              {helpCenterPath(business.id)}
            </span>
          </p>
        </Section>

        <Section
          title="Voice"
          description="Visitors can tap the mic and ask out loud. The browser's own voice is free. ElevenLabs sounds more natural and works in every browser, Firefox included, but it is paid by the minute, so there is a monthly cap. When the minutes run out, the widget switches back to the browser's voice."
        >
          <VoiceSetting status={await voiceStatus(business.id)} />
        </Section>

        <Section
          title="Let the chat look things up"
          description="Connect an address in your own system, such as order status, and the chat can answer from it. It only reads: it sends what the customer gave, and replies with your wording. Anyone who has a reference can ask about it, so only connect things that are safe to show to whoever holds one."
        >
          <LookupSettings
            lookups={await getLookups(business.id)}
            hasModel={Boolean(process.env.OPENAI_API_KEY)}
            max={MAX_LOOKUPS}
          />
        </Section>

        <Section
          title="Work the inbox from an AI assistant"
          description="Connect Claude, Cursor, or any MCP client. It can read tickets, search your articles, assign tickets, and save reply drafts. It can't message customers: drafts wait in this inbox for someone to send them."
        >
          <McpTokens tokens={await listMcpTokens(business.id)} />
        </Section>
      </div>
    </main>
  );
}
