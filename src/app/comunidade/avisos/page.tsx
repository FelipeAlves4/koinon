import Link from "next/link";
import {getMemberCommunityContext} from "@/lib/member-community";
import {getMemberAnnouncements,getMemberUnreadCount,shortDate} from "@/lib/community-announcements";
import {createClient} from "@/lib/supabase/server";
import {CommunityShell} from "@/components/community-shell";
export const dynamic="force-dynamic";
export default async function MemberAnnouncements({searchParams}:{searchParams:Promise<{org?:string}>}){
 const {org}=await searchParams,context=await getMemberCommunityContext(org);
 if(context.error||!context.current)return <main className="community-app"><section className="community-state" role="alert"><h1>Avisos indisponíveis</h1><p>Confira seu vínculo e tente novamente.</p><Link href="/comunidade">Voltar à comunidade</Link></section></main>;
 const church=context.current,[announcements,unread]=await Promise.all([getMemberAnnouncements(church.organization_id),getMemberUnreadCount(church.organization_id)]);
 const client=await createClient();
 const reads=announcements.data.length?await client.from("community_announcement_reads").select("announcement_id").eq("organization_id",church.organization_id).in("announcement_id",announcements.data.map(a=>a.id)):{data:[],error:null};
 const seen=new Set((reads.data??[]).map(row=>row.announcement_id));
 return <CommunityShell church={church} churches={context.churches} section="announcements" unreadCount={unread}><div className="community-editorial"><p className="community-kicker">Sua comunidade</p><h1 className="community-title">Avisos</h1><p className="community-lead">Comunicados publicados por {church.organization_name}.</p>
 {announcements.error||reads.error?<section className="community-section" role="alert"><h2>Não foi possível carregar os avisos</h2><p>Atualize a página para tentar novamente.</p></section>:announcements.data.length===0?<section className="community-section" role="status"><h2>Nenhum aviso por enquanto</h2><p>Quando sua igreja publicar um comunicado para você, ele aparecerá aqui.</p></section>:<><section className="community-section" aria-labelledby="announcement-feed"><h2 id="announcement-feed">Comunicados</h2><ul className="community-announcement-list">{announcements.data.map(a=><li key={a.id}><Link href={`/comunidade/avisos/${a.id}?org=${church.organization_id}`}><span className="community-announcement-meta">{a.featured?"Destaque · ":""}{shortDate(a.published_at)}{!seen.has(a.id)?" · Novo":""}</span><strong>{a.title}</strong><span>{a.body.slice(0,170)}{a.body.length>170?"…":""}</span></Link></li>)}</ul></section></>}
 </div></CommunityShell>;
}
