import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "@/lib/supabase/config";

let browserClient: SupabaseClient | null | undefined;

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (typeof window === "undefined") return null;
  if (browserClient !== undefined) return browserClient;

  const { url, anonKey, configured } = getSupabaseConfig();
  if (!configured) {
    browserClient = null;
    return null;
  }

  browserClient = createBrowserClient(url, anonKey);
  return browserClient;
}
