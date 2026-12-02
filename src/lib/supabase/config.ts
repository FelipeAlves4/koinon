export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !publishableKey) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) return null;
    return { url: parsed.origin, publishableKey };
  } catch { return null; }
}
export function requireSupabaseConfig() {
  const config = supabaseConfig();
  if (!config) throw new Error("A configuração pública do Supabase não está disponível.");
  return config;
}
