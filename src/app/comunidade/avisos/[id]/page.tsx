import Link from "next/link";
import {getMemberCommunityContext} from "@/lib/member-community";
import {getMemberUnreadCount,shortDate} from "@/lib/community-announcements";
import {createClient} from "@/lib/supabase/server";
import {CommunityShell} from "@/components/community-shell";
import {AnnouncementReadTracker} from "@/components/announcement-read-tracker";
export const dynamic="force-dynamic";
export default async function MemberAnnouncementDetail({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{org?:string}>}){
 const [{id},{org}]=await Promise.all([params,searchParams]),context=await getMemberCommunityContext(org);
 if(context.error||!context.current)return <main className="community-app"><section className="community-state" role="alert"><h1>Aviso indisponível</h1><p>Confira seu acesso à comunidade.</p><Link href="/comunidade">Voltar</Link></section></main>;
 const church=context.current,client=await createClient();
 const [item,unread]=await Promise.all([client.from("community_announcements").select("id,title,body,featured,published_at").eq("organization_id",church.organization_id).eq("id",id).eq("status","published").maybeSingle(),getMemberUnreadCount(church.organization_id)]);
 return <CommunityShell church={church} churches={context.churches} section="announcements" unreadCount={unread}><div className="community-editorial"><Link className="community-inline-link" href={`/comunidade/avisos?org=${church.organization_id}`}>← Todos os avisos</Link>
 {item.error?<section className="community-section" role="alert"><h1>Aviso indisponível</h1><p>Não foi possível carregar este aviso. Atualize a página.</p></section>:!item.data?<section className="community-section" role="status"><h1>Aviso não disponível</h1><p>Ele pode ter sido arquivado, encerrado ou não fazer parte da sua audiência.</p></section>:<article><p className="community-kicker">{item.data.featured?"Destaque · ":""}{shortDate(item.data.published_at)}</p><h1 className="community-title">{item.data.title}</h1><div className="community-announcement-body">{item.data.body}</div><AnnouncementReadTracker org={church.organization_id} id={id}/></article>}
 </div></CommunityShell>;
}
