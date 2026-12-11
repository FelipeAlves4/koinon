import Link from "next/link";
import {getMemberCommunityContext} from "@/lib/member-community";
import {getMemberUnreadCount} from "@/lib/community-announcements";
import {createClient} from "@/lib/supabase/server";
import {CommunityShell} from "@/components/community-shell";
import {NotificationCenterView,type MemberNotice} from "@/components/member-notifications-view";
export const dynamic="force-dynamic";

export default async function Notifications({searchParams}:{searchParams:Promise<{org?:string;before?:string;id?:string;status?:string}>}){
 const {org,before,id,status}=await searchParams,context=await getMemberCommunityContext(org);
 if(context.error||!context.current)return <main className="community-app"><section className="community-state" role="alert"><h1>Notificações indisponíveis</h1><p>Confira seu acesso à comunidade.</p><Link href="/comunidade">Voltar</Link></section></main>;
 const church=context.current,client=await createClient(),cursor=before&&id&&Number.isFinite(Date.parse(before))?before:null;
 const [listed,unread]=await Promise.all([client.rpc("list_community_notifications",{p_organization_id:church.organization_id,p_before_at:cursor,p_before_id:cursor?id:null,p_limit:21}),getMemberUnreadCount(church.organization_id)]);
 const notices=((listed.data??[]) as MemberNotice[]).slice(0,20),more=(listed.data??[]).length>20,last=notices.at(-1);
 return <CommunityShell church={church} churches={context.churches} section="notifications" unreadCount={unread}><NotificationCenterView organizationName={church.organization_name} org={church.organization_id} notices={notices} more={more} last={last} error={Boolean(listed.error)} status={status}/></CommunityShell>;
}
