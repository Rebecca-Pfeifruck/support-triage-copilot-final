import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { config } from "../src/config.js";
import { decideAccountLookup } from "../src/lookup-rule.js";
import { closeAccountClients, lookupAccountViaMcp, type AccountLookup } from "../src/mcp/account-client.js";
import { runTicket } from "../src/pipeline.js";

after(closeAccountClients);

interface DevCase {
  id: string;
  ticket: string;
  expected: { account_lookup: { account_id: string } | null };
}
const cases = JSON.parse(readFileSync(config.developmentCasesFile, "utf8")) as DevCase[];

// --- The lookup rule -------------------------------------------------------

for (const c of cases) {
  test(`lookup rule matches the expected lookup for ${c.id}`, () => {
    const decision = decideAccountLookup(c.ticket);
    assert.equal(decision?.accountId ?? null, c.expected.account_lookup?.account_id ?? null);
  });
}

// --- The real MCP server over stdio ----------------------------------------

test("MCP lookup finds A104 on Starter", async () => {
  const lookup = await lookupAccountViaMcp("A104");
  assert.equal(lookup.outcome, "found");
  assert.equal(lookup.account?.plan, "starter");
  assert.equal(lookup.account?.scheduled_exports_enabled, false);
});

test("MCP lookup reports an unknown account as not_found", async () => {
  const lookup = await lookupAccountViaMcp("a999");
  assert.equal(lookup.outcome, "not_found");
  assert.equal(lookup.account_id, "A999");
  assert.equal(lookup.account, null);
});

test("MCP lookup times out against the simulated slow server", async () => {
  const lookup = await lookupAccountViaMcp("A104", { simulateTimeout: true });
  assert.equal(lookup.outcome, "timeout");
  assert.ok(lookup.ms >= config.accountLookupTimeoutMs - 50, `gave up after ${lookup.ms} ms`);
  assert.ok(lookup.ms < config.accountLookupTimeoutMs + 2000, "did not wait for the slow server");
});

// --- The pipeline's use of the lookup --------------------------------------

const fakeLookup =
  (outcome: AccountLookup["outcome"]) =>
  async (id: string): Promise<AccountLookup> => ({
    account_id: id,
    outcome,
    account: outcome === "found" ? { account_id: id, workspace: "W", plan: "starter", scheduled_exports_enabled: false } : null,
    message: outcome === "timeout" ? "timed out" : undefined,
    ms: 1,
  });

const recommend = JSON.stringify({
  status: "recommend",
  summary: "s",
  evidence_ids: [],
  next_action: "n",
  question: null,
  draft: null,
});

test("a lookup timeout returns needs_info without calling the model", async () => {
  let modelCalled = false;
  const response = await runTicket("A104 lost its daily export after switching plans.", "rag", {
    lookupAccount: fakeLookup("timeout"),
    retrieve: async () => [],
    generate: async () => {
      modelCalled = true;
      return recommend;
    },
  });
  assert.equal(modelCalled, false);
  assert.equal(response.ok, true);
  if (response.ok) {
    assert.equal(response.result.status, "needs_info");
    assert.deepEqual(response.result.evidence_ids, []);
    assert.equal(response.result.question, null, "nothing to ask the customer");
    assert.match(response.result.next_action ?? "", /Retry the account lookup for A104/);
  }
  assert.equal(response.fallback, "account_lookup_unavailable");
  assert.equal(response.account_lookup?.outcome, "timeout");
});

test("the lookup result reaches the prompt for both variants", async () => {
  for (const variant of ["baseline", "rag"] as const) {
    let prompt = "";
    await runTicket("A104 lost its daily export after switching plans.", variant, {
      lookupAccount: fakeLookup("found"),
      retrieve: async () => [],
      generate: async (_s, user) => {
        prompt = user;
        return recommend;
      },
    });
    assert.match(prompt, /<account_lookup>[\s\S]*plan: starter/, variant);
  }
});

test("a not_found lookup is passed on and no plan is invented", async () => {
  let prompt = "";
  const response = await runTicket("Scheduled exports are disabled for A999.", "rag", {
    lookupAccount: fakeLookup("not_found"),
    retrieve: async () => [],
    generate: async (_s, user) => {
      prompt = user;
      return recommend;
    },
  });
  assert.match(prompt, /A999"\) -> not_found/);
  assert.equal(response.account_lookup?.outcome, "not_found");
});

test("no lookup is made when the ticket does not need one", async () => {
  let looked = false;
  const response = await runTicket("A207's scheduled export started 20 minutes late.", "rag", {
    lookupAccount: async (id) => {
      looked = true;
      return fakeLookup("found")(id);
    },
    retrieve: async () => [],
    generate: async () => recommend,
  });
  assert.equal(looked, false);
  assert.equal(response.account_lookup, null);
});

// D8: the model gave the right advice under the wrong status.
const needsInfo = JSON.stringify({ ...JSON.parse(recommend), status: "needs_info", next_action: null, question: "Please confirm your account ID." });

test("recommend is rejected and retried when the account does not exist", async () => {
  for (const variant of ["baseline", "rag"] as const) {
    const prompts: string[] = [];
    const response = await runTicket("Scheduled exports are disabled for A999.", variant, {
      lookupAccount: fakeLookup("not_found"),
      retrieve: async () => [],
      generate: async (_s, user) => (prompts.push(user) === 1 ? recommend : needsInfo),
    });
    assert.equal(prompts.length, 2, variant);
    assert.match(prompts[1]!, /found no such account/);
    assert.equal(response.ok && response.result.status, "needs_info");
  }
});

test("recommend is accepted when the account was found", async () => {
  const response = await runTicket("A104 lost its daily export after switching plans.", "rag", {
    lookupAccount: fakeLookup("found"),
    retrieve: async () => [],
    generate: async () => recommend,
  });
  assert.equal(response.ok && response.result.status, "recommend");
  assert.equal(response.attempts, 1);
});
