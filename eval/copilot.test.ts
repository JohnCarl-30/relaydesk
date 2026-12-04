import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scoreCopilot } from "./copilot";

describe("co-pilot triage", () => {
  // The gate: every case in copilot-tickets.jsonl was right when this was added, so one miss fails.
  it("gets the reason, topic and question right on every ticket", async () => {
    const score = await scoreCopilot();
    assert.ok(score.n > 0);
    assert.deepEqual(score.failures, []);
  });
});
