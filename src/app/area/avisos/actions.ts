"use server";
import {redirect} from "next/navigation";
import {z} from "zod";
import {getSessionUser} from "@/lib/auth/session";
import {createClient} from "@/lib/supabase/server";
import {announcementLocalInputToUtc} from "@/lib/announcement-datetime";

const uuid=z.uuid();
function date(value:FormDataEntryValue|null){
 if(typeof value!=="string"||!value)return null;
 return announcementLocalInputToUtc(value);
}
function validOrg(value:FormDataEntryValue|null):string{
 if(typeof value!=="string"||!uuid.safeParse(value).success)redirect("/area/avisos?status=invalid");
 return value;
}
async function call(name:string,args:Record<string,unknown>,org:string,id?:string){
 if(!await getSessionUser())redirect("/login?error=session");
 const client=await createClient();
 const {data,error}=await client.rpc(name,args);
 if(error)redirect(`/area/avisos${id?`/${id}`:""}?org=${org}&status=error`);
 return data;
}
export async function saveAnnouncement(form:FormData){
 const org=validOrg(form.get("org")),rawId=form.get("id"),id=typeof rawId==="string"&&uuid.safeParse(rawId).success?rawId:null;
 const title=form.get("title"),body=form.get("body"),audience=form.get("audience"),featured=form.get("featured")==="on";
 const selected=form.getAll("congregation").filter((x):x is string=>typeof x==="string"&&uuid.safeParse(x).success);
 if(typeof title!=="string"||typeof body!=="string"||!(["all","congregations"] as unknown[]).includes(audience)
  ||(audience==="congregations"&&selected.length===0))redirect(`/area/avisos?org=${org}&status=invalid`);
 const from=form.get("visible_from"),until=form.get("visible_until");
 if((from&&!date(from))||(until&&!date(until)))redirect(`/area/avisos?org=${org}&status=invalid`);
 const saved=await call("save_community_announcement",{p_organization_id:org,p_id:id,p_title:title,
  p_body:body,p_audience:audience,p_congregation_ids:selected,p_visible_from:date(from),
  p_visible_until:date(until),p_featured:featured},org,id??undefined);
 redirect(`/area/avisos/${saved}?org=${org}&status=saved`);
}
export async function publishAnnouncement(form:FormData){
 const org=validOrg(form.get("org")),id=form.get("id");
 if(typeof id!=="string"||!uuid.safeParse(id).success)redirect(`/area/avisos?org=${org}&status=invalid`);
 await call("publish_community_announcement",{p_organization_id:org,p_id:id},org,id);
 redirect(`/area/avisos/${id}?org=${org}&status=published`);
}
export async function archiveAnnouncement(form:FormData){
 const org=validOrg(form.get("org")),id=form.get("id");
 if(typeof id!=="string"||!uuid.safeParse(id).success)redirect(`/area/avisos?org=${org}&status=invalid`);
 await call("archive_community_announcement",{p_organization_id:org,p_id:id},org,id);
 redirect(`/area/avisos/${id}?org=${org}&status=archived`);
}
