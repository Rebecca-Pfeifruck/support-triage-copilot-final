// The app's side of the MCP connection: starts the account server as a child
// process, calls lookup_account, and turns every failure into a clear outcome.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import path from "node:path";
import { config } from "../config.js";

export interface Account {
  account_id: string;
  workspace: string;
  plan: string;
  scheduled_exports_enabled: boolean;
}

export interface AccountLookup {
  account_id: string;
  outcome: "found" | "not_found" | "timeout" | "error";
  account: Account | null;
  /** Human-readable detail for timeout and error. */
  message?: string;
  ms: number;
}

export interface LookupOptions {
  /** Operator-only switch: use a server that answers too slowly. */
  simulateTimeout?: boolean;
}

export type LookupAccount = (accountId: string, options?: LookupOptions) => Promise<AccountLookup>;

// How long the simulated slow server waits; longer than the timeout on purpose.
const SIMULATED_DELAY_MS = 10_000;

// One connection per mode (normal / simulated timeout), reused across tickets.
const clients = new Map<string, Promise<Client>>();

function connect(delayMs: number): Promise<Client> {
  const key = String(delayMs);
  let pending = clients.get(key);
  if (!pending) {
    pending = (async () => {
      const transport = new StdioClientTransport({
        command: process.execPath, // this same Node
        args: ["--import", "tsx", path.join(config.projectRoot, "src", "mcp", "account-server.ts")],
        cwd: config.projectRoot,
        // Only this setting is passed on; the server never sees the API keys.
        env: { ACCOUNT_LOOKUP_DELAY_MS: String(delayMs) },
        stderr: "ignore",
      });
      const client = new Client({ name: "support-triage-copilot", version: "1.0.0" });
      await client.connect(transport);
      return client;
    })();
    pending.catch(() => clients.delete(key)); // let the next call retry a failed start
    clients.set(key, pending);
  }
  return pending;
}

export const lookupAccountViaMcp: LookupAccount = async (accountId, options = {}) => {
  const started = performance.now();
  const ms = () => Math.round(performance.now() - started);
  const id = accountId.trim().toUpperCase();

  try {
    const client = await connect(options.simulateTimeout ? SIMULATED_DELAY_MS : 0);
    const response = await client.callTool({ name: "lookup_account", arguments: { account_id: id } }, undefined, {
      timeout: config.accountLookupTimeoutMs,
    });

    const data = response.structuredContent as { outcome?: string; account?: Account | null } | undefined;
    if (response.isError || !data || (data.outcome !== "found" && data.outcome !== "not_found")) {
      return { account_id: id, outcome: "error", account: null, message: "Lookup returned an unexpected response.", ms: ms() };
    }
    return { account_id: id, outcome: data.outcome, account: data.account ?? null, ms: ms() };
  } catch (err) {
    if (err instanceof McpError && err.code === ErrorCode.RequestTimeout) {
      return {
        account_id: id,
        outcome: "timeout",
        account: null,
        message: `Account lookup did not answer within ${config.accountLookupTimeoutMs} ms.`,
        ms: ms(),
      };
    }
    return {
      account_id: id,
      outcome: "error",
      account: null,
      message: `Account lookup failed: ${err instanceof Error ? err.message : String(err)}`,
      ms: ms(),
    };
  }
};

/** Stop the child processes so short-lived scripts can exit. */
export async function closeAccountClients(): Promise<void> {
  const all = [...clients.values()];
  clients.clear();
  await Promise.allSettled(all.map(async (p) => (await p).close()));
}
