import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { dailyScriptureEnabled, getCachedDailyVerse, saoPauloDate, type ScriptureVerse } from "@/lib/scripture";
import { SupabaseScriptureProvider } from "@/lib/scripture-provider";

export type DailyScripture = { enabled: boolean; verse: ScriptureVerse | null; unavailable: boolean };

/** Versículo do dia para as telas autenticadas. A flag, a licença e a RLS decidem o que aparece. */
export async function loadDailyScripture(supabase: Awaited<ReturnType<typeof createClient>>): Promise<DailyScripture> {
  if (!dailyScriptureEnabled()) return { enabled: false, verse: null, unavailable: false };
  const unavailable = { enabled: true, verse: null, unavailable: true };
  try {
    const { data, error } = await supabase.from("scripture_translations").select("code").eq("code", process.env.SCRIPTURE_TRANSLATION_CODE!).eq("license_record_id", process.env.SCRIPTURE_LICENSE_RECORD_ID!).maybeSingle();
    if (error) { console.error("Daily scripture translation lookup failed", error.code); return unavailable; }
    if (!data) { console.warn("Daily scripture translation is not visible under the current license record"); return unavailable; }
    const verse = await getCachedDailyVerse(new SupabaseScriptureProvider(supabase, process.env.SCRIPTURE_TRANSLATION_CODE!), saoPauloDate());
    return { enabled: true, verse, unavailable: !verse };
  } catch (error) {
    const failure = typeof error === "object" && error !== null ? error as { code?: unknown; message?: unknown } : {};
    console.error("Daily scripture provider failed", { code: failure.code, message: failure.message });
    return unavailable;
  }
}
