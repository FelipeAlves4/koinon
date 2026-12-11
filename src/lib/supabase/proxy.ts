import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { FIREBASE_COOKIE, firebaseSessionEnabled, remainingSeconds } from "@/lib/auth/firebase-session";
import { supabaseConfig } from "./config";

function toLogin(request: NextRequest, error?: string) {
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  if (error) url.searchParams.set("error", error);
  url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export async function updateSession(request: NextRequest) {
  const config = supabaseConfig();
  let response = NextResponse.next({ request });
  if (!config) return response;
  const isProtected = request.nextUrl.pathname.startsWith("/area") || request.nextUrl.pathname.startsWith("/platform") || request.nextUrl.pathname.startsWith("/comunidade");
  const firebaseToken = firebaseSessionEnabled() ? request.cookies.get(FIREBASE_COOKIE)?.value : undefined;
  // Triage only: signature, revocation and RLS are checked by the server.
  if (firebaseToken) return isProtected && remainingSeconds(firebaseToken) <= 0 ? toLogin(request, "expired") : response;
  const supabase = createServerClient(config.url, config.publishableKey, { cookies: {
    getAll() { return request.cookies.getAll(); },
    setAll(cookiesToSet) {
      cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
      response = NextResponse.next({ request });
      cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
    },
  }});
  const { data: { user } } = await supabase.auth.getUser();
  // A vanished Firebase cookie also lands here: the login page can resume it.
  if (isProtected && !user) return toLogin(request, firebaseSessionEnabled() ? "expired" : undefined);
  return response;
}
