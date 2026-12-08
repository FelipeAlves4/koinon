import { cookies } from "next/headers";
import { connection } from "next/server";
import { callIdentity, FIREBASE_COOKIE, firebaseCookieOptions, firebaseSessionEnabled, remainingSeconds, SIGNED_OUT_COOKIE } from "@/lib/auth/firebase-session";
import { resolveIdentity } from "@/lib/auth/principal";
import { clientAddress, isSameOrigin, noStore, readJsonBody } from "@/lib/auth/request-guard";
import { createSupabaseAuthClient } from "@/lib/supabase/server";

const KNOWN_ERRORS = new Set(["unauthenticated", "reauthentication_required", "session_revoked", "identity_inactive", "email_not_verified", "rate_limited", "identity_conflict"]);

function failure(status: number, error: unknown) {
  if (status >= 500 || typeof error !== "string" || !KNOWN_ERRORS.has(error)) return noStore({ error: "dependency_unavailable" }, 503);
  return noStore({ error }, status);
}

/** Login and renewal: the cookie is written only after full server-side checks. */
export async function POST(request: Request) {
  await connection();
  if (!firebaseSessionEnabled()) return noStore({ error: "not_found" }, 404);
  if (!isSameOrigin(request)) return noStore({ error: "origin_not_allowed" }, 403);
  const body = await readJsonBody(request);
  const token = body?.idToken;
  if (typeof token !== "string" || remainingSeconds(token) <= 0) return noStore({ error: "invalid_request" }, 400);

  const check = await callIdentity("firebase/session", { firebase_id_token: token });
  if (check.status !== 200) return failure(check.status, check.body.error);
  if (check.body.status === "provision_required") {
    const provisioned = await callIdentity("firebase/provision", { firebase_id_token: token }, { clientAddress: clientAddress(request) });
    if (provisioned.status !== 200) return failure(provisioned.status, provisioned.body.error);
    // The browser must force-refresh to receive the role claim and post again.
    return noStore({ status: "refresh_required" });
  }

  const session = await resolveIdentity(token);
  if (session.state === "unavailable") return noStore({ error: "dependency_unavailable" }, 503);
  if (session.state !== "active") return noStore({ error: "identity_inactive" }, 403);

  const store = await cookies();
  // A background renewal never undoes a logout or takes over a newer Supabase login.
  if (body?.renew === true && !store.get(FIREBASE_COOKIE)?.value) {
    if (store.get(SIGNED_OUT_COOKIE)?.value) return noStore({ error: "session_ended" }, 409);
    if (store.getAll().some(c => /^sb-.+-auth-token/.test(c.name))) return noStore({ error: "session_replaced" }, 409);
  }
  // One provider at a time: drop any Supabase session when switching.
  if (!store.get(FIREBASE_COOKIE)?.value) await (await createSupabaseAuthClient()).auth.signOut({ scope: "local" });
  // Rewriting an unchanged token would let a renewal that is still in flight
  // restore the cookie right after a logout cleared it.
  if (store.get(FIREBASE_COOKIE)?.value !== token) store.set(FIREBASE_COOKIE, token, firebaseCookieOptions(remainingSeconds(token)));
  if (store.get(SIGNED_OUT_COOKIE)) store.set(SIGNED_OUT_COOKIE, "", firebaseCookieOptions(0));
  return noStore({ status: "active" });
}

/** Local cleanup when the browser SDK signs out (for example, in another tab). */
export async function DELETE(request: Request) {
  await connection();
  if (!isSameOrigin(request)) return noStore({ error: "origin_not_allowed" }, 403);
  // `delete` omits Secure, which browsers reject for __Host- cookies.
  (await cookies()).set(FIREBASE_COOKIE, "", firebaseCookieOptions(0));
  return noStore({ status: "signed_out" });
}
