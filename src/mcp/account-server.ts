// Read-only MCP server: one tool, lookup_account, backed by mock/accounts.json.
// Started by the app as a child process and spoken to over stdio.
// stdout carries the MCP protocol, so anything for humans goes to stderr.
//
// ACCOUNT_LOOKUP_DELAY_MS (optional) makes every lookup wait that long first.
// The app uses it to simulate an unavailable lookup and exercise its timeout.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const accountsFile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../mock/accounts.json");
const delayMs = Number(process.env.ACCOUNT_LOOKUP_DELAY_MS ?? 0);

const AccountSchema = z.object({
  account_id: z.string(),
  workspace: z.string(),
  plan: z.string(),
  scheduled_exports_enabled: z.boolean(),
});

const server = new McpServer({ name: "account-lookup", version: "1.0.0" });

server.registerTool(
  "lookup_account",
  {
    title: "Look up a customer account",
    description:
      "Read-only. Returns the plan and feature settings for one account ID (for example A104). " +
      'Returns outcome "not_found" when no account has that ID.',
    inputSchema: { account_id: z.string().min(1).describe("Account ID, e.g. A104") },
    outputSchema: {
      outcome: z.enum(["found", "not_found"]),
      account_id: z.string(),
      account: AccountSchema.nullable(),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ account_id }) => {
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));

    const id = account_id.trim().toUpperCase();
    // Read on every call: the file is the source of truth and is never written.
    const accounts = z.array(AccountSchema).parse(JSON.parse(await readFile(accountsFile, "utf8")));
    const account = accounts.find((a) => a.account_id.toUpperCase() === id) ?? null;

    const result = { outcome: account ? ("found" as const) : ("not_found" as const), account_id: id, account };
    return {
      content: [{ type: "text", text: JSON.stringify(result) }],
      structuredContent: result,
    };
  },
);

await server.connect(new StdioServerTransport());
console.error(`account-lookup MCP server ready (accounts: ${accountsFile}, delay: ${delayMs} ms)`);
