import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function readEnv(key: string): string {
  const viteEnv =
    typeof import.meta !== "undefined" && import.meta.env
      ? (import.meta.env as Record<string, unknown>)[key]
      : undefined;
  if (typeof viteEnv === "string" && viteEnv.trim()) return viteEnv.trim();

  if (typeof process !== "undefined" && process.env) {
    const procVal = process.env[key];
    if (typeof procVal === "string" && procVal.trim()) return procVal.trim();
  }
  return "";
}

export function getSupabaseConfig(): { url: string; key: string } {
  const url = readEnv("VITE_SUPABASE_URL") || readEnv("SUPABASE_URL");
  const key =
    readEnv("VITE_SUPABASE_PUBLISHABLE_KEY") ||
    readEnv("VITE_SUPABASE_ANON_KEY") ||
    readEnv("SUPABASE_PUBLISHABLE_KEY") ||
    readEnv("SUPABASE_ANON_KEY");
  return { url, key };
}

export function isSupabaseConfigured(): boolean {
  const { url, key } = getSupabaseConfig();
  return Boolean(url && key);
}

let cachedClient: SupabaseClient | null | undefined;

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient;
  const { url, key } = getSupabaseConfig();
  if (!url || !key) {
    cachedClient = null;
    return null;
  }
  cachedClient = createClient(url, key, {
    auth: {
      persistSession: typeof window !== "undefined",
      autoRefreshToken: typeof window !== "undefined",
      detectSessionInUrl: typeof window !== "undefined",
    },
  });
  return cachedClient;
}
