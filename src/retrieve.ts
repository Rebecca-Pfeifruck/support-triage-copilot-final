import { embed } from "./embed.js";
import { supabase } from "./supabase.js";

// How many sections to hand the model. Kept fixed so eval runs are comparable.
export const TOP_K = 4;

export interface RetrievedSection {
  id: string;
  docId: string;
  title: string;
  status: "current" | "archived";
  text: string;
  similarity: number;
}

/** Anything that finds sections for a ticket. Tests pass a fake. */
export type Retrieve = (ticket: string) => Promise<RetrievedSection[]>;

/** Embed the ticket and ask Supabase for the closest current sections. */
export const retrieveFromSupabase: Retrieve = async (ticket) => {
  const [vector] = await embed([ticket], "query");

  const { data, error } = await supabase().rpc("match_kb_sections", {
    query_embedding: vector,
    match_count: TOP_K,
    include_archived: false,
  });
  if (error) throw new Error(`Supabase search failed: ${error.message}`);

  const rows = (data ?? []) as {
    id: string;
    doc_id: string;
    doc_title: string;
    section_title: string;
    status: "current" | "archived";
    content: string;
    similarity: number;
  }[];

  return rows
    .filter((r) => r.status === "current") // belt and braces: never pass superseded policy
    .map((r) => ({
      id: r.id,
      docId: r.doc_id,
      title: `${r.doc_title} - ${r.section_title}`,
      status: r.status,
      text: r.content,
      similarity: Math.round(r.similarity * 1000) / 1000,
    }));
};
