import { NextResponse } from "next/server";
import { createSupabaseAuthClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/firebase/session-exchange";
import { FIREBASE_COOKIE, firebaseCookieOptions, SIGNED_OUT_COOKIE, SIGNED_OUT_MAX_AGE } from "@/lib/auth/firebase-session";

export async function GET(request: Request) {
  const url=new URL(request.url);
  const code=url.searchParams.get("code");
  if(!code) return NextResponse.redirect(new URL("/login?error=session",url.origin));
  const supabase=await createSupabaseAuthClient();
  const {error}=await supabase.auth.exchangeCodeForSession(code);
  if(error) return NextResponse.redirect(new URL("/login?error=session",url.origin));
  const next=url.searchParams.get("next");
  const destination=next==="/recuperar-senha/nova"?next:safeNextPath(next);
  const response = NextResponse.redirect(new URL(destination,url.origin));
  // A session confirmed/recovered through Supabase must not coexist with a stale Firebase session.
  response.cookies.set(FIREBASE_COOKIE, "", firebaseCookieOptions(0));
  response.cookies.set(SIGNED_OUT_COOKIE, "1", firebaseCookieOptions(SIGNED_OUT_MAX_AGE));
  return response;
}
