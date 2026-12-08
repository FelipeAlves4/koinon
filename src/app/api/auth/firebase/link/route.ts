import { connection } from "next/server";
import { callIdentity, firebaseSessionEnabled, type IdentityCall } from "@/lib/auth/firebase-session";
import { clientAddress, isSameOrigin, noStore, readJsonBody } from "@/lib/auth/request-guard";
import { getSessionUser } from "@/lib/auth/session";

/**
 * Account linking for a signed-in Supabase user. The Supabase token comes from
 * the server cookies; the Firebase token is a fresh proof from the browser.
 */
export async function POST(request: Request) {
  await connection();
  if (!firebaseSessionEnabled()) return noStore({ error: "not_found" }, 404);
  if (!isSameOrigin(request)) return noStore({ error: "origin_not_allowed" }, 403);
  const body = await readJsonBody(request);
  if (!body) return noStore({ error: "invalid_request" }, 400);

  const user = await getSessionUser();
  const bearer = user?.provider === "supabase" ? await user.accessToken() : null;
  if (!bearer) return noStore({ error: "unauthenticated" }, 401);

  const { step, idToken, challengeId, challenge, confirm } = body;
  const options = { bearer, clientAddress: clientAddress(request) };
  let result: IdentityCall;
  if (step === "challenge" && typeof idToken === "string") {
    result = await callIdentity("links/firebase/challenge", { firebase_id_token: idToken }, options);
  } else if (step === "confirm" && confirm === true && typeof idToken === "string" && typeof challengeId === "string" && typeof challenge === "string") {
    result = await callIdentity("links/firebase/confirm", { firebase_id_token: idToken, challenge_id: challengeId, challenge, confirm: true }, options);
  } else if (step === "unlink" && confirm === true) {
    result = await callIdentity("links/firebase/unlink", { confirm: true }, options);
  } else {
    return noStore({ error: "invalid_request" }, 400);
  }
  return noStore(result.body, result.status);
}
