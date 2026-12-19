import express from "express";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { config } from "./config.js";
import { buildDraft } from "./drafts.js";
import { runTicket, type PipelineDeps } from "./pipeline.js";
import { TrackerStore } from "./tracker.js";

/** Build the app around a given store, so tests can use an empty temp directory. */
export function createApp(store: TrackerStore, deps: PipelineDeps = {}) {
  const app = express();
  app.use(express.json());
  app.use(express.static(path.join(config.projectRoot, "public")));

  // Triage one ticket. An escalation also saves a PENDING draft; it never
  // creates a ticket. Only the approve endpoint below can do that.
  app.post("/api/triage", async (req, res) => {
    const ticket = typeof req.body?.ticket === "string" ? req.body.ticket.trim() : "";
    const variant = req.body?.variant ?? "rag";
    if (ticket === "") {
      res.status(400).json({ error: 'Send a JSON body with a non-empty "ticket" string.' });
      return;
    }
    if (variant !== "baseline" && variant !== "rag") {
      res.status(400).json({ error: '"variant" must be "baseline" or "rag".' });
      return;
    }
    // Operator-only control from the page. It is a separate field, so nothing
    // written inside the ticket text can switch it on.
    const simulateLookupTimeout = req.body?.simulateLookupTimeout === true;

    const response = await runTicket(ticket, variant, deps, { simulateLookupTimeout });
    const draft = buildDraft(ticket, response);
    res.json({
      ...response,
      draft: draft ? store.savePendingDraft(draft) : null,
      tracker_count: store.countTickets(),
    });
  });

  // The operator's decision. The request carries only the draft ID in the URL:
  // the ticket content comes from the stored draft, never from the request.
  app.post("/api/drafts/:id/approve", (req, res) => {
    const result = store.approve(req.params.id);
    const status = result.outcome === "not_found" ? 404 : result.outcome === "rejected" ? 409 : 200;
    res.status(status).json({ ...result, tracker_count: store.countTickets() });
  });

  app.post("/api/drafts/:id/reject", (req, res) => {
    const result = store.reject(req.params.id);
    const status = result.outcome === "not_found" ? 404 : result.outcome === "approved" ? 409 : 200;
    res.status(status).json({ ...result, tracker_count: store.countTickets() });
  });

  app.get("/api/tracker", (_req, res) => {
    res.json({ dir: store.dir, count: store.countTickets(), tickets: store.listTickets() });
  });

  return app;
}

// Start the server only when this file is run directly (not when tests import it).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const store = new TrackerStore(config.trackerDir);
  createApp(store).listen(config.port, () => {
    console.log(`Support triage copilot listening on http://localhost:${config.port}`);
    console.log(`Tracker directory: ${store.dir}`);
  });
}
