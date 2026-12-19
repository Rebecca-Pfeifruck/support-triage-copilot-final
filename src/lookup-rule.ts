// Fixed workflow: code (not the model) decides whether a ticket needs the
// account lookup. Both baseline and RAG use this same rule, so the account
// context is identical across the two runs.
//
// Rule: look up only when the ticket names an account ID AND talks about
// plan or feature access, because only then does the answer depend on the
// customer's plan. A timing question about A207 (D2, D3) does not.

export const ACCOUNT_ID = /\bA\d{3,}\b/i;

const PLAN_OR_FEATURE_TOPIC =
  /\b(plans?|upgrad\w*|downgrad\w*|tier|starter|pro|enterprise|entitle\w*|disabled|enabled|unavailable|not available|greyed|grayed|feature|access|lost|missing)\b/i;

export interface LookupDecision {
  accountId: string;
  reason: string;
}

/** Returns the account to look up, or null when the answer does not depend on the plan. */
export function decideAccountLookup(ticket: string): LookupDecision | null {
  const id = ticket.match(ACCOUNT_ID)?.[0];
  if (!id) return null;
  const topic = ticket.match(PLAN_OR_FEATURE_TOPIC)?.[0];
  if (!topic) return null;
  return {
    accountId: id.toUpperCase(),
    reason: `Ticket names account ${id.toUpperCase()} and mentions "${topic}", so the answer depends on its plan or feature settings.`,
  };
}
