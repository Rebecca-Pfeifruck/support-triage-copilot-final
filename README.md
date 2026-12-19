# Support triage copilot

A web app that takes one customer support ticket at a time and returns a triage result a support engineer can act on:

- **`recommend`**: the evidence supports a next step the engineer can share.
- **`needs_info`**: a specific detail is missing; the result says what to ask.
- **`escalate`**: the issue needs investigation; the app drafts a follow-up ticket for the engineer to approve or reject.

Every result has a summary, the IDs of the knowledge-base sections it relies on, and a next action or a question. It is built on the fictional company's documents and accounts from the student case pack.

| Part | How it works |
|---|---|
| Model | Gemini `gemini-3.5-flash-lite`, temperature 0, JSON output checked against a Zod schema in code |
| Retrieval (RAG) | 24 knowledge-base sections embedded with `gemini-embedding-2` (768 dimensions) and stored in Supabase pgvector; top 4 current sections per ticket; archived policy is excluded |
| Account lookup | Read-only MCP server (`lookup_account`) over `mock/accounts.json`, called by a fixed rule, 3-second timeout |
| Approval | Escalations become pending drafts; only the operator's Approve action creates a ticket |
| Tracker | Local SQLite in `TRACKER_DIR`; one ticket per draft ID, enforced by the database |

## Setup

You need:

- **Node.js 22.13 or newer**, for the built-in SQLite module. Developed and tested on Node 26.
- **A Gemini API key** from Google AI Studio.
- **A Supabase project**; the free tier is enough.

### 1. Install

```
git clone https://github.com/Rebecca-Pfeifruck/support-triage-copilot-final.git
cd support-triage-copilot-final
npm install
```

### 2. Configure

Copy the example settings and fill in the keys:

```
cp .env.example .env
```

| Setting | Value |
|---|---|
| `GEMINI_API_KEY` | Your Gemini API key |
| `SUPABASE_URL` | Supabase **Project Settings → API Keys**: the project URL, e.g. `https://abcd.supabase.co` |
| `SUPABASE_SECRET_KEY` | Same page: the **secret** key (`sb_secret_…`). The publishable key will not work, because the table has row level security on |
| `GEMINI_MODEL`, `GEMINI_EMBEDDING_MODEL` | Leave blank to use the pinned defaults in `src/config.ts` |
| `TRACKER_DIR` | Where the tracker's SQLite files go; default `./data` |
| `PORT` | Web server port; default `3000` |

`.env` is in `.gitignore`. Keep the secret key on the server only.

### 3. Create the vector store

In Supabase, open **SQL Editor → New query**, paste all of [`sql/setup.sql`](sql/setup.sql) and click **Run**. It creates:

- the `kb_sections` table;
- the `match_kb_sections` search function;
- permissions that let only the secret key read or write.

It is safe to run again.

### 4. Load the knowledge base

```
npm run ingest
```

Expected output: `Supabase now holds 24 sections`, with the two archived `BILL-00` sections stored but excluded from search. Run it again whenever `knowledge-base/` changes.

### 5. Check it

```
npm run typecheck
npm test
```

The 50 tests use a fake model and fake search, so they need no keys and make no paid calls. They start the real MCP server, and the timeout test takes about 3 seconds.

## Run

```
npm start
```

Open http://localhost:3000. Paste a ticket and click **Triage ticket**. The page shows only what the support engineer acts on:

- the status, summary, next step or question, and evidence IDs;
- the account's plan, when it was looked up;
- for an escalation, the draft with **Approve and create ticket** and **Reject** buttons.

Approved tickets have their own **Tracker** page, linked in the top bar with the current ticket count.

The retrieved sections, similarity scores, lookup reason and timings are in the `/api/triage` response.

**Test options** holds two operator switches: **Baseline** (answer without the documents) and **Simulate an account lookup timeout**. They are separate request fields, so nothing typed in a ticket can turn them on.

## Demo (three minutes)

Start from an empty tracker. With the server stopped, delete `data/tracker.sqlite` and `data/drafts.sqlite`, then run `npm start`.

1. **Grounded result (about 45 s).** Triage D1, *"A104 lost its daily export after switching plans. What can we do?"*.
   - The MCP lookup finds A104 on Starter.
   - It cites `EXP-01#format-entitlement` and offers on-demand CSV.
   - Tick **Baseline** under **Test options** for contrast, then untick it. Its answer varies, but without documents it has no policy to cite (Evidence: None) and cannot point to on-demand CSV as the documented alternative.
2. **A failure (about 60 s).** Open [`results/diagnosis.md`](results/diagnosis.md).
   - D5 had the right status, but its question left out the exact error that the policy asks for.
   - One prompt line fixed it: 1 of 8 repeated runs asked for everything before, 8 of 8 after.
   - Optionally, show the lookup timeout: tick it under **Test options** and triage D1 again. The result is a safe `needs_info` with no plan claim.
3. **Approval (about 60 s).** Triage D3, *"For A207, our scheduled export has been stuck for three hours. The job ID is J381."*
   - The draft shows A207, J381 and three hours, and the **Tracker** count in the top bar is 0.
   - Click **Approve and create ticket**: the count goes to 1, and **View in tracker** opens the saved ticket.
   - Go back to **Triage** (the result is still there) and approve again: "Already approved", and the count stays at 1.
   - Run `npm run check:approval` to show all four checks (0, 1, 0, 1).

## Evaluation results

Both versions ran on the eight development tickets with the same model, schema, prompt and account lookup. Only the documents differed.

| Run | Baseline correct status | RAG correct status | RAG evidence retrieved | Median latency (baseline / RAG) |
|---|---|---|---|---|
| [`before`](results/before/summary.md) the original prompt | 3/8 | 8/8 | 8/8 | 846 / 1482 ms |
| [`final`](results/final/summary.md) the submitted code | 4/8 | 8/8 | 8/8 | 933 / 1409 ms |

[`results/diagnosis.md`](results/diagnosis.md) explains the failure I investigated (D5), the change, and its answer before and after.

To run it again: `npm run eval -- <run name>`. It takes about two minutes and writes `results.csv` (the assignment's template) and `summary.md` to `results/<run name>/`. The `supporting_evidence` column is left empty for a person to fill in.

## How a ticket flows

`src/pipeline.ts` is the one entry point for the web page and the evaluation. It runs a fixed workflow:

1. **Lookup rule** (`src/lookup-rule.ts`). Code decides whether the answer depends on an account: the ticket must name an account ID and mention plans, features or access.
2. **MCP account lookup** (`src/mcp/`). Outcomes are `found`, `not_found`, `timeout` or `error`. On a timeout or error, code returns `needs_info` without calling the model, so no plan is ever guessed.
3. **Retrieval** (RAG only; `src/retrieve.ts`). Embeds the ticket and returns the 4 closest current sections from Supabase.
4. **Model call and validation** (`src/triage.ts`, `src/schema.ts`). One schema for both versions. A `recommend` that cites none of the retrieved sections, or that is for an account that does not exist, counts as invalid. If the output is invalid, the app retries once with the errors and then gives up with a clear error. Citations not in the retrieved sections are removed. Gemini 503/429 responses are retried twice.
5. **Draft and approval** (`src/drafts.ts`, `src/tracker.ts`). An escalation becomes a pending draft:
   - the model writes the title, summary and reason;
   - code fills in the account ID, job ID and evidence IDs;
   - the draft ID is a hash of the ticket text.

   Approve and Reject requests carry only the draft ID, and the ticket is built from the stored draft, so text in the ticket or the model output cannot approve anything.

