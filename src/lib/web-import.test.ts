import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseMarkdownArticles } from "./article-import";
import { fetchPage, htmlToMarkdown, isPublicAddress, PageError } from "./web-import";

describe("isPublicAddress", () => {
  it("refuses local, private and metadata addresses", () => {
    for (const address of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.9",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "::1",
      "::",
      "fe80::1",
      "fd00::1",
      "::ffff:127.0.0.1",
      "::ffff:10.0.0.1",
      "not-an-ip",
    ]) {
      assert.equal(isPublicAddress(address), false, address);
    }
  });

  it("allows public addresses", () => {
    for (const address of ["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111"]) {
      assert.equal(isPublicAddress(address), true, address);
    }
  });
});

describe("fetchPage", () => {
  it("refuses addresses that aren't on the public web, before any request", async () => {
    for (const address of [
      "http://127.0.0.1:3000/api/health",
      "http://localhost:3000/",
      "http://[::1]/",
      "http://169.254.169.254/latest/meta-data/",
      "http://2130706433/",
      "http://0x7f.1/",
      "file:///etc/passwd",
      "ftp://example.com/",
      "https://user:pass@example.com/",
      "http://",
    ]) {
      await assert.rejects(fetchPage(address), PageError, address);
    }
  });
});

describe("htmlToMarkdown", () => {
  const page = `<!doctype html><html><head><title>FAQ &amp; Help | Kape Shop</title>
    <style>h2 { color: red }</style></head>
    <body><nav><a href="/">Home</a><h2>Menu</h2></nav>
    <main>
      <h1>Frequently asked questions</h1>
      <h2>Orders</h2>
      <h3>Where do you <em>deliver</em>?</h3>
      <p>We deliver within Metro&nbsp;Manila in 1 to 2 days.</p><p>Tracking comes by SMS.</p>
      <details><summary>Can I change my order?</summary><div>Message us within an hour.<ul><li>By chat</li><li>By phone</li></ul></div></details>
      <h2>Store</h2>
      <h3>Store hours</h3>
      <p>7 am to 9 pm.<br># not a heading</p>
      <script>alert("## Injected")</script>
    </main>
    <footer><h3>Careers</h3><p>We're hiring.</p></footer></body></html>`;

  it("turns headings into articles the import box accepts", () => {
    const articles = parseMarkdownArticles(htmlToMarkdown(page, "kape.example"));
    assert.deepEqual(
      articles.map((a) => [a.category, a.title, a.body]),
      [
        ["Orders", "Where do you deliver?", "We deliver within Metro Manila in 1 to 2 days.\n\nTracking comes by SMS."],
        ["Orders", "Can I change my order?", "Message us within an hour.\n- By chat\n- By phone"],
        ["Store", "Store hours", "7 am to 9 pm.\nnot a heading"],
      ],
    );
  });

  it("puts a page without headings under its title", () => {
    const markdown = htmlToMarkdown("<title>Shipping</title><body><p>We ship on Mondays.</p></body>", "x.example");
    assert.equal(markdown, "## Shipping\nWe ship on Mondays.");
    assert.equal(htmlToMarkdown("<p>Hi &#38; &#x77;elcome</p>", "x.example"), "## x.example\nHi & welcome");
  });

  it("says so when the page has no text", () => {
    assert.throws(() => htmlToMarkdown('<body><div id="root"></div><script>render()</script></body>', "x.example"), PageError);
  });
});
