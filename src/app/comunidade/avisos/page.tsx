import Link from "next/link";
import {getMemberCommunityContext} from "@/lib/member-community";
import {getMemberAnnouncements,getMemberUnreadCount} from "@/lib/community-announcements";
import {createClient} from "@/lib/supabase/server";
import {CommunityShell} from "@/components/community-shell";
import {AnnouncementFeedView} from "@/components/member-announcement-view";
export const dynamic="force-dynamic";

export default async function MemberAnnouncements({searchParams}:{searchParams:Promise<{org?:string}>}){
 const {org}=await searchParams,context=await getMemberCommunityContext(org);
 if(context.error||!context.current)return <main className="community-app"><section className="community-state" role="alert"><h1>Avisos indisponíveis</h1><p>Confira seu vínculo e tente novamente.</p><Link href="/comunidade">Voltar à comunidade</Link></section></main>;
 const church=context.current,[announcements,unread]=await Promise.all([getMemberAnnouncements(church.organization_id),getMemberUnreadCount(church.organization_id)]);
 const client=await createClient();
 const reads=announcements.data.length?await client.from("community_announcement_reads").select("announcement_id").eq("organization_id",church.organization_id).in("announcement_id",announcements.data.map(a=>a.id)):{data:[],error:null};
 const seen=new Set((reads.data??[]).map(row=>row.announcement_id));
 return <CommunityShell church={church} churches={context.churches} section="announcements" unreadCount={unread}><AnnouncementFeedView organizationName={church.organization_name} org={church.organization_id} items={announcements.data} seen={seen} error={announcements.error||Boolean(reads.error)}/></CommunityShell>;
}
