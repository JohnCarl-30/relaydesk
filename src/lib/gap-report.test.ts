import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gapGroups } from "./gap-report";

describe("gapGroups", () => {
  it("groups the week's unanswered questions by the topic they share", () => {
    const groups = gapGroups(
      [
        "How do I connect Nimbus to Salesforce?",
        "Does Nimbus have a Salesforce integration?",
        "Is there a way to sync deals with Salesforce?",
        "Can I export a report as CSV?",
        "Is there a CSV export for funnels?",
        "Do you have a dark mode?",
        "I need a human please",
        "talk to a person",
      ],
      ["nimbus"],
    );
    assert.deepEqual(
      groups.map((g) => [g.term, g.questions.length]),
      [
        ["salesforce", 3],
        ["csv", 2],
      ],
    );
  });

  it("finds no gaps when nothing came up twice", () => {
    assert.deepEqual(gapGroups(["Do you have a dark mode?", "Is there an iPad app?"]), []);
    assert.deepEqual(gapGroups([]), []);
  });
});
