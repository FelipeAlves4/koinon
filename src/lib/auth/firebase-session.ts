/**
 * Firebase server session (AUTH-01B.3). Server and Proxy only: never import from
 * a client component.
 *
 * The cookie holds the Firebase **ID token** (not a Firebase session cookie): it
 * is the only Firebase credential the Supabase Data API accepts. It is HttpOnly,
 * lives at most as long as the token, and the browser SDK renews it. No refresh
 * token reaches the server. Flask owns the Admin SDK and checks revocation.
 */
export const FIREBASE_COOKIE = process.env.NODE_ENV === "production" ? "__Host-koinon-fb" : "koinon-fb";
/** Set on logout so that a background renewal cannot recreate the session. */
export const SIGNED_OUT_COOKIE = "koinon-fb-signed-out";
export const SIGNED_OUT_MAX_AGE = 14 * 24 * 60 * 60;
const MAX_TOKEN_LENGTH = 3800;

export function firebaseSessionEnabled() {
  return process.env.FIREBASE_AUTH_ENABLED === "true"
    && process.env.NEXT_PUBLIC_FIREBASE_AUTH_ENABLED === "true";
}

export function firebaseCookieOptions(maxAge: number) {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge };
}

/** Unverified read, only for expiry triage and cookie lifetime. Never authorizes. */
export function peekIdToken(token: string): { exp: number; email: string | null } | null {
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const bytes = Uint8Array.from(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    if (typeof claims.exp !== "number") return null;
    return { exp: claims.exp, email: typeof claims.email === "string" ? claims.email : null };
  } catch { return null; }
}

export function remainingSeconds(token: string, now = Date.now()) {
  const claims = peekIdToken(token);
  return claims ? Math.max(0, Math.floor(claims.exp - now / 1000)) : 0;
}

export type IdentityCall = { status: number; body: Record<string, unknown> };

/** Server-to-server call to the Flask identity endpoints. Fails closed as 503. */
export async function callIdentity(path: string, body: Record<string, unknown>,
  options: { bearer?: string; clientAddress?: string | null } = {}): Promise<IdentityCall> {
  const unavailable = { status: 503, body: { error: "dependency_unavailable" } };
  const base = process.env.BACKEND_API_BASE_URL;
  if (!base) return unavailable;
  try {
    const url = new URL(`/api/v1/identity/${path}`, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return unavailable;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (options.bearer) headers.Authorization = `Bearer ${options.bearer}`;
    if (options.clientAddress) headers["X-Forwarded-For"] = options.clientAddress;
    const response = await fetch(url, { method: "POST", cache: "no-store", headers,
      body: JSON.stringify(body), signal: AbortSignal.timeout(8_000) });
    const parsed: unknown = await response.json();
    if (!parsed || typeof parsed !== "object") return unavailable;
    return { status: response.status, body: parsed as Record<string, unknown> };
  } catch { return unavailable; }
}
