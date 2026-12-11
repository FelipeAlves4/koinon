import Link from "next/link";
import {ArrowLeft,ArrowUpRight,Newspaper} from "lucide-react";
import type {MemberAnnouncement} from "@/lib/community-announcements";

function date(value:string){return new Intl.DateTimeFormat("pt-BR",{day:"numeric",month:"long",year:"numeric",timeZone:"America/Sao_Paulo"}).format(new Date(value));}
type Item=Pick<MemberAnnouncement,"id"|"title"|"body"|"featured"|"published_at">;

export function AnnouncementFeedView({organizationName,org,items,seen,error=false,previewBase}:{organizationName:string;org:string;items:Item[];seen:ReadonlySet<string>;error?:boolean;previewBase?:string}){
 const detailHref=(id:string)=>previewBase?`${previewBase}?view=detail`:`/comunidade/avisos/${id}?org=${org}`;
 return <div className="community-editorial community-feed"><header className="community-page-head"><p className="community-kicker">Sua comunidade</p><h1 className="community-title">Avisos</h1><p className="community-lead">O que {organizationName} compartilhou com você.</p></header>
  {error?<section className="community-state-card" role="alert"><h2>Não foi possível carregar os avisos</h2><p>Atualize a página para tentar novamente.</p></section>:items.length===0?<section className="community-state-card" role="status"><Newspaper size={25} aria-hidden="true"/><h2>Nenhum aviso por enquanto</h2><p>Quando sua igreja publicar um comunicado para você, ele aparecerá aqui.</p></section>:<section className="community-feed-section" aria-labelledby="announcement-feed"><h2 id="announcement-feed">Comunicados <span>{items.length}</span></h2><ul className="community-feed-list">{items.map(item=>{const isNew=!seen.has(item.id);return <li key={item.id}><Link href={detailHref(item.id)} className={`community-feed-card${isNew?" is-new":""}`}><div className="community-feed-meta"><time dateTime={item.published_at}>{date(item.published_at)}</time>{item.featured&&<span className="community-featured-tag">Destaque</span>}{isNew&&<span className="community-new-tag">Novo</span>}</div><strong>{item.title}</strong><p>{item.body.slice(0,170)}{item.body.length>170?"…":""}</p><span className="community-feed-action">Ler aviso <ArrowUpRight size={17} aria-hidden="true"/></span></Link></li>;})}</ul></section>}
 </div>;
}

export function AnnouncementDetailView({item,org,error=false,previewBase,children}:{item:Item|null;org:string;error?:boolean;previewBase?:string;children?:React.ReactNode}){
 const back=previewBase?`${previewBase}?view=announcements`:`/comunidade/avisos?org=${org}`;
 return <div className="community-editorial community-detail"><Link className="community-back-link" href={back}><ArrowLeft size={17} aria-hidden="true"/> Todos os avisos</Link>
  {error?<section className="community-state-card" role="alert"><h1>Aviso indisponível</h1><p>Não foi possível carregar este aviso. Atualize a página.</p></section>:!item?<section className="community-state-card" role="status"><h1>Aviso não disponível</h1><p>Ele pode ter sido arquivado, encerrado ou não fazer parte da sua audiência.</p></section>:<article className="community-detail-article"><div className="community-feed-meta">{item.featured&&<span className="community-featured-tag">Destaque</span>}<time dateTime={item.published_at}>{date(item.published_at)}</time></div><h1>{item.title}</h1><div className="community-announcement-body">{item.body}</div>{children}</article>}
 </div>;
}
