import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { dataClientFor, firebaseCookieToken, getFirebaseSession } from "@/lib/auth/principal";
import { requireSupabaseConfig } from "./config";
import { fetchWithDataTimeout } from "./fetch-timeout";

/** Supabase Auth client bound to the request cookies. */
export async function createSupabaseAuthClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = requireSupabaseConfig();
  return createServerClient(url, publishableKey, { global: { fetch: fetchWithDataTimeout() }, cookies: {
    getAll() { return cookieStore.getAll(); },
    setAll(cookiesToSet) {
      try { cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options)); }
      catch { /* Server Components rely on proxy.ts to refresh cookies. */ }
    },
  }});
}

/**
 * Data client for pages, Server Actions and route handlers; RLS always applies.
 * With a Firebase cookie it carries that ID token only after the server-side
 * revocation check; otherwise it is anonymous (fail closed). Its `auth` methods
 * are unavailable in that mode: read the caller through `getSessionUser()`.
 */
export async function createClient(): Promise<Awaited<ReturnType<typeof createSupabaseAuthClient>>> {
  if (await firebaseCookieToken()) {
    const session = await getFirebaseSession();
    const client = dataClientFor(session.state === "active" ? session.accessToken : null);
    return client as unknown as Awaited<ReturnType<typeof createSupabaseAuthClient>>;
  }
  return createSupabaseAuthClient();
}
