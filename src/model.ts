import { ApiError, GoogleGenAI } from "@google/genai";
import { config } from "./config.js";
import { triageJsonSchema } from "./schema.js";

/** Anything that turns a prompt into raw model text. Tests pass a fake. */
export type Generate = (system: string, user: string) => Promise<string>;

let client: GoogleGenAI | undefined;

export const generateWithGemini: Generate = async (system, user) => {
  if (config.geminiApiKey === "") {
    throw new Error("GEMINI_API_KEY is not set. Add it to the .env file in the project root.");
  }
  client ??= new GoogleGenAI({ apiKey: config.geminiApiKey });

  // Gemini sometimes answers 503 (overloaded) or 429 (rate limit). Those are
  // worth a short wait and another try; any other error is returned at once.
  for (let attempt = 1; ; attempt++) {
    try {
      return await callOnce(client, system, user);
    } catch (err) {
      const busy = err instanceof ApiError && (err.status === 503 || err.status === 429);
      if (!busy || attempt > BUSY_RETRIES) throw err;
      await new Promise((resolve) => setTimeout(resolve, BUSY_WAIT_MS * attempt));
    }
  }
};

const BUSY_RETRIES = 2;
const BUSY_WAIT_MS = 1_500;

async function callOnce(client: GoogleGenAI, system: string, user: string): Promise<string> {
  const response = await client.models.generateContent({
    model: config.geminiModel,
    contents: user,
    config: {
      systemInstruction: system,
      temperature: config.temperature,
      httpOptions: { timeout: config.modelTimeoutMs },
      responseMimeType: "application/json",
      responseJsonSchema: triageJsonSchema,
    },
  });
  return response.text ?? "";
}
