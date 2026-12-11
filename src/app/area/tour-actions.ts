"use server";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {getSessionUser} from "@/lib/auth/session";
import {managerTourDefinition,MANAGER_TOUR_VERSION} from "@/lib/manager-tours";
import type {MemberTourStatus} from "@/lib/member-tours";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function saveManagerTourState(organizationId:string,status:MemberTourStatus,step:number):Promise<{ok:boolean}>{
 const max=managerTourDefinition(process.env.KOINON_AI_CONNECT_ENABLED==="true").steps.length;
 if(!uuid.test(organizationId)||!["active","completed","skipped"].includes(status)||!Number.isInteger(step)||step<0||step>=max)return {ok:false};
 if(!await getSessionUser())return {ok:false};
 const supabase=await createClient();
 const {error}=await supabase.rpc("save_manager_tour_progress",{
  p_organization_id:organizationId,p_version:MANAGER_TOUR_VERSION,p_status:status,p_step:step,
 });
 return {ok:!error};
}
export async function restartManagerTour(organizationId:string){
 const suffix=uuid.test(organizationId)?`?org=${encodeURIComponent(organizationId)}`:"";
 const result=await saveManagerTourState(organizationId,"active",0);
 if(!result.ok)redirect(`/area${suffix}${suffix?"&":"?"}tour=error`);
 redirect(`/area${suffix}`);
}
