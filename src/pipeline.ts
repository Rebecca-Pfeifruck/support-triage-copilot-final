import { config } from "./config.js";
import { decideAccountLookup } from "./lookup-rule.js";
import { lookupAccountViaMcp, type AccountLookup, type LookupAccount } from "./mcp/account-client.js";
import type { Generate } from "./model.js";
import { retrieveFromSupabase, type Retrieve, type RetrievedSection } from "./retrieve.js";
import { triage, type TriageResponse, type Variant } from "./triage.js";

export type PipelineResponse = TriageResponse & {
  /** The lookup made for this ticket, or null when the rule said none was needed. */
  account_lookup: (AccountLookup & { reason: string }) | null;
  /** Sections the RAG variant searched and handed to the model. Absent for baseline. */
  retrieved?: Omit<RetrievedSection, "text">[];
  /** Time spent searching, included in latency_ms. */
  retrieval_ms?: number;
  /** Set when code, not the model, produced the result. */
  fallback?: "account_lookup_unavailable";
};

export interface PipelineDeps {
  generate?: Generate;
  retrieve?: Retrieve;
  lookupAccount?: LookupAccount;
}

export interface RunOptions {
  /** Operator-only switch to demonstrate the lookup timeout path. */
  simulateLookupTimeout?: boolean;
}

/**
 * The one entry point the web page and the eval runner use. A fixed workflow:
 *   1. lookup rule decides whether the answer depends on the account (both variants)
 *   2. MCP account lookup, if needed; if it times out or fails, stop with a safe fallback
 *   3. rag only: search the knowledge base
 *   4. model call with whatever context was gathered, then validation
 * latency_ms always covers the whole run, so the two variants are comparable.
 */
export async function runTicket(
  ticket: string,
  variant: Variant,
  deps: PipelineDeps = {},
  options: RunOptions = {},
): Promise<PipelineResponse> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);

  // 1-2. Account lookup through MCP, only when the rule says it matters.
  const decision = decideAccountLookup(ticket);
  let accountLookup: PipelineResponse["account_lookup"] = null;
  if (decision) {
    const lookup = await (deps.lookupAccount ?? lookupAccountViaMcp)(decision.accountId, {
      simulateTimeout: options.simulateLookupTimeout,
    });
    accountLookup = { ...lookup, reason: decision.reason };

    if (lookup.outcome === "timeout" || lookup.outcome === "error") {
      // Without the plan we cannot make a plan-specific claim, so we don't ask the model to.
      return {
        ok: true,
        variant,
        model: config.geminiModel,
        result: {
          status: "needs_info",
          summary: `The answer depends on account ${lookup.account_id}'s plan, but the account lookup was unavailable.`,
          evidence_ids: [],
          // The missing detail is the plan, which the support engineer gets by
          // retrying the lookup, not by asking the customer. So this is an
          // instruction for the engineer (next_action) and there is no
          // customer question.
          next_action: `Retry the account lookup for ${lookup.account_id}, then triage again. Make no plan-specific claim to the customer until it succeeds.`,
          question: null,
          draft: null,
        },
        warnings: [lookup.message ?? "Account lookup unavailable."],
        attempts: 0,
        latency_ms: elapsed(),
        account_lookup: accountLookup,
        fallback: "account_lookup_unavailable",
      };
    }
  }
  const accountContext = accountLookup ? describeLookup(accountLookup) : undefined;
  const accountNotFound = accountLookup?.outcome === "not_found";

  if (variant === "baseline") {
    const response = await triage(ticket, { variant, generate: deps.generate, accountNotFound, context: { accountLookup: accountContext } });
    return { ...response, latency_ms: elapsed(), account_lookup: accountLookup };
  }

  // 3. Retrieval (RAG only).
  const searchStarted = performance.now();
  let sections: RetrievedSection[];
  try {
    sections = await (deps.retrieve ?? retrieveFromSupabase)(ticket);
  } catch (err) {
    return {
      ok: false,
      variant,
      model: config.geminiModel,
      error: {
        kind: "retrieval_error",
        message: "Document search failed, so no grounded result was produced. Triage this ticket manually or try again.",
        details: [err instanceof Error ? err.message : String(err)],
      },
      attempts: 0,
      latency_ms: elapsed(),
      account_lookup: accountLookup,
      retrieved: [],
    };
  }
  const retrievalMs = Math.round(performance.now() - searchStarted);

  // 4. Model call with sections and account context.
  const response = await triage(ticket, {
    variant,
    generate: deps.generate,
    accountNotFound,
    context: {
      sections: sections.map((s) => ({ id: s.id, text: `${s.title}\n${s.text}` })),
      accountLookup: accountContext,
    },
  });

  return {
    ...response,
    latency_ms: elapsed(),
    account_lookup: accountLookup,
    retrieval_ms: retrievalMs,
    retrieved: sections.map(({ text: _text, ...rest }) => rest),
  };
}

/** Plain-text summary of the lookup for the prompt. */
function describeLookup(lookup: AccountLookup): string {
  if (lookup.outcome === "found" && lookup.account) {
    const a = lookup.account;
    return `lookup_account("${a.account_id}") -> found. workspace: ${a.workspace}; plan: ${a.plan}; scheduled_exports_enabled: ${a.scheduled_exports_enabled}`;
  }
  return `lookup_account("${lookup.account_id}") -> not_found. No account has this ID, so its plan and feature settings are unknown.`;
}
