import { NextResponse } from "next/server";
import { createSupabaseAuthClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/firebase/session-exchange";

export async function GET(request: Request) {
  const url=new URL(request.url);
  const code=url.searchParams.get("code");
  if(!code) return NextResponse.redirect(new URL("/login?error=session",url.origin));
  const supabase=await createSupabaseAuthClient();
  const {error}=await supabase.auth.exchangeCodeForSession(code);
  if(error) return NextResponse.redirect(new URL("/login?error=session",url.origin));
  const next=url.searchParams.get("next");
  const destination=next==="/recuperar-senha/nova"?next:safeNextPath(next);
  return NextResponse.redirect(new URL(destination,url.origin));
}
