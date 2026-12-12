"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";
import { NEEDS_CONGREGATION } from "@/lib/congregations";

const id=z.uuid();
async function call(name:string,args:Record<string,unknown>,org:string){
 if(!await getSessionUser())redirect("/login?error=session");
 const s=await createClient();const {error}=await s.rpc(name,args);
 if(error)redirect(`/area/membros?org=${org}&status=${/active congregation required/i.test(error.message)?NEEDS_CONGREGATION:"error"}`);
 redirect(`/area/membros?org=${org}&status=ok`);
}
export async function createInvite(form:FormData){
 const org=form.get("org");if(typeof org!=="string"||!id.safeParse(org).success)redirect("/area/membros?status=invalid");
 await call("create_member_invite",{p_organization_id:org,p_expires_at:new Date(Date.now()+7*86400000).toISOString()},org);
}
export async function revokeInvite(form:FormData){
 const org=form.get("org"),invite=form.get("invite");
 if(typeof org!=="string"||typeof invite!=="string"||!id.safeParse(org).success||!id.safeParse(invite).success)redirect("/area/membros?status=invalid");
 await call("revoke_member_invite",{p_organization_id:org,p_invite_id:invite},org);
}
export async function reviewRequest(form:FormData){
 const org=form.get("org"),request=form.get("request"),decision=form.get("decision"),method=form.get("method"),person=form.get("person"),congregation=form.get("congregation");
 if(typeof org!=="string"||typeof request!=="string"||!id.safeParse(org).success||!id.safeParse(request).success
  ||(decision!=="approved"&&decision!=="rejected")||
  (decision==="approved"&&((method!=="in_person"&&method!=="document_checked")
   ||(typeof person==="string"&&person!==""&&!id.safeParse(person).success)
   ||(typeof congregation==="string"&&congregation!==""&&!id.safeParse(congregation).success))))
  redirect("/area/membros?status=invalid");
 if(decision==="approved"&&!(typeof person==="string"&&person)&&!(typeof congregation==="string"&&congregation))redirect(`/area/membros?org=${org}&status=${NEEDS_CONGREGATION}`);
 await call("review_member_access",{p_request_id:request,p_decision:decision,p_verification_method:decision==="approved"?method:null,p_person_id:decision==="approved"&&person?person:null,p_congregation_id:decision==="approved"&&congregation?congregation:null},org);
}
export async function revokeAccess(form:FormData){
 const org=form.get("org"),identity=form.get("identity");
 if(typeof org!=="string"||typeof identity!=="string"||!id.safeParse(org).success||!id.safeParse(identity).success)redirect("/area/membros?status=invalid");
 await call("revoke_member_access",{p_organization_id:org,p_identity_id:identity},org);
}
export async function reactivateAccess(form:FormData){
 const org=form.get("org"),identity=form.get("identity");
 if(typeof org!=="string"||typeof identity!=="string"||!id.safeParse(org).success||!id.safeParse(identity).success)redirect("/area/membros?status=invalid");
 await call("reactivate_member_access",{p_organization_id:org,p_identity_id:identity},org);
}
