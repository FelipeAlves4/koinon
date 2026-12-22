import Link from "next/link";
import {ArrowUpRight, Bell, BookOpen, ChevronRight, HandHeart, Newspaper, UserRound} from "lucide-react";
import type {MemberChurch} from "@/lib/member-community";
import type {MemberAnnouncement} from "@/lib/community-announcements";
import type {ScriptureVerse} from "@/lib/scripture";
import {DailyScriptureCard} from "@/components/daily-scripture-card";
import {greetingFor,longDateFor} from "@/lib/greeting";

function date(value:string){return new Intl.DateTimeFormat("pt-BR",{day:"numeric",month:"long",timeZone:"America/Sao_Paulo"}).format(new Date(value));}

export function CommunityHomeView({church,hasPastoralAccess,recent=[],recentError=false,previewBase,dailyVerse=null,dailyVerseUnavailable=false,scriptureEnabled=false}:{church:MemberChurch;hasPastoralAccess:boolean;recent?:MemberAnnouncement[];recentError?:boolean;previewBase?:string;dailyVerse?:ScriptureVerse|null;dailyVerseUnavailable?:boolean;scriptureEnabled?:boolean}){
 const now=new Date();
 const firstName=church.person_name.trim().split(/\s+/)[0]||"você";
 const suffix=`?org=${encodeURIComponent(church.organization_id)}`;
 const homeLink=(view:string,path:string)=>previewBase?`${previewBase}?view=${view}`:`${path}${suffix}`;
 const detailLink=(id:string)=>previewBase?`${previewBase}?view=detail`:`/comunidade/avisos/${id}${suffix}`;
 const featured=recent.find(item=>item.featured);
 const others=recent.filter(item=>item.id!==featured?.id);
 return <div className="community-home">
  <div className="community-home-layout">
   <div className="community-home-main">
    <header className="community-home-hero" aria-labelledby="community-home-title"><h1 id="community-home-title" data-tour-target="home-title" tabIndex={-1}>{greetingFor(now)}, {firstName}</h1><p className="community-home-date"><time dateTime={now.toISOString()}>{longDateFor(now)}</time><span aria-hidden="true"> · </span><span>{church.organization_name}</span></p></header>
   <DailyScriptureCard verse={dailyVerse} unavailable={dailyVerseUnavailable} orgId={church.organization_id}/>
    <section className="community-home-shortcuts" aria-labelledby="community-shortcuts-title"><div className="community-home-section-heading"><div><span className="community-home-label">Para você</span><h2 id="community-shortcuts-title">Acesse com facilidade</h2></div></div><div className="community-home-shortcut-grid"><Link href={homeLink("announcements","/comunidade/avisos")}><span className="community-home-shortcut-icon"><Newspaper size={21} aria-hidden="true"/></span><span>Avisos</span><ChevronRight size={17} aria-hidden="true"/></Link><Link href={homeLink("notifications","/comunidade/notificacoes")}><span className="community-home-shortcut-icon"><Bell size={21} aria-hidden="true"/></span><span>Notificações</span><ChevronRight size={17} aria-hidden="true"/></Link>{scriptureEnabled&&<Link href={`/comunidade/biblia?org=${encodeURIComponent(church.organization_id)}`}><span className="community-home-shortcut-icon"><BookOpen size={21} aria-hidden="true"/></span><span>Bíblia digital</span><ChevronRight size={17} aria-hidden="true"/></Link>}{!previewBase&&<Link href={`/comunidade/contribuicoes?org=${encodeURIComponent(church.organization_id)}`}><span className="community-home-shortcut-icon"><HandHeart size={21} aria-hidden="true"/></span><span>Contribuições</span><ChevronRight size={17} aria-hidden="true"/></Link>}<Link href={homeLink("profile","/comunidade/perfil")}><span className="community-home-shortcut-icon"><UserRound size={21} aria-hidden="true"/></span><span>Meu perfil</span><ChevronRight size={17} aria-hidden="true"/></Link></div></section>
     {featured&&<section className="community-home-featured" aria-labelledby="community-featured-title"><div className="community-home-section-heading"><div><span className="community-home-label">Da sua igreja</span><h2 id="community-featured-title">Em destaque</h2></div></div><Link href={detailLink(featured.id)} className="community-home-featured-card"><span className="community-home-featured-meta"><span>Comunicado em destaque</span><time dateTime={featured.published_at}>{date(featured.published_at)}</time></span><strong>{featured.title}</strong><span className="community-home-featured-excerpt">{featured.body.slice(0,155)}{featured.body.length>155?"…":""}</span><span className="community-home-featured-action">Ler comunicado <ArrowUpRight size={17} aria-hidden="true"/></span></Link></section>}
   </div>
   <div className="community-home-side"><section className="community-home-recent" aria-labelledby="community-recent"><div className="community-home-section-heading"><div><span className="community-home-label">Fique por dentro</span><h2 id="community-recent">Avisos recentes</h2></div><Link href={homeLink("announcements","/comunidade/avisos")} aria-label="Ver todos os avisos">Ver todos <ArrowUpRight size={16} aria-hidden="true"/></Link></div>{recentError?<div className="community-home-empty" role="alert"><strong>Não foi possível carregar os avisos.</strong><p>Atualize a página para tentar novamente.</p></div>:others.length?<ul className="community-home-recent-list">{others.map(item=><li key={item.id}><Link href={detailLink(item.id)}><time dateTime={item.published_at}>{date(item.published_at)}</time><strong>{item.title}</strong><ChevronRight size={18} aria-hidden="true"/></Link></li>)}</ul>:featured?<p className="community-home-recent-note">Este é o comunicado mais recente da sua igreja.</p>:<div className="community-home-empty" role="status"><span className="community-home-empty-icon"><Newspaper size={22} aria-hidden="true"/></span><strong>Nenhum aviso por enquanto</strong><p>Quando sua igreja publicar um comunicado, ele aparecerá aqui.</p></div>}</section>
    <section className="community-home-help" data-tour-target="help" aria-labelledby="community-help"><span className="community-home-label">Precisa de ajuda?</span><h2 id="community-help">Estamos por perto.</h2><p>Confira a igreja ativa no topo. Para corrigir dados ou esclarecer seu vínculo, fale com a equipe da sua igreja.</p><Link href={homeLink("profile","/comunidade/perfil")}>Abrir meu perfil <ArrowUpRight size={16} aria-hidden="true"/></Link>{hasPastoralAccess&&<Link href="/area">Ir para gestão pastoral <ArrowUpRight size={16} aria-hidden="true"/></Link>}</section>
   </div>
  </div>
 </div>;
}
