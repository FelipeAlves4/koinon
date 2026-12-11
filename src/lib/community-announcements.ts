import "server-only";
import {createClient} from "@/lib/supabase/server";
export type MemberAnnouncement={id:string;title:string;body:string;featured:boolean;published_at:string;created_at:string};
export async function getMemberAnnouncements(org:string,limit=30){
 const client=await createClient();
 const result=await client.from("community_announcements")
  .select("id,title,body,featured,published_at,created_at")
  .eq("organization_id",org).eq("status","published")
  .order("featured",{ascending:false}).order("published_at",{ascending:false}).limit(limit);
 return {data:(result.data??[]) as MemberAnnouncement[],error:Boolean(result.error)};
}
export async function getMemberUnreadCount(org:string){
 const client=await createClient();
 const {data,error}=await client.rpc("community_unread_notification_count",{p_organization_id:org});
 return error?null:Number(data??0);
}
export function shortDate(value:string){return new Intl.DateTimeFormat("pt-BR",{dateStyle:"medium",timeZone:"America/Sao_Paulo"}).format(new Date(value));}
