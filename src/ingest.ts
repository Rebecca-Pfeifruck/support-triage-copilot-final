// Load the knowledge base into Supabase:  npm run ingest
// Splits every document into sections, embeds them, and upserts the rows.
// Safe to run again: rows are keyed by section ID, and removed sections are deleted.
import { config } from "./config.js";
import { embed } from "./embed.js";
import { embeddingText, loadKnowledgeBase } from "./kb.js";
import { supabase } from "./supabase.js";

const sections = loadKnowledgeBase(config.knowledgeBaseDir);
const docs = new Set(sections.map((s) => s.docId));
console.log(`Found ${sections.length} sections in ${docs.size} documents.`);

const vectors = await embed(sections.map(embeddingText), "document");

const rows = sections.map((s, i) => ({
  id: s.id,
  doc_id: s.docId,
  doc_title: s.docTitle,
  section_title: s.sectionTitle,
  status: s.status,
  content: s.text,
  embedding: vectors[i],
  embedding_model: config.geminiEmbeddingModel,
  updated_at: new Date().toISOString(),
}));

const db = supabase();
const { error: upsertError } = await db.from("kb_sections").upsert(rows, { onConflict: "id" });
if (upsertError) {
  console.error("Upsert failed:", upsertError.message);
  console.error("Did you run sql/setup.sql in the Supabase SQL Editor, and is SUPABASE_SECRET_KEY the secret key?");
  process.exit(1);
}

// Remove rows for sections that no longer exist in the folder.
const ids = sections.map((s) => s.id);
const { error: deleteError } = await db
  .from("kb_sections")
  .delete()
  .not("id", "in", `(${ids.map((id) => `"${id}"`).join(",")})`);
if (deleteError) console.warn("Could not remove stale rows:", deleteError.message);

const { count, error: countError } = await db.from("kb_sections").select("id", { count: "exact", head: true });
if (countError) {
  console.error("Count failed:", countError.message);
  process.exit(1);
}
const archived = sections.filter((s) => s.status === "archived").map((s) => s.id);
console.log(`Supabase now holds ${count} sections (embedding model: ${config.geminiEmbeddingModel}).`);
console.log(`Archived sections stored but excluded from search: ${archived.join(", ") || "none"}`);
