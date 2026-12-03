import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inngestEnabled } from "./client";

describe("inngestEnabled", () => {
  it("is off until there's an event key or the local dev server", () => {
    assert.equal(inngestEnabled({}), false);
    assert.equal(inngestEnabled({ INNGEST_EVENT_KEY: "  " }), false);
    assert.equal(inngestEnabled({ INNGEST_DEV: "0" }), false);
    assert.equal(inngestEnabled({ INNGEST_EVENT_KEY: "3f9a" }), true);
    assert.equal(inngestEnabled({ INNGEST_DEV: "1" }), true);
  });
});
