import path from "node:path";
import { fileURLToPath } from "node:url";

// Load .env if it exists.
try {
  process.loadEnvFile();
} catch {
  // No .env file: use defaults and real environment variables.
}

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const config = {
  projectRoot,
  port: Number(process.env.PORT || 3000),

  // Model settings live here so the baseline and RAG runs always share them.
  // Pinned to exact versions (not "-latest" aliases) so reruns are comparable.
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  geminiEmbeddingModel: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-2",
  temperature: 0,
  // Give up on a model call after this long instead of hanging.
  modelTimeoutMs: 30_000,
  // Give up on the MCP account lookup after this long.
  accountLookupTimeoutMs: 3_000,

  supabaseUrl: process.env.SUPABASE_URL || "",
  supabaseKey: process.env.SUPABASE_SECRET_KEY || "",

  // Case pack locations.
  knowledgeBaseDir: path.join(projectRoot, "knowledge-base"),
  developmentCasesFile: path.join(projectRoot, "eval", "development-cases.json"),

  // Local tracker storage directory (SQLite file goes inside it).
  trackerDir: path.resolve(projectRoot, process.env.TRACKER_DIR || "./data"),
};
