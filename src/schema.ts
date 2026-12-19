import { z } from "zod";

// The one output schema used by every variant (baseline and RAG).
// Keeping it in one place is what makes the comparison fair.

export const STATUSES = ["recommend", "needs_info", "escalate"] as const;

export const DraftSchema = z.object({
  title: z.string().min(1).describe("Short title for the follow-up ticket."),
  summary: z.string().min(1).describe("What happened, including account ID, job ID and elapsed time when known."),
  reason: z.string().min(1).describe("Why this needs investigation, or which documentation is missing."),
});

export const TriageSchema = z.object({
  status: z.enum(STATUSES),
  summary: z.string().min(1).describe("One or two sentences on what the customer is reporting."),
  evidence_ids: z
    .array(z.string())
    .describe("IDs of the supplied sections that support this result. Empty when no sections were supplied."),
  next_action: z
    .string()
    .nullable()
    .describe("For recommend and escalate: the next step for the support engineer. Otherwise null."),
  question: z
    .string()
    .nullable()
    .describe("For needs_info: the one specific question to ask the customer. Otherwise null."),
  draft: DraftSchema.nullable().describe("For escalate: the proposed follow-up ticket. Otherwise null."),
});

export type TriageResult = z.infer<typeof TriageSchema>;

// JSON Schema handed to the model so it knows the shape to produce.
export const triageJsonSchema = z.toJSONSchema(TriageSchema);

export type Validation =
  | { ok: true; result: TriageResult; warnings: string[] }
  | { ok: false; errors: string[] };

/**
 * Check raw model text in our own code. The model is never trusted to have
 * followed the schema.
 *
 * @param allowedEvidenceIds IDs the model was actually shown. Any other
 *   citation is removed and reported. The baseline passes an empty list.
 * @param accountNotFound The answer depends on an account that does not exist.
 *   Nothing can be recommended for it, so "recommend" is rejected.
 */
export function validateTriage(rawText: string, allowedEvidenceIds: readonly string[], accountNotFound = false): Validation {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFence(rawText));
  } catch {
    return { ok: false, errors: ["Output is not valid JSON."] };
  }

  const shape = TriageSchema.safeParse(parsed);
  if (!shape.success) {
    return {
      ok: false,
      errors: shape.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    };
  }

  const result = shape.data;
  const errors: string[] = [];
  const warnings: string[] = [];

  // Each status has one field it cannot do without.
  if (result.status === "recommend" && !hasText(result.next_action)) {
    errors.push("status is recommend but next_action is empty.");
  }
  if (result.status === "needs_info" && !hasText(result.question)) {
    errors.push("status is needs_info but question is empty.");
  }
  if (result.status === "escalate" && result.draft === null) {
    errors.push("status is escalate but draft is missing.");
  }
  // The model sometimes gives the right advice ("ask for the account ID") under the wrong status.
  if (result.status === "recommend" && accountNotFound) {
    errors.push(
      "status is recommend, but the account lookup found no such account, so no recommendation can be supported. " +
        "If the customer must supply or confirm something, use needs_info and put it in question; if it needs investigation, use escalate.",
    );
  }
  // A recommendation must rest on a section the model was shown. (The baseline is shown none.)
  const allowed = new Set(allowedEvidenceIds);
  if (result.status === "recommend" && allowed.size > 0 && !result.evidence_ids.some((id) => allowed.has(id))) {
    errors.push(
      "status is recommend, but evidence_ids names none of the supplied sections. " +
        "Cite the section that supports the recommendation; if none does, use needs_info or escalate.",
    );
  }
  if (errors.length > 0) return { ok: false, errors };

  // A draft only makes sense for an escalation.
  if (result.status !== "escalate" && result.draft !== null) {
    result.draft = null;
    warnings.push("Removed a draft from a result that is not an escalation.");
  }

  // Citations must point at something the model was given.
  const unsupported = result.evidence_ids.filter((id) => !allowed.has(id));
  if (unsupported.length > 0) {
    result.evidence_ids = result.evidence_ids.filter((id) => allowed.has(id));
    warnings.push(`Removed citations that were not in the supplied sections: ${unsupported.join(", ")}`);
  }
  result.evidence_ids = [...new Set(result.evidence_ids)];

  return { ok: true, result, warnings };
}

function hasText(value: string | null): boolean {
  return value !== null && value.trim() !== "";
}

function stripCodeFence(text: string): string {
  const match = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return match?.[1] ?? text.trim();
}
