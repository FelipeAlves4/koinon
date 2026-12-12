"use server";
import {redirect} from "next/navigation";
import {z} from "zod";
import {getMemberCommunityContext} from "@/lib/member-community";
import {createClient} from "@/lib/supabase/server";

const uuid=z.uuid();
export async function markAnnouncementRead(org:string,id:string):Promise<{ok:boolean}>{
 if(!uuid.safeParse(org).success||!uuid.safeParse(id).success)return {ok:false};
 const context=await getMemberCommunityContext(org);
 if(!context.current)return {ok:false};
 const client=await createClient();
 const {error}=await client.rpc("mark_community_announcement_read",{p_organization_id:org,p_id:id});
 return {ok:!error};
}
async function notificationAction(form:FormData,name:string){
 const org=form.get("org"),id=form.get("id");
 if(typeof org!=="string"||!uuid.safeParse(org).success)redirect("/comunidade/notificacoes?status=error");
 const context=await getMemberCommunityContext(org);
 if(!context.current)redirect("/comunidade");
 if(name==="mark_community_notification_read"&&(typeof id!=="string"||!uuid.safeParse(id).success))redirect(`/comunidade/notificacoes?org=${org}&status=error`);
 const client=await createClient();
 const {error}=await client.rpc(name,name==="mark_community_notification_read"?{p_organization_id:org,p_id:id}:{p_organization_id:org});
 redirect(`/comunidade/notificacoes?org=${org}${error?"&status=error":"&status=ok"}`);
}
export async function markNotificationRead(form:FormData){await notificationAction(form,"mark_community_notification_read");}
export async function markAllNotificationsRead(form:FormData){await notificationAction(form,"mark_all_community_notifications_read");}
