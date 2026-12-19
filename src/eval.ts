// Compare the baseline with RAG on the eight development tickets.
//   npm run eval -- before     -> results/before/results.csv and summary.md
//
// The app gets only the ticket text. The expected answers stay in this file's
// scoring step. Both versions go through runTicket, so the model, schema,
// prompt and account lookup are the same; only the documents differ.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { closeAccountClients } from "./mcp/account-client.js";
import { runTicket } from "./pipeline.js";

interface DevCase {
  id: string;
  ticket: string;
  expected: { status: string; evidence_ids: string[]; decision: string };
}

// Gemini's free tier allows 15 requests a minute and a run makes 16, so wait
// between tickets. The wait is not part of the measured latency.
const PAUSE_MS = 5_000;

const runName = process.argv[2];
if (!runName || !/^[\w-]+$/.test(runName)) {
  console.error("Usage: npm run eval -- <run name>   (letters, digits, - and _)");
  process.exit(1);
}
const outDir = path.join(config.projectRoot, "results", runName);
if (existsSync(outDir)) {
  console.error(`results/${runName} already exists. Choose another name or delete it first.`);
  process.exit(1);
}

const cases = JSON.parse(readFileSync(config.developmentCasesFile, "utf8")) as DevCase[];
const csv = [
  "case_id,variant,expected_status,actual_status,routing_correct,expected_evidence_ids,retrieved_ids,citation_ids,supporting_evidence,latency_ms,notes",
];
const answers: string[] = [];
const totals = {
  baseline: { correct: 0, latencies: [] as number[] },
  rag: { correct: 0, latencies: [] as number[] },
};
let evidenceFound = 0;

for (const { id, ticket, expected } of cases) {
  answers.push(`### ${id}: ${ticket}`, "", `Expected **${expected.status}**: ${expected.decision}`, "");

  for (const variant of ["baseline", "rag"] as const) {
    if (csv.length > 1) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    const response = await runTicket(ticket, variant);

    const status = response.ok ? response.result.status : "error";
    const correct = status === expected.status;
    const cited = response.ok ? response.result.evidence_ids : [];
    const retrieved = (response.retrieved ?? []).map((section) => section.id);
    const notes = response.ok ? [...response.warnings] : [response.error.message];
    if (response.attempts > 1) notes.push("first reply rejected by validation, then retried");
    if (variant === "rag") {
      const found = expected.evidence_ids.every((e) => retrieved.includes(e));
      if (found) evidenceFound++;
      notes.unshift(`expected evidence retrieved: ${found ? "yes" : "no"}`);
    }
    if (correct) totals[variant].correct++;
    totals[variant].latencies.push(response.latency_ms);

    // supporting_evidence stays empty: a person fills it in after reading the answer.
    const row = [id, variant, expected.status, status, correct ? "yes" : "no", expected.evidence_ids.join(" ")];
    row.push(retrieved.join(" "), cited.join(" "), "", String(response.latency_ms), notes.join("; "));
    csv.push(row.map(csvCell).join(","));

    const answer = response.ok
      ? [response.result.summary, response.result.next_action, response.result.question, response.result.draft?.reason].filter(Boolean).join(" / ")
      : response.error.details.join(" ");
    answers.push(`- **${variant}: ${status}** ${correct ? "✓" : "✗"} ${answer}${cited.length ? ` [${cited.join(", ")}]` : ""}`);
    console.log(`${id} ${variant.padEnd(8)} ${status.padEnd(10)} ${correct ? "correct" : "WRONG  "} ${response.latency_ms} ms`);
  }
  answers.push("");
}
await closeAccountClients();

const n = cases.length;
const summary = [
  `# Evaluation run: ${runName}`,
  "",
  `${config.geminiModel}, temperature ${config.temperature}, ${new Date().toISOString().slice(0, 10)}`,
  "",
  "| | Baseline | RAG |",
  "|---|---|---|",
  `| Correct status | ${totals.baseline.correct}/${n} | ${totals.rag.correct}/${n} |`,
  `| Expected evidence in the top retrieved sections | n/a | ${evidenceFound}/${n} |`,
  `| Median latency | ${median(totals.baseline.latencies)} ms | ${median(totals.rag.latencies)} ms |`,
  "",
  "## Answers",
  "",
  ...answers,
].join("\n");

mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, "results.csv"), csv.join("\n") + "\n");
writeFileSync(path.join(outDir, "summary.md"), summary);
console.log(`\n${summary.split("\n## Answers")[0]}\nSaved to results/${runName}/`);

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2);
}
