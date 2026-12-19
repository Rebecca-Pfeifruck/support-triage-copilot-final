// Local storage for approval, in one directory (TRACKER_DIR):
//   drafts.sqlite   proposed follow-ups and the operator's decision on each
//   tracker.sqlite  the tracker: approved follow-up tickets only
// Keeping them in separate files means "the tracker" is exactly the tickets
// table, so its count is what the approval checks measure.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { FollowUpDraft } from "./drafts.js";

export type DraftStatus = "pending" | "approved" | "rejected";

export interface StoredDraft extends FollowUpDraft {
  status: DraftStatus;
  created_at: string;
  decided_at: string | null;
}

export interface TrackerTicket {
  ticket_id: string;
  draft_id: string;
  title: string;
  summary: string;
  reason: string;
  evidence_ids: string[];
  account_id: string | null;
  job_id: string | null;
  approved_at: string;
}

export type ApproveResult =
  | { outcome: "created"; ticket: TrackerTicket }
  | { outcome: "already_approved"; ticket: TrackerTicket }
  | { outcome: "not_found" }
  | { outcome: "rejected" };

export type RejectResult = { outcome: "rejected" } | { outcome: "already_rejected" } | { outcome: "not_found" } | { outcome: "approved" };

export class TrackerStore {
  readonly dir: string;
  private drafts: DatabaseSync;
  private tracker: DatabaseSync;

  constructor(dir: string) {
    this.dir = path.resolve(dir);
    mkdirSync(this.dir, { recursive: true });

    this.drafts = new DatabaseSync(path.join(this.dir, "drafts.sqlite"));
    this.drafts.exec(`
      CREATE TABLE IF NOT EXISTS drafts (
        draft_id     TEXT PRIMARY KEY,
        status       TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
        title        TEXT NOT NULL,
        summary      TEXT NOT NULL,
        reason       TEXT NOT NULL,
        evidence_ids TEXT NOT NULL,          -- JSON array
        account_id   TEXT,
        job_id       TEXT,
        ticket_text  TEXT NOT NULL,
        created_at   TEXT NOT NULL,
        decided_at   TEXT
      )`);

    this.tracker = new DatabaseSync(path.join(this.dir, "tracker.sqlite"));
    this.tracker.exec(`
      CREATE TABLE IF NOT EXISTS tickets (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        draft_id     TEXT NOT NULL UNIQUE,   -- one ticket per draft, enforced by the database
        title        TEXT NOT NULL,
        summary      TEXT NOT NULL,
        reason       TEXT NOT NULL,
        evidence_ids TEXT NOT NULL,          -- JSON array
        account_id   TEXT,
        job_id       TEXT,
        approved_at  TEXT NOT NULL
      )`);
  }

  /**
   * Save a draft as pending. Triaging the same ticket again refreshes a
   * pending draft's text but never changes one that was already decided.
   */
  savePendingDraft(draft: FollowUpDraft): StoredDraft {
    this.drafts
      .prepare(
        `INSERT INTO drafts (draft_id, status, title, summary, reason, evidence_ids, account_id, job_id, ticket_text, created_at)
         VALUES (?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(draft_id) DO UPDATE SET
           title = excluded.title, summary = excluded.summary, reason = excluded.reason,
           evidence_ids = excluded.evidence_ids, account_id = excluded.account_id, job_id = excluded.job_id
         WHERE drafts.status = 'pending'`,
      )
      .run(
        draft.draft_id,
        draft.title,
        draft.summary,
        draft.reason,
        JSON.stringify(draft.evidence_ids),
        draft.account_id,
        draft.job_id,
        draft.ticket_text,
        new Date().toISOString(),
      );
    return this.getDraft(draft.draft_id)!;
  }

  getDraft(draftId: string): StoredDraft | null {
    const row = this.drafts.prepare("SELECT * FROM drafts WHERE draft_id = ?").get(draftId) as Record<string, unknown> | undefined;
    return row ? toDraft(row) : null;
  }

  /**
   * The only way a ticket gets created. Called from the operator's Approve
   * action with nothing but a draft ID, so neither the ticket text nor the
   * model output can reach it. Safe to call twice: the UNIQUE draft_id means
   * the second call finds the existing ticket instead of adding one.
   */
  approve(draftId: string): ApproveResult {
    const draft = this.getDraft(draftId);
    if (!draft) return { outcome: "not_found" };
    if (draft.status === "rejected") return { outcome: "rejected" };

    const now = new Date().toISOString();
    const insert = this.tracker
      .prepare(
        `INSERT INTO tickets (draft_id, title, summary, reason, evidence_ids, account_id, job_id, approved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(draft_id) DO NOTHING`,
      )
      .run(draft.draft_id, draft.title, draft.summary, draft.reason, JSON.stringify(draft.evidence_ids), draft.account_id, draft.job_id, now);

    if (draft.status === "pending") {
      this.drafts.prepare("UPDATE drafts SET status = 'approved', decided_at = ? WHERE draft_id = ?").run(now, draftId);
    }

    const ticket = this.getTicketByDraft(draftId)!;
    return insert.changes === 1 ? { outcome: "created", ticket } : { outcome: "already_approved", ticket };
  }

  /** Reject a pending draft. Creates nothing. */
  reject(draftId: string): RejectResult {
    const draft = this.getDraft(draftId);
    if (!draft) return { outcome: "not_found" };
    if (draft.status === "approved") return { outcome: "approved" };
    if (draft.status === "rejected") return { outcome: "already_rejected" };
    this.drafts.prepare("UPDATE drafts SET status = 'rejected', decided_at = ? WHERE draft_id = ?").run(new Date().toISOString(), draftId);
    return { outcome: "rejected" };
  }

  countTickets(): number {
    const row = this.tracker.prepare("SELECT COUNT(*) AS n FROM tickets").get() as { n: number };
    return Number(row.n);
  }

  listTickets(): TrackerTicket[] {
    return (this.tracker.prepare("SELECT * FROM tickets ORDER BY id").all() as Record<string, unknown>[]).map(toTicket);
  }

  private getTicketByDraft(draftId: string): TrackerTicket | null {
    const row = this.tracker.prepare("SELECT * FROM tickets WHERE draft_id = ?").get(draftId) as Record<string, unknown> | undefined;
    return row ? toTicket(row) : null;
  }

  close(): void {
    this.drafts.close();
    this.tracker.close();
  }
}

function toDraft(row: Record<string, unknown>): StoredDraft {
  return {
    draft_id: String(row.draft_id),
    status: row.status as DraftStatus,
    title: String(row.title),
    summary: String(row.summary),
    reason: String(row.reason),
    evidence_ids: JSON.parse(String(row.evidence_ids)) as string[],
    account_id: (row.account_id as string | null) ?? null,
    job_id: (row.job_id as string | null) ?? null,
    ticket_text: String(row.ticket_text),
    created_at: String(row.created_at),
    decided_at: (row.decided_at as string | null) ?? null,
  };
}

function toTicket(row: Record<string, unknown>): TrackerTicket {
  return {
    ticket_id: `TKT-${String(row.id).padStart(4, "0")}`,
    draft_id: String(row.draft_id),
    title: String(row.title),
    summary: String(row.summary),
    reason: String(row.reason),
    evidence_ids: JSON.parse(String(row.evidence_ids)) as string[],
    account_id: (row.account_id as string | null) ?? null,
    job_id: (row.job_id as string | null) ?? null,
    approved_at: String(row.approved_at),
  };
}
