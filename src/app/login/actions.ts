"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { callIdentity, FIREBASE_COOKIE, firebaseCookieOptions, firebaseSessionEnabled, SIGNED_OUT_COOKIE, SIGNED_OUT_MAX_AGE } from "@/lib/auth/firebase-session";
import { createSupabaseAuthClient } from "@/lib/supabase/server";
import { resolvePostLoginPath } from "@/lib/post-login";
import { publicOrigin } from "@/lib/signup-links";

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
 // Landing lookup only; every destination still authorizes on the server.
 const {data:admin}=await supabase.from("platform_administrators").select("user_id").eq("user_id",signedIn.user.id).eq("active",true).maybeSingle();
 const next=form.get("next");
 const destination=resolvePostLoginPath({isPlatformAdministrator:Boolean(admin),next});
 if(destination!=="/area") redirect(destination);
 const {data:pastoral}=await supabase.from("organization_memberships").select("organization_id").eq("active",true).limit(1);
 if(pastoral?.length)redirect("/area");
 const {data:churches}=await supabase.rpc("my_member_churches");
 redirect(churches?.length?"/comunidade":"/area");
}

export async function signUpForCommunity(form: FormData) {
 const email=form.get("email"),password=form.get("password"),slug=form.get("slug");
 if(typeof email!=="string"||typeof password!=="string"||typeof slug!=="string"
  ||email.length>254||!email.includes("@")||password.length<10||password.length>1024
  ||!/^[A-Za-z0-9_-]{22}$/.test(slug)) redirect("/login?error=credentials");
 const supabase=await createSupabaseAuthClient();
 const {data:preview,error:previewError}=await supabase.rpc("member_invite_preview",{p_slug:slug});
 if(previewError||!Array.isArray(preview)||!preview.length)redirect(`/convite/${slug}?status=unavailable`);
 const origin=publicOrigin()??(process.env.NODE_ENV==="development"?"http://localhost:3000":null);
 if(!origin)redirect(`/convite/${slug}?status=signup-error`);
 const {data,error}=await supabase.auth.signUp({email:email.trim(),password,
  options:{emailRedirectTo:`${origin}/auth/callback?next=/convite/${slug}`}});
 if(error && error.code!=="user_already_exists" && !/already registered/i.test(error.message))
  redirect(`/convite/${slug}?status=signup-error`);
 if(data.session) { await supabase.auth.signOut({scope:"local"}); await dropFirebaseCookie(); }
 redirect(`/convite/${slug}?status=check-email`);
}

export async function requestPasswordReset(form: FormData) {
 const email=form.get("email");
 if(typeof email==="string"&&email.length<=254&&email.includes("@")) {
  const supabase=await createSupabaseAuthClient();
  const origin=publicOrigin()??(process.env.NODE_ENV==="development"?"http://localhost:3000":null);
  if(!origin)redirect("/recuperar-senha?status=unavailable");
  const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:`${origin}/auth/callback?next=/recuperar-senha/nova`});
  if(error) redirect("/recuperar-senha?status=unavailable");
 }
 redirect("/recuperar-senha?status=sent");
}

export async function updatePassword(form: FormData) {
 const password=form.get("password");
 if(typeof password!=="string"||password.length<10||password.length>1024)
  redirect("/recuperar-senha/nova?status=invalid");
 const supabase=await createSupabaseAuthClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login?error=session");
 const {error}=await supabase.auth.updateUser({password});
 if(error) redirect("/recuperar-senha/nova?status=error");
 redirect("/login?password=changed");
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
