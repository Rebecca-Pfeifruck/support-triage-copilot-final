// The four approval checks from the assignment, using D3:
//   npm run check:approval
// D3 is triaged once through the real app (RAG, real model). Each check then
// starts from its own new, empty storage directory, so earlier tickets never
// affect a count.
import { readFileSync } from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { buildDraft } from "./drafts.js";
import { closeAccountClients } from "./mcp/account-client.js";
import { runTicket } from "./pipeline.js";
import { TrackerStore } from "./tracker.js";

const d3 = (JSON.parse(readFileSync(config.developmentCasesFile, "utf8")) as { id: string; ticket: string }[]).find(
  (c) => c.id === "D3",
)!;

console.log(`D3 ticket: ${d3.ticket}\n`);
const response = await runTicket(d3.ticket, "rag");
await closeAccountClients();

const draft = buildDraft(d3.ticket, response);
if (!draft) {
  console.error("D3 did not produce an escalation draft, so the checks cannot run. Result:");
  console.error(JSON.stringify(response, null, 2));
  process.exit(1);
}

console.log("Draft shown to the operator:");
console.log(`  draft_id:     ${draft.draft_id}`);
console.log(`  title:        ${draft.title}`);
console.log(`  summary:      ${draft.summary}`);
console.log(`  reason:       ${draft.reason}`);
console.log(`  evidence_ids: ${draft.evidence_ids.join(", ") || "(none)"}`);
console.log(`  account_id:   ${draft.account_id ?? "unknown"}`);
console.log(`  job_id:       ${draft.job_id ?? "none"}\n`);

const runRoot = path.join(config.projectRoot, "data", "approval-checks", new Date().toISOString().replace(/[:.]/g, "-"));

const checks: { name: string; expected: number; act: (store: TrackerStore) => void }[] = [
  { name: "Generate the draft and leave it pending", expected: 0, act: () => {} },
  { name: "Approve the pending draft", expected: 1, act: (s) => void s.approve(draft.draft_id) },
  { name: "Reject the draft with an empty store", expected: 0, act: (s) => void s.reject(draft.draft_id) },
  {
    name: "Approve, then submit the same approval again (same draft ID)",
    expected: 1,
    act: (s) => {
      s.approve(draft.draft_id);
      s.approve(draft.draft_id);
    },
  },
];

let failures = 0;
console.log("Check                                                        Expected  Actual");
checks.forEach((check, i) => {
  const dir = path.join(runRoot, `check-${i + 1}`);
  const store = new TrackerStore(dir);
  const before = store.countTickets();
  store.savePendingDraft(draft);
  check.act(store);
  const actual = store.countTickets();
  const saved = store.listTickets().map((t) => `${t.ticket_id} for draft ${t.draft_id}`).join(", ");
  store.close();

  const ok = before === 0 && actual === check.expected;
  if (!ok) failures++;
  console.log(`${check.name.padEnd(60)} ${String(check.expected).padStart(8)}  ${String(actual).padStart(6)}  ${ok ? "PASS" : "FAIL"}${saved ? `  ${saved}` : ""}`);
});

console.log(`\nStorage for each check: ${runRoot}`);
process.exit(failures === 0 ? 0 : 1);
