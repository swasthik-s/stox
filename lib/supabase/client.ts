import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Browser Supabase client.
 *
 * Only the *publishable* (anon) key is used here. That key is designed to be
 * public; access is controlled by Row Level Security in the database. Never
 * add a service_role / secret key to a NEXT_PUBLIC_* variable.
 */

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
const SUPABASE_KEY = (
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ""
).trim();

export const isSupabaseConfigured =
  SUPABASE_URL.length > 0 && SUPABASE_KEY.length > 0;

export const supabaseUrl = SUPABASE_URL;

export const workspaceSlug =
  (process.env.NEXT_PUBLIC_STOX_WORKSPACE ?? "").trim() || "al-madina";

/** Project ref used to build a deep link to the Supabase SQL editor. */
export const supabaseProjectRef = (() => {
  if (!SUPABASE_URL) return "";
  try {
    return new URL(SUPABASE_URL).hostname.split(".")[0] ?? "";
  } catch {
    return "";
  }
})();

export const sqlEditorUrl = supabaseProjectRef
  ? `https://supabase.com/dashboard/project/${supabaseProjectRef}/sql/new`
  : "https://supabase.com/dashboard";

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        headers: { "x-application-name": "stox-frontend" },
      },
    });
  }
  return client;
}
