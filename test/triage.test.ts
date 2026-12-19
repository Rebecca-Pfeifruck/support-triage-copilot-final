import assert from "node:assert/strict";
import { test } from "node:test";
import { validateTriage } from "../src/schema.js";
import { triage } from "../src/triage.js";

const valid = {
  status: "recommend",
  summary: "CSV import fails.",
  evidence_ids: [],
  next_action: "Ask the customer to retry.",
  question: null,
  draft: null,
};

const reply = (value: unknown) => JSON.stringify(value);

test("accepts a well-formed result", () => {
  const checked = validateTriage(reply(valid), []);
  assert.equal(checked.ok, true);
});

test("rejects text that is not JSON", () => {
  const checked = validateTriage("Sure! Here is my answer.", []);
  assert.deepEqual(checked, { ok: false, errors: ["Output is not valid JSON."] });
});

test("rejects an unknown status", () => {
  const checked = validateTriage(reply({ ...valid, status: "approved" }), []);
  assert.equal(checked.ok, false);
});

test("rejects needs_info without a question", () => {
  const checked = validateTriage(reply({ ...valid, status: "needs_info", next_action: null }), []);
  assert.equal(checked.ok, false);
});

test("rejects escalate without a draft", () => {
  const checked = validateTriage(reply({ ...valid, status: "escalate" }), []);
  assert.equal(checked.ok, false);
});

test("removes citations that were not supplied", () => {
  const checked = validateTriage(reply({ ...valid, evidence_ids: ["IMP-01#missing-email-header", "FAKE-99#x"] }), [
    "IMP-01#missing-email-header",
  ]);
  assert.equal(checked.ok, true);
  if (checked.ok) {
    assert.deepEqual(checked.result.evidence_ids, ["IMP-01#missing-email-header"]);
    assert.equal(checked.warnings.length, 1);
  }
});

test("baseline keeps no citations because no sections were supplied", async () => {
  const response = await triage("My CSV upload fails with IMPORT_101.", {
    generate: async () => reply({ ...valid, evidence_ids: ["IMP-01#missing-email-header"] }),
  });
  assert.equal(response.ok, true);
  if (response.ok) assert.deepEqual(response.result.evidence_ids, []);
});

test("retries once and recovers when the second reply is valid", async () => {
  const replies = ["not json", reply(valid)];
  const prompts: string[] = [];
  const response = await triage("ticket", {
    generate: async (_system, user) => {
      prompts.push(user);
      return replies.shift() ?? "";
    },
  });
  assert.equal(response.ok, true);
  assert.equal(response.attempts, 2);
  assert.match(prompts[1] ?? "", /previous reply was rejected/);
});

test("returns a useful error after two invalid replies", async () => {
  const response = await triage("ticket", { generate: async () => "still not json" });
  assert.equal(response.ok, false);
  if (!response.ok) {
    assert.equal(response.error.kind, "invalid_output");
    assert.equal(response.attempts, 2);
    assert.deepEqual(response.error.details, ["Output is not valid JSON."]);
  }
});

test("returns a useful error when the model call throws", async () => {
  const response = await triage("ticket", {
    generate: async () => {
      throw new Error("network down");
    },
  });
  assert.equal(response.ok, false);
  if (!response.ok) {
    assert.equal(response.error.kind, "model_error");
    assert.deepEqual(response.error.details, ["network down"]);
  }
});

test("rejects a recommendation that cites none of the supplied sections", () => {
  for (const evidence_ids of [[], ["FAKE-99#x"]]) {
    const checked = validateTriage(reply({ ...valid, evidence_ids }), ["IMP-01#missing-email-header"]);
    assert.equal(checked.ok, false);
    if (!checked.ok) assert.match(checked.errors.join(" "), /none of the supplied sections/);
  }
});
