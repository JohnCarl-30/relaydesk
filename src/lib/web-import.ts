import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

/*
 * Reading a public web page the owner points at and turning it into the Markdown
 * the import box takes, so they review the text before any of it becomes an article.
 */

const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;

/** A problem the owner can act on; the message is shown to them. */
export class PageError extends Error {}

// What the server must never fetch for a user: itself, the local network, cloud metadata.
const blocked = new net.BlockList();
for (const [prefix, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const) {
  blocked.addSubnet(prefix, bits, "ipv4");
}
for (const [prefix, bits] of [
  ["::", 127],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(prefix, bits, "ipv6");
}

export function isPublicAddress(address: string): boolean {
  const family = net.isIP(address);
  return family !== 0 && !blocked.check(address, family === 6 ? "ipv6" : "ipv4");
}

// Checked on the connection's own DNS answer, so a name can't pass the check and then resolve somewhere private.
const publicLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (!err && !addresses.every((a) => isPublicAddress(a.address))) err = new Error("private address");
    if (err) callback(err, "", 0);
    else if (options.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  });
};

export function publicUrl(address: string): URL {
  const typed = address.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  if (!URL.canParse(withScheme)) throw new PageError("That isn't a web address.");
  const url = new URL(withScheme);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new PageError("Use an http or https address.");
  if (url.username || url.password) throw new PageError("Use an address without a login in it.");
  // An address typed as an IP never reaches the DNS lookup, so it is checked here.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !isPublicAddress(host)) throw new PageError("That address isn't on the public web.");
  return url;
}

type Reply = { status: number; location?: string; type: string; body: string };

function get(url: URL, accept: string): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).get(
      url,
      {
        lookup: publicLookup,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        // shortcut: asks for an uncompressed reply and doesn't decompress, so a server that compresses anyway reads as "no text"; add zlib if that turns up.
        headers: { accept, "accept-encoding": "identity", "user-agent": "Mozilla/5.0 (compatible; help-article-import)" },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) request.destroy(new PageError("That page is too big to import."));
          else chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () => {
          const type = res.headers["content-type"] ?? "";
          const charset = type.match(/charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
          let decoder: TextDecoder;
          try {
            decoder = new TextDecoder(charset);
          } catch {
            decoder = new TextDecoder();
          }
          resolve({
            status: res.statusCode ?? 0,
            location: res.headers.location,
            type,
            body: decoder.decode(Buffer.concat(chunks)),
          });
        });
      },
    );
    request.on("error", reject);
  });
}

export type PublicReply = { url: string; status: number; type: string; body: string };

/**
 * One GET to a public address, following up to 3 redirects. Private and local addresses are
 * refused, on every redirect too. The reply's status is the caller's to judge.
 */
export async function fetchPublic(address: string, accept: string): Promise<PublicReply> {
  let url = publicUrl(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let reply: Reply;
    try {
      reply = await get(url, accept);
    } catch (err) {
      throw err instanceof PageError ? err : new PageError("Couldn't reach that page. Check the address.");
    }
    if (reply.status >= 300 && reply.status < 400 && reply.location) {
      url = publicUrl(new URL(reply.location, url).href);
      continue;
    }
    return { url: url.href, status: reply.status, type: reply.type, body: reply.body };
  }
  throw new PageError("That address redirects too many times.");
}

/** Fetches one public web page. */
export async function fetchPage(address: string): Promise<{ url: string; html: string }> {
  const reply = await fetchPublic(address, "text/html");
  if (reply.status !== 200) throw new PageError(`That page answered with an error (${reply.status}).`);
  if (!/html/i.test(reply.type)) throw new PageError("That address isn't a web page.");
  return { url: reply.url, html: reply.body };
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  ndash: "–",
  mdash: "—",
  hellip: "…",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? match;
    const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
  });
}

const HEADING = "\u0001";

/**
 * A page's text as import Markdown: each heading with text under it becomes "## " (an article),
 * a heading with nothing under it becomes "# " (a category), and text before the first heading
 * goes under the page's title.
 * shortcut: reads the HTML with patterns, not a parser, so it only sees text the server sends; a page drawn by JavaScript comes back empty.
 */
export function htmlToMarkdown(html: string, fallbackTitle: string): string {
  // Inline tags leave no gap, so "deliver</em>?" doesn't become "deliver ?".
  const untag = (inner: string) =>
    inner.replace(/<\/?(a|abbr|b|code|em|i|mark|small|span|strong|sub|sup|u)\b[^>]*>/gi, "").replace(/<[^>]+>/g, " ");
  const plain = (inner: string) => untag(inner).replace(/\s+/g, " ").trim();
  const pageTitle = decodeEntities(plain(html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] ?? "")) || fallbackTitle;
  let page = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|nav|footer|form|template|iframe|button|select|head|title)\b[\s\S]*?<\/\1\s*>/gi, " ");
  page = page.match(/<(main|article)\b[\s\S]*<\/\1\s*>/i)?.[0] ?? page;
  const text = decodeEntities(untag(
    page
      .replace(/\s+/g, " ")
      .replace(/<(h[1-6]|summary|dt)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi, (_, _tag, inner: string) => `\n${HEADING}${plain(inner)}\n`)
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|ul|ol|tr|table|section|dd|dl|details|blockquote|pre)\s*>/gi, "\n\n"),
  ));

  const sections = [{ title: pageTitle, lines: [] as string[] }];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/[ \t ]+/g, " ").trim();
    if (line.startsWith(HEADING)) {
      const title = line.slice(1).trim().slice(0, 200);
      if (title) sections.push({ title, lines: [] });
    } else if (line !== "-") {
      // A leading "#" would read as a heading when the text is imported.
      sections.at(-1)!.lines.push(line.replace(/^#+\s*/, ""));
    }
  }

  const out: string[] = [];
  let articles = 0;
  for (const section of sections) {
    const body = section.lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    if (body) {
      out.push(`## ${section.title}\n${body}`);
      articles += 1;
    } else if (section !== sections[0]) {
      out.push(`# ${section.title}`);
    }
  }
  if (articles === 0) {
    throw new PageError("No text found on that page. If the page is built with JavaScript, paste its text instead.");
  }
  return out.join("\n\n");
}
