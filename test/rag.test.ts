import assert from "node:assert/strict";
import { test } from "node:test";
import { config } from "../src/config.js";
import { loadKnowledgeBase, parseDocument } from "../src/kb.js";
import { runTicket } from "../src/pipeline.js";
import type { RetrievedSection } from "../src/retrieve.js";

test("splits the knowledge base into 24 sections with IDs and status", () => {
  const sections = loadKnowledgeBase(config.knowledgeBaseDir);
  assert.equal(sections.length, 24);
  assert.equal(new Set(sections.map((s) => s.id)).size, 24, "section IDs are unique");

  const entitlement = sections.find((s) => s.id === "EXP-01#format-entitlement");
  assert.ok(entitlement);
  assert.equal(entitlement.status, "current");
  assert.match(entitlement.text, /Scheduled exports and on-demand PDF exports require Pro or Enterprise/);
});

test("marks the superseded billing policy as archived", () => {
  const sections = loadKnowledgeBase(config.knowledgeBaseDir);
  const archived = sections.filter((s) => s.status === "archived").map((s) => s.docId);
  assert.deepEqual([...new Set(archived)], ["BILL-00"]);
});

test("rejects a document without a status line", () => {
  assert.throws(() => parseDocument("# Title\n\nDocument ID: X-01\n\n## X-01#a A\n\nBody", "x.md"), /Status/);
});

const fakeSection: RetrievedSection = {
  id: "IMP-01#missing-email-header",
  docId: "IMP-01",
  title: "CSV import errors - Missing email header",
  status: "current",
  text: "IMPORT_101 means the CSV has no required email header.",
  similarity: 0.8,
};

const answer = (evidence: string[]) =>
  JSON.stringify({
    status: "recommend",
    summary: "Import fails with IMPORT_101.",
    evidence_ids: evidence,
    next_action: "Add an email header and retry.",
    question: null,
    draft: null,
  });

test("RAG passes retrieved sections to the model and keeps valid citations", async () => {
  let prompt = "";
  const response = await runTicket("My CSV upload fails with IMPORT_101.", "rag", {
    retrieve: async () => [fakeSection],
    generate: async (_system, user) => {
      prompt = user;
      return answer(["IMP-01#missing-email-header"]);
    },
  });
  assert.match(prompt, /\[IMP-01#missing-email-header\]/);
  assert.equal(response.ok, true);
  if (response.ok) assert.deepEqual(response.result.evidence_ids, ["IMP-01#missing-email-header"]);
  assert.deepEqual(response.retrieved?.map((r) => r.id), ["IMP-01#missing-email-header"]);
});

test("RAG drops a citation that was not retrieved", async () => {
  const response = await runTicket("ticket", "rag", {
    retrieve: async () => [fakeSection],
    generate: async () => answer(["IMP-01#missing-email-header", "BILL-00#previous-window"]),
  });
  assert.equal(response.ok, true);
  if (response.ok) {
    assert.deepEqual(response.result.evidence_ids, ["IMP-01#missing-email-header"]);
    assert.match(response.warnings.join(" "), /BILL-00#previous-window/);
  }
});

test("RAG returns a clear error when search fails", async () => {
  const response = await runTicket("ticket", "rag", {
    retrieve: async () => {
      throw new Error("Supabase unreachable");
    },
    generate: async () => answer([]),
  });
  assert.equal(response.ok, false);
  if (!response.ok) assert.equal(response.error.kind, "retrieval_error");
});
