import Link from "next/link";
import {getMemberCommunityContext} from "@/lib/member-community";
import {getMemberUnreadCount} from "@/lib/community-announcements";
import {createClient} from "@/lib/supabase/server";
import {CommunityShell} from "@/components/community-shell";
import {AnnouncementReadTracker} from "@/components/announcement-read-tracker";
import {AnnouncementDetailView} from "@/components/member-announcement-view";
export const dynamic="force-dynamic";

export default async function MemberAnnouncementDetail({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{org?:string}>}){
 const [{id},{org}]=await Promise.all([params,searchParams]),context=await getMemberCommunityContext(org);
 if(context.error||!context.current)return <main className="community-app"><section className="community-state" role="alert"><h1>Aviso indisponível</h1><p>Confira seu acesso à comunidade.</p><Link href="/comunidade">Voltar</Link></section></main>;
 const church=context.current,client=await createClient();
 const [item,unread]=await Promise.all([client.from("community_announcements").select("id,title,body,featured,published_at").eq("organization_id",church.organization_id).eq("id",id).eq("status","published").maybeSingle(),getMemberUnreadCount(church.organization_id)]);
 return <CommunityShell church={church} churches={context.churches} section="announcements" unreadCount={unread}><AnnouncementDetailView item={item.data} org={church.organization_id} error={Boolean(item.error)}>{item.data&&<AnnouncementReadTracker org={church.organization_id} id={id}/>}</AnnouncementDetailView></CommunityShell>;
}
