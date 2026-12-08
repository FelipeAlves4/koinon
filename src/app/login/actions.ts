"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { callIdentity, FIREBASE_COOKIE, firebaseCookieOptions } from "@/lib/auth/firebase-session";
import { createSupabaseAuthClient } from "@/lib/supabase/server";
export async function signIn(form:FormData){
 const email=form.get("email"),password=form.get("password");
 if(typeof email!=="string"||typeof password!=="string"||email.length>254||password.length>1024||!email.includes("@")||!password)redirect("/login?error=credentials");
 const supabase=await createSupabaseAuthClient();
 const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
 if(error)redirect("/login?error=credentials");
 // One provider at a time: a previous Firebase session never survives this login.
 (await cookies()).set(FIREBASE_COOKIE,"",firebaseCookieOptions(0));
 redirect("/area");
}
export async function signOut(){
 const store=await cookies(),firebaseToken=store.get(FIREBASE_COOKIE)?.value;
 if(firebaseToken){
  // Revokes refresh tokens on every device. The cookie is cleared even if this fails.
  await callIdentity("firebase/session/revoke",{firebase_id_token:firebaseToken});
  store.set(FIREBASE_COOKIE,"",firebaseCookieOptions(0));
  redirect("/login?signedOut=firebase");
 }
 const supabase=await createSupabaseAuthClient();await supabase.auth.signOut();redirect("/login");
}
