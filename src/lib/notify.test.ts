import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PENDING_TICKET_EMAIL } from "./escalate";
import {
  gapReportRequest,
  newTicketRequest,
  notifyCustomerReply,
  notifyNewTicket,
  reminderRequest,
  replyRequest,
  resendConfig,
} from "./notify";

describe("resendConfig", () => {
  it("is off without a key", () => {
    assert.equal(resendConfig({}), null);
    assert.equal(resendConfig({ RESEND_API_KEY: "  " }), null);
  });

  it("uses the sender and base URL it's given", () => {
    assert.deepEqual(
      resendConfig({
        RESEND_API_KEY: "re_1",
        RELAYDESK_EMAIL_FROM: "Luma <help@luma.ph>",
        RESEND_BASE_URL: "http://localhost:9/",
      }),
      { apiKey: "re_1", from: "Luma <help@luma.ph>", baseUrl: "http://localhost:9" },
    );
  });
});

describe("newTicketRequest", () => {
  const config = { apiKey: "re_1", from: "Luma <help@luma.ph>", baseUrl: "https://api.resend.com" };
  const input = {
    businessName: "Luma Dental",
    ticket: { id: "tkt_ab12cd34", email: "ana@example.ph", preview: "May discount ba kung 5 kami?" },
    staffEmails: ["owner@luma.ph", "front@luma.ph"],
    origin: "https://help.luma.ph",
  };

  it("mails every staff member a link to the ticket", () => {
    const { url, init } = newTicketRequest(config, input);
    assert.equal(url, "https://api.resend.com/emails");
    assert.equal((init.headers as Record<string, string>).Authorization, "Bearer re_1");
    const body = JSON.parse(init.body as string);
    assert.deepEqual(body.to, ["owner@luma.ph", "front@luma.ph"]);
    assert.equal(body.subject, "New ticket for Luma Dental: May discount ba kung 5 kami?");
    assert.match(body.text, /https:\/\/help\.luma\.ph\/inbox\/tkt_ab12cd34/);
    assert.match(body.text, /Customer: ana@example\.ph/);
  });

  it("says so when the customer hasn't left an email", () => {
    const { init } = newTicketRequest(config, { ...input, ticket: { ...input.ticket, email: PENDING_TICKET_EMAIL } });
    const body = JSON.parse(init.body as string);
    assert.match(body.text, /hasn't left an email yet/);
    assert.doesNotMatch(body.text, new RegExp(PENDING_TICKET_EMAIL));
  });
});

describe("reminderRequest", () => {
  const config = { apiKey: "re_1", from: "Luma <help@luma.ph>", baseUrl: "https://api.resend.com" };

  it("tells staff how long the customer has waited, with a link to the ticket", () => {
    const { url, init } = reminderRequest(config, {
      businessName: "Luma Dental",
      ticket: { id: "tkt_ab12cd34", preview: "May discount ba kung 5 kami?" },
      staffEmails: ["front@luma.ph"],
      origin: "https://help.luma.ph",
      waited: "2 hours",
    });
    assert.equal(url, "https://api.resend.com/emails");
    const body = JSON.parse(init.body as string);
    assert.deepEqual(body.to, ["front@luma.ph"]);
    assert.equal(body.subject, "Still waiting for a reply (Luma Dental): May discount ba kung 5 kami?");
    assert.match(body.text, /waited 2 hours for a reply/);
    assert.match(body.text, /https:\/\/help\.luma\.ph\/inbox\/tkt_ab12cd34/);
  });
});

describe("gapReportRequest", () => {
  const config = { apiKey: "re_1", from: "Luma <help@luma.ph>", baseUrl: "https://api.resend.com" };
  const groups = [
    { term: "hmo", questions: ["Do you take Maxicare HMO?", "Is Intellicare HMO accepted?", "HMO po ba?", "Any HMO?"] },
    { term: "braces", questions: ["How much are braces?", "Braces installment?"] },
  ];

  it("lists each topic with up to 3 questions and links to Articles", () => {
    const { url, init } = gapReportRequest(config, {
      businessName: "Luma Dental",
      groups,
      staffEmails: ["front@luma.ph", "dr@luma.ph"],
      origin: "https://help.luma.ph",
    });
    assert.equal(url, "https://api.resend.com/emails");
    const body = JSON.parse(init.body as string);
    assert.deepEqual(body.to, ["front@luma.ph", "dr@luma.ph"]);
    assert.equal(body.subject, "2 topics your help center doesn't cover (Luma Dental)");
    assert.match(body.text, /"hmo": 4 questions/);
    assert.match(body.text, /HMO po ba\?/);
    assert.doesNotMatch(body.text, /Any HMO\?/);
    assert.match(body.text, /https:\/\/help\.luma\.ph\/inbox\/articles/);
  });

  it("leaves the link out without a public URL", () => {
    const { init } = gapReportRequest(config, { businessName: "Luma Dental", groups: groups.slice(1), staffEmails: ["a@b.c"] });
    const body = JSON.parse(init.body as string);
    assert.equal(body.subject, "1 topic your help center doesn't cover (Luma Dental)");
    assert.doesNotMatch(body.text, /inbox\/articles/);
  });
});

describe("notifyNewTicket", () => {
  it("never mails the demo's made-up staff", async () => {
    const config = { apiKey: "re_1", from: "x@y.z", baseUrl: "http://127.0.0.1:9" };
    const ticket = { id: "tkt_1", email: "a@b.c", preview: "hi" } as Parameters<typeof notifyNewTicket>[0]["ticket"];
    assert.equal(await notifyNewTicket({ businessId: "nimbus", businessName: "Nimbus", ticket, origin: "" }, config), false);
  });
});

describe("replyRequest", () => {
  it("mails the staff reply to the customer, with their question below it", () => {
    const config = { apiKey: "re_1", from: "Luma <help@luma.ph>", baseUrl: "https://api.resend.com" };
    const { url, init } = replyRequest(config, {
      businessName: "Luma Dental",
      ticket: { email: "ana@example.ph", preview: "May discount ba kung 5 kami?" },
      body: "Yes, 10% off for groups of 5.",
    });
    assert.equal(url, "https://api.resend.com/emails");
    const body = JSON.parse(init.body as string);
    assert.deepEqual(body.to, ["ana@example.ph"]);
    assert.equal(body.subject, "Luma Dental replied: May discount ba kung 5 kami?");
    assert.match(body.text, /^Yes, 10% off for groups of 5\./);
    assert.match(body.text, /You asked Luma Dental: "May discount ba kung 5 kami\?"/);
  });
});

describe("notifyCustomerReply", () => {
  const config = { apiKey: "re_1", from: "x@y.z", baseUrl: "http://127.0.0.1:9" };
  const ticket = (email: string) => ({ id: "tkt_1", email, preview: "hi" }) as Parameters<typeof notifyCustomerReply>[0]["ticket"];

  it("skips customers who left no email", async () => {
    const input = { businessId: "luma", businessName: "Luma", ticket: ticket(PENDING_TICKET_EMAIL), body: "ok" };
    assert.equal(await notifyCustomerReply(input, config), false);
  });

  it("never mails the demo's made-up customers", async () => {
    const input = { businessId: "nimbus", businessName: "Nimbus", ticket: ticket("a@b.c"), body: "ok" };
    assert.equal(await notifyCustomerReply(input, config), false);
  });
});
