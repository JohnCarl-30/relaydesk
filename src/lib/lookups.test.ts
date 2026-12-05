import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ToolModel } from "./agent";
import { answerFromLookup, fillTemplate, Lookup, Lookups } from "./lookups";
import type { PublicReply } from "./web-import";

const ORDER: Lookup = {
  name: "Order status",
  when: "The customer asks where their order is.",
  asks: "order number",
  url: "https://api.kape.example/orders/{value}?key=abc",
  reply: "Order {value} is {status}. It should arrive {delivery.eta}.",
};

/** A model that always makes the given tool call, and counts how often it was asked. */
function modelCalling(name: string, args: unknown) {
  const model: ToolModel & { calls: number } = Object.assign(
    async () => {
      model.calls += 1;
      return { message: { content: null, tool_calls: [{ id: "c1", type: "function" as const, function: { name, arguments: JSON.stringify(args) } }] } };
    },
    { calls: 0 },
  );
  return model;
}

function fetchReturning(status: number, body: unknown) {
  const fetch = Object.assign(
    async (address: string): Promise<PublicReply> => {
      fetch.addresses.push(address);
      return { url: address, status, type: "application/json", body: typeof body === "string" ? body : JSON.stringify(body) };
    },
    { addresses: [] as string[] },
  );
  return fetch;
}

const ask = (question: string, model: ToolModel, fetch = fetchReturning(200, {}), history: { role: "visitor" | "assistant"; body: string }[] = []) =>
  answerFromLookup({ lookups: [ORDER], businessName: "Kape Shop", question, history, model, fetch });

describe("fillTemplate", () => {
  it("fills fields, nested ones too, and the customer's value", () => {
    assert.equal(
      fillTemplate(ORDER.reply, { status: "shipped", delivery: { eta: "Friday" } }, "A-12"),
      "Order A-12 is shipped. It should arrive Friday.",
    );
    assert.equal(fillTemplate("{n} items, paid: {paid}", { n: 3, paid: true }, "x"), "3 items, paid: true");
  });

  it("is undefined when a field is missing or isn't plain text", () => {
    assert.equal(fillTemplate("{status}", {}, "x"), undefined);
    assert.equal(fillTemplate("{delivery}", { delivery: { eta: "Friday" } }, "x"), undefined);
    assert.equal(fillTemplate("{a.b}", { a: null }, "x"), undefined);
    assert.equal(fillTemplate("{constructor}", {}, "x"), undefined);
  });

  it("strips control characters and caps a field's length", () => {
    assert.equal(fillTemplate("{s}", { s: "a\n\tb" }, "x"), "a b");
    assert.equal(fillTemplate("{s}", { s: "z".repeat(5000) }, "x")?.length, 200);
  });
});

describe("Lookups", () => {
  it("refuses an address without {value}, a local one, and a repeated name", () => {
    assert.equal(Lookup.safeParse({ ...ORDER, url: "https://api.kape.example/orders" }).success, false);
    assert.equal(Lookup.safeParse({ ...ORDER, url: "http://127.0.0.1/orders/{value}" }).success, false);
    assert.equal(Lookup.safeParse({ ...ORDER, url: "file:///etc/{value}" }).success, false);
    assert.equal(Lookup.safeParse({ ...ORDER, url: "https://{value}.kape.example/orders" }).success, false);
    assert.equal(Lookups.safeParse([ORDER, { ...ORDER, name: "order status" }]).success, false);
    assert.equal(Lookups.safeParse([ORDER]).success, true);
  });
});

describe("answerFromLookup", () => {
  it("replies from the template when the customer gave the reference", async () => {
    const fetch = fetchReturning(200, { status: "shipped", delivery: { eta: "Friday" } });
    const result = await ask("Where is my order A/12?", modelCalling("look_up", { name: "Order status", value: "A/12" }), fetch);
    assert.equal(result?.answer, "Order A/12 is shipped. It should arrive Friday.");
    assert.equal(result?.escalated, false);
    // The reference is escaped, so it can't change the path or add a query.
    assert.deepEqual(fetch.addresses, ["https://api.kape.example/orders/A%2F12?key=abc"]);
  });

  it("asks for the reference when the model's value isn't something the customer typed", async () => {
    const fetch = fetchReturning(200, { status: "shipped", delivery: { eta: "Friday" } });
    for (const value of ["", "99999"]) {
      const result = await ask("Where is my order?", modelCalling("look_up", { name: "Order status", value }), fetch);
      assert.equal(result?.answer, "I can check that. What is your order number?");
    }
    assert.deepEqual(fetch.addresses, []);
  });

  it("uses a reference from earlier in the conversation", async () => {
    const fetch = fetchReturning(200, { status: "packed", delivery: { eta: "Monday" } });
    const history = [
      { role: "visitor" as const, body: "It's ORD-7" },
      { role: "assistant" as const, body: "One moment." },
    ];
    const result = await ask("so where is it?", modelCalling("look_up", { name: "Order status", value: "ord-7" }), fetch, history);
    assert.equal(result?.answer, "Order ord-7 is packed. It should arrive Monday.");
  });

  it("says so when the business's system doesn't know the reference", async () => {
    const result = await ask("Where is order A-12?", modelCalling("look_up", { name: "Order status", value: "A-12" }), fetchReturning(404, {}));
    assert.match(result?.answer ?? "", /couldn't find order number "A-12"/);
  });

  it("leaves the message to the usual answer when it isn't a lookup or the lookup fails", async () => {
    const lookUp = () => modelCalling("look_up", { name: "Order status", value: "A-12" });
    assert.equal(await ask("What are your hours?", modelCalling("no_lookup", {})), undefined);
    assert.equal(await ask("Where is order A-12?", lookUp(), fetchReturning(500, {})), undefined);
    assert.equal(await ask("Where is order A-12?", lookUp(), fetchReturning(200, "<html>")), undefined);
    assert.equal(await ask("Where is order A-12?", lookUp(), fetchReturning(200, { status: "shipped" })), undefined);
    assert.equal(await ask("Where is order A-12?", modelCalling("look_up", { name: "Refunds", value: "A-12" })), undefined);
    assert.equal(await ask("Where is order A-12?", modelCalling("look_up", "not an object")), undefined);
    assert.equal(
      await ask("Where is order A-12?", async () => {
        throw new Error("model down");
      }),
      undefined,
    );
  });

  it("doesn't call the model when there is nothing to look up or the customer asks for a person", async () => {
    const model = modelCalling("look_up", { name: "Order status", value: "A-12" });
    assert.equal(await answerFromLookup({ lookups: [], businessName: "Kape Shop", question: "Where is order A-12?", history: [], model }), undefined);
    assert.equal(await ask("I want to talk to a human about order A-12", model), undefined);
    assert.equal(model.calls, 0);
  });
});
