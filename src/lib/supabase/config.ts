export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return null;
  try {
    const parsed = new URL(url);
    const isolatedLocal = process.env.NODE_ENV !== "production"
      && parsed.protocol === "http:"
      && (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost");
    if ((!isolatedLocal && parsed.protocol !== "https:") || !parsed.hostname
      || parsed.username || parsed.password) return null;
    return { url: parsed.origin, publishableKey };
  } catch { return null; }
}
export function requireSupabaseConfig() {
  const config = supabaseConfig();
  if (!config) throw new Error("A configuração pública do Supabase não está disponível.");
  return config;
}
