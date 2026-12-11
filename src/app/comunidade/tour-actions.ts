"use server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { MEMBER_WELCOME_TOUR,type MemberTourStatus } from "@/lib/member-tours";

export async function saveMemberTourState(status:MemberTourStatus,step:number):Promise<{ok:boolean}>{
 if(!["active","completed","skipped"].includes(status)||!Number.isInteger(step)||step<0||step>=MEMBER_WELCOME_TOUR.steps.length)return {ok:false};
 if(!await getSessionUser())return {ok:false};
 const supabase=await createClient();
 const {error}=await supabase.rpc("save_member_tour_progress",{
  p_tour_id:MEMBER_WELCOME_TOUR.id,p_version:MEMBER_WELCOME_TOUR.version,p_status:status,p_step:step,
 });
 return {ok:!error};
}

export async function restartMemberTour(form:FormData){
 const org=form.get("org");
 const result=await saveMemberTourState("active",0);
 const suffix=typeof org==="string"&&/^[a-f0-9-]{36}$/i.test(org)?`?org=${encodeURIComponent(org)}`:"";
 if(!result.ok)redirect(`/comunidade/perfil${suffix?`${suffix}&`:'?'}tour=error`);
 redirect(`/comunidade${suffix}`);
}
