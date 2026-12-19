import { GoogleGenAI } from "@google/genai";
import { config } from "./config.js";

// Must match vector(768) in sql/setup.sql.
export const EMBEDDING_DIMENSIONS = 768;

let client: GoogleGenAI | undefined;

/**
 * Turn texts into vectors. Documents and tickets use different task types so
 * the model knows which side of the search each text is on.
 */
export async function embed(texts: string[], kind: "document" | "query"): Promise<number[][]> {
  if (config.geminiApiKey === "") throw new Error("GEMINI_API_KEY is not set.");
  client ??= new GoogleGenAI({ apiKey: config.geminiApiKey });

  // gemini-embedding-2 merges a list of texts into ONE vector, so each text
  // gets its own request. A few run at once to keep ingest quick.
  const vectors: number[][] = [];
  for (let i = 0; i < texts.length; i += CONCURRENCY) {
    const batch = texts.slice(i, i + CONCURRENCY);
    vectors.push(...(await Promise.all(batch.map((text) => embedOne(client!, text, kind)))));
  }
  return vectors;
}

const CONCURRENCY = 6;

async function embedOne(ai: GoogleGenAI, text: string, kind: "document" | "query"): Promise<number[]> {
  const response = await ai.models.embedContent({
    model: config.geminiEmbeddingModel,
    contents: text,
    config: {
      taskType: kind === "document" ? "RETRIEVAL_DOCUMENT" : "RETRIEVAL_QUERY",
      outputDimensionality: EMBEDDING_DIMENSIONS,
      httpOptions: { timeout: config.modelTimeoutMs },
    },
  });

  const vector = response.embeddings?.[0]?.values ?? [];
  if (response.embeddings?.length !== 1 || vector.length !== EMBEDDING_DIMENSIONS) {
    throw new Error(`Embedding response has the wrong shape: expected 1 vector of ${EMBEDDING_DIMENSIONS} numbers.`);
  }
  return vector;
}
