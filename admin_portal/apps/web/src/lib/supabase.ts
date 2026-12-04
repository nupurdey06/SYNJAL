import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "./env";

/**
 * Browser Supabase client. Used for sign-in/session only; business data goes through the API.
 * Fallbacks prevent static-prerender crashes if preview env vars are not configured yet.
 */
export const supabase = createClient(
  publicEnv.supabaseUrl || "https://placeholder.supabase.co",
  publicEnv.supabaseAnonKey || "placeholder-anon-key",
);
