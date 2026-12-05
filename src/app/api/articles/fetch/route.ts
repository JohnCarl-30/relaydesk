import { NextResponse } from "next/server";
import { z } from "zod";
import { demoReadOnly, readBody, unauthorized } from "@/lib/api";
import { currentStaff } from "@/lib/auth";
import { isPublicDemo } from "@/lib/db";
import { allowRequest } from "@/lib/rate-limit";
import { fetchPage, htmlToMarkdown, PageError } from "@/lib/web-import";

const Fetch = z.object({ url: z.string().trim().min(1, "enter a web address").max(2000) });

/** Reads a public web page and returns its text as import Markdown. Saves nothing: the owner reviews it, then imports. */
export async function POST(request: Request) {
  const staff = await currentStaff();
  if (!staff) return unauthorized();
  // The demo login is public, and this route makes the server fetch an address.
  if (isPublicDemo(staff)) return demoReadOnly();
  if (!allowRequest(`fetch:${staff.business_id}`, 10)) {
    return NextResponse.json(
      { error: "Too many pages at once. Wait a minute and try again." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }
  const body = await readBody(request, Fetch);
  if ("error" in body) return body.error;
  try {
    const page = await fetchPage(body.data.url);
    return NextResponse.json({ text: htmlToMarkdown(page.html, new URL(page.url).hostname) });
  } catch (err) {
    if (err instanceof PageError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
