"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";

export async function requestAccess(slug:string,form:FormData){
 const name=form.get("name");
 if(!/^[A-Za-z0-9_-]{22}$/.test(slug))redirect("/login?error=credentials");
 if(typeof name!=="string"||name.trim().length<2||name.length>160)
  redirect(`/convite/${slug}?status=invalid`);
 if(!await getSessionUser()) redirect(`/login?next=/convite/${slug}`);
 const supabase=await createClient();
 const {data,error}=await supabase.rpc("request_member_access",{p_slug:slug,p_name:name.trim()});
 if(error||data==="unavailable") redirect(`/convite/${slug}?status=unavailable`);
 redirect(data==="active"||data==="revoked"?"/comunidade":`/comunidade?status=${data==="rejected"?"rejected":"pending"}`);
}
