import { config } from "./config.js";
import { generateWithGemini, type Generate } from "./model.js";
import { buildUserContent, SYSTEM_INSTRUCTION, type PromptContext } from "./prompt.js";
import { validateTriage, type TriageResult } from "./schema.js";

export type Variant = "baseline" | "rag";

export type TriageResponse =
  | {
      ok: true;
      variant: Variant;
      model: string;
      result: TriageResult;
      warnings: string[];
      attempts: number;
      latency_ms: number;
    }
  | {
      ok: false;
      variant: Variant;
      model: string;
      error: {
        kind: "invalid_output" | "model_error" | "retrieval_error";
        message: string;
        details: string[];
      };
      attempts: number;
      latency_ms: number;
    };

export interface TriageOptions {
  variant?: Variant;
  context?: PromptContext;
  /** True when the ticket's account was looked up and does not exist. */
  accountNotFound?: boolean;
  /** Swap the model call, e.g. for tests. Defaults to Gemini. */
  generate?: Generate;
}

// One retry: the first reply plus one corrected attempt.
const MAX_ATTEMPTS = 2;

/**
 * Triage one ticket. Never throws: the caller always gets either a validated
 * result or a clear error it can show the support engineer.
 */
export async function triage(ticket: string, options: TriageOptions = {}): Promise<TriageResponse> {
  const variant = options.variant ?? "baseline";
  const generate = options.generate ?? generateWithGemini;
  const context = options.context ?? {};
  const allowedEvidenceIds = (context.sections ?? []).map((s) => s.id);
  const base = { variant, model: config.geminiModel };
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);

  let user = buildUserContent(ticket, context);
  let lastErrors: string[] = [];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let raw: string;
    try {
      raw = await generate(SYSTEM_INSTRUCTION, user);
    } catch (err) {
      return {
        ok: false,
        ...base,
        error: {
          kind: "model_error",
          message: "The model call failed. Triage this ticket manually or try again.",
          details: [err instanceof Error ? err.message : String(err)],
        },
        attempts: attempt,
        latency_ms: elapsed(),
      };
    }

    const checked = validateTriage(raw, allowedEvidenceIds, options.accountNotFound);
    if (checked.ok) {
      return {
        ok: true,
        ...base,
        result: checked.result,
        warnings: checked.warnings,
        attempts: attempt,
        latency_ms: elapsed(),
      };
    }

    // Tell the model exactly what was wrong and let it try once more.
    lastErrors = checked.errors;
    user =
      buildUserContent(ticket, context) +
      `\n\nYour previous reply was rejected for these reasons:\n- ${lastErrors.join("\n- ")}\nReply again with one corrected JSON object.`;
  }

  return {
    ok: false,
    ...base,
    error: {
      kind: "invalid_output",
      message: `The model returned an invalid result ${MAX_ATTEMPTS} times. No triage result was produced; triage this ticket manually.`,
      details: lastErrors,
    },
    attempts: MAX_ATTEMPTS,
    latency_ms: elapsed(),
  };
}
