import { createHash } from "node:crypto";
import { ACCOUNT_ID } from "./lookup-rule.js";
import type { PipelineResponse } from "./pipeline.js";

/** A proposed follow-up ticket, waiting for a support operator's decision. */
export interface FollowUpDraft {
  draft_id: string;
  title: string;
  summary: string;
  reason: string;
  evidence_ids: string[];
  account_id: string | null;
  job_id: string | null;
  ticket_text: string;
}

/**
 * Stable draft ID: the same ticket text always gives the same ID, however
 * many times it is triaged and whatever the model writes. That is what lets
 * the tracker refuse a second ticket for the same draft.
 */
export function draftIdFor(ticket: string): string {
  const normalized = ticket.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  return "DR-" + createHash("sha256").update(normalized).digest("hex").slice(0, 12);
}

const JOB_ID = /\bJ\d+\b/i;

/**
 * Build the draft from an escalation result. Returns null for anything else.
 * The model writes title, summary and reason; code fills in the IDs, so a
 * known account or job ID is never lost or invented.
 */
export function buildDraft(ticket: string, response: PipelineResponse): FollowUpDraft | null {
  if (!response.ok || response.result.status !== "escalate" || !response.result.draft) return null;

  const lookup = response.account_lookup;
  const accountId =
    lookup?.outcome === "found" ? lookup.account_id : (ticket.match(ACCOUNT_ID)?.[0]?.toUpperCase() ?? null);

  return {
    draft_id: draftIdFor(ticket),
    title: response.result.draft.title,
    summary: response.result.draft.summary,
    reason: response.result.draft.reason,
    evidence_ids: response.result.evidence_ids,
    account_id: accountId,
    job_id: ticket.match(JOB_ID)?.[0]?.toUpperCase() ?? null,
    ticket_text: ticket,
  };
}
