import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "./env";

/** Browser Supabase client. Used for sign-in/session only; business data goes through the API. */
export const supabase = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey);
