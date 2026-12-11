"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { callIdentity, FIREBASE_COOKIE, firebaseCookieOptions, firebaseSessionEnabled, SIGNED_OUT_COOKIE, SIGNED_OUT_MAX_AGE } from "@/lib/auth/firebase-session";
import { createSupabaseAuthClient } from "@/lib/supabase/server";
import { resolvePostLoginPath } from "@/lib/post-login";

async function dropFirebaseCookie() {
  const store = await cookies();
  store.set(FIREBASE_COOKIE, "", firebaseCookieOptions(0));
  if (firebaseSessionEnabled()) store.set(SIGNED_OUT_COOKIE, "1", firebaseCookieOptions(SIGNED_OUT_MAX_AGE));
}

export async function signIn(form:FormData){
 const email=form.get("email"),password=form.get("password");
 if(typeof email!=="string"||typeof password!=="string"||email.length>254||password.length>1024||!email.includes("@")||!password)redirect("/login?error=credentials");
 const supabase=await createSupabaseAuthClient();
 const {data:signedIn,error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
 if(error||!signedIn.user)redirect("/login?error=credentials");
 // One provider at a time: a previous Firebase session never survives this login.
 await dropFirebaseCookie();
 // Only the landing page depends on this lookup (RLS lets a person read just their own row); every page still authorizes on the server.
 const {data:admin}=await supabase.from("platform_administrators").select("user_id").eq("user_id",signedIn.user.id).eq("active",true).maybeSingle();
 redirect(resolvePostLoginPath({isPlatformAdministrator:Boolean(admin),next:form.get("next")}));
}

async function endSession(scope: "local" | "global"): Promise<never> {
  const store = await cookies();
  const firebaseToken = store.get(FIREBASE_COOKIE)?.value;
  const supabaseSession = store.getAll().some(c => /^sb-.+-auth-token/.test(c.name));
  let everywhereFailed = false;

  if (firebaseToken || (firebaseSessionEnabled() && !supabaseSession)) {
    if (scope === "global") {
      const result = firebaseToken ? await callIdentity("firebase/session/revoke", { firebase_id_token: firebaseToken }) : null;
      everywhereFailed = result?.status !== 200;
    }
    // This device is cleared even if the global step failed.
    await dropFirebaseCookie();
    redirect(`/login?signedOut=firebase${everywhereFailed ? "&warning=global" : ""}`);
  }

  const supabase = await createSupabaseAuthClient();
  const { error } = await supabase.auth.signOut({ scope });
  if (error && scope === "global") {
    everywhereFailed = true;
    await supabase.auth.signOut({ scope: "local" });
  }
  await dropFirebaseCookie();
  redirect(everywhereFailed ? "/login?warning=global" : "/login");
}

export async function signOut() { await endSession("local"); }
export async function signOutEverywhere() { await endSession("global"); }
