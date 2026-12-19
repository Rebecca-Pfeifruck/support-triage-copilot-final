import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "./config.js";

let client: SupabaseClient | undefined;

/** Server-side Supabase client. Uses the secret key, so never send it to the browser. */
export function supabase(): SupabaseClient {
  if (config.supabaseUrl === "" || config.supabaseKey === "") {
    throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env (see sql/setup.sql and the README).");
  }
  client ??= createClient(config.supabaseUrl, config.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
