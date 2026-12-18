import { redirect } from "next/navigation";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { AreaShell } from "@/components/area-shell";
import { MembersView, type Invite, type AccessRequest as Request, type Access } from "@/components/members-view";
import { publicOrigin } from "@/lib/signup-links";
import "./members.css";
export const dynamic="force-dynamic";
type Person={id:string;name:string};
type Church={id:string;name:string};
export default async function MemberManagement({searchParams}:{searchParams:Promise<{org?:string;status?:string;q?:string}>}){
 const {org,status,q}=await searchParams;
 const context=await getAreaContext(org);
 if(!context||!context.memberships.some(m=>m.organization_id===context.organization.id&&m.role==="gestor"))redirect("/area?notice=access");
 const s=await createClient(),organizationId=context.organization.id;
 const [invites,requests,churches,accesses,revoked]=await Promise.all([
  s.from("member_invites").select("id,slug,expires_at,revoked_at").eq("organization_id",organizationId).order("created_at",{ascending:false}).limit(20),
  s.from("member_access_requests").select("id,identity_id,requested_name,created_at").eq("organization_id",organizationId).eq("status","pending").order("created_at").limit(40),
  s.from("congregations").select("id,name").eq("organization_id",organizationId).eq("active",true).order("name"),
  s.from("member_access").select("identity_id,person_id,revoked_at").eq("organization_id",organizationId).is("revoked_at",null).limit(50),
  s.from("member_access").select("identity_id,person_id,revoked_at").eq("organization_id",organizationId).not("revoked_at","is",null).order("revoked_at",{ascending:false}).limit(50)
 ]);
 const search=(q??"").trim().slice(0,80);
 const people=search?await s.from("people").select("id,name").eq("organization_id",organizationId).neq("status","arquivado").ilike("name",`%${search.replace(/[%_\\]/g,"\\$&")}%`).order("name").limit(30):{data:[] as Person[],error:null};
 const failed=[invites,requests,churches,accesses,revoked,people].some(result=>result.error);
 const access=[...((accesses.data??[]) as Access[]),...((revoked.data??[]) as Access[])];
 const named=access.length?await s.from("people").select("id,name").eq("organization_id",organizationId).in("id",access.map(a=>a.person_id)):{data:[] as Person[]};
 return <AreaShell context={context} module="membros"><MembersView organizationId={organizationId} status={status} search={search} origin={publicOrigin()} failed={failed} churchesError={Boolean(churches.error)}
  invites={(invites.data??[]) as Invite[]} requests={(requests.data??[]) as Request[]} churches={(churches.data??[]) as Church[]} people={(people.data??[]) as Person[]}
  accesses={(accesses.data??[]) as Access[]} revoked={(revoked.data??[]) as Access[]} names={new Map(((named.data??[]) as Person[]).map(p=>[p.id,p.name]))}/></AreaShell>;
}
