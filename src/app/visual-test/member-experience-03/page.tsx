import Link from "next/link";
import {notFound} from "next/navigation";
import {CommunityShell} from "@/components/community-shell";
import {CommunityHomeView} from "@/components/community-home-view";
import {AnnouncementFeedView,AnnouncementDetailView} from "@/components/member-announcement-view";
import {NotificationCenterView,type MemberNotice} from "@/components/member-notifications-view";
import {MemberProfileView} from "@/components/member-profile-view";
import {MemberProductTour} from "@/components/member-product-tour";
import {MemberSkeleton,type MemberSkeletonVariant} from "@/components/member-skeleton";
import {MemberSplash} from "@/components/member-splash";
import {AreaShellClient} from "@/components/area-shell-client";
import {AreaQuickActions} from "@/components/area-dashboard";
import {managerTourDefinition} from "@/lib/manager-tours";
import {AnnouncementEditorFields} from "@/components/announcement-editor-fields";
import {AnnouncementPreviewContent} from "@/components/announcement-preview-content";
import type {MemberChurch} from "@/lib/member-community";
import "../../comunidade/community-app.css";
import "../../comunidade/community-experience.css";
import "../../area/avisos/announcements.css";
import "../../area/dashboard.css";

const base="/visual-test/member-experience-03";
const church:MemberChurch={organization_id:"11111111-1111-4111-8111-111111111111",organization_name:"Comunidade Alfa Sintética",person_name:"Ana Sintética"};
const notice={id:"synthetic-notice",title:"Encontro da comunidade neste sábado",body:"Nossa comunidade se reúne neste sábado para um tempo de convivência e oração.\n\nConfira os detalhes com a equipe da sua igreja antes de sair de casa.",featured:true,published_at:"2026-12-11T12:00:00Z",created_at:"2026-12-11T12:00:00Z"};
const dailyVerse={bookId:66,book:"Livro sintético",chapter:1,verse:1,text:"Texto de demonstração sintético; não é um versículo bíblico.",translation:"fixture",translationName:"Fixture sintética",attributionText:"Crédito de demonstração sintético.",attributionUrl:"https://example.invalid/licenca"};
const notification:MemberNotice={id:"synthetic-event",announcement_id:notice.id,title:notice.title,available:true,created_at:notice.published_at,is_read:false};
const pastoralNotice={...notice,status:"published",audience:"all",visible_from:null,visible_until:null};
const href=(view:string)=>`${base}?view=${view}`;
const note=<p className="member-preview-note">Prévia local com dados sintéticos · ações e vínculos não são gravados aqui.</p>;

function ManagerPreview({view}:{view:string}){
 return <AreaShellClient module="avisos" organization={{id:church.organization_id,name:church.organization_name}} organizations={[{id:church.organization_id,name:church.organization_name}]} userEmail="gestor@exemplo.invalid" canAdminister canManageMembers>
  <div className="announcement-manager">{note}<nav aria-label="Telas da prévia"><Link href={href("manager")}>Editor</Link> · <Link href={href("manager-preview")}>Prévia e publicação</Link> · <Link href={href("home")}>Ver como membro</Link></nav>
   {view==="manager"?<><header><h2>Avisos da comunidade</h2><p>Escreva para os membros da igreja. Nada é publicado antes de você revisar. Não coloque informações particulares de ninguém.</p></header>
    <section className="platform-card"><h3>Editar aviso</h3><div className="announcement-form"><AnnouncementEditorFields editing={pastoralNotice} congregations={[{id:"synthetic-congregation",name:"Congregação Central"}]} selectedIds={new Set()}/><div className="announcement-actions"><Link className="button button-primary button-md" href={href("manager-preview")}>Ver prévia</Link></div></div></section>
    <section className="platform-card"><h3>Avisos criados</h3><ul className="announcement-manager-list"><li><div><strong>{notice.title}</strong><small>Publicado · Destaque</small></div><Link href={href("manager-preview")}>Abrir</Link></li></ul></section></>
    :<><AnnouncementPreviewContent item={pastoralNotice} audienceCount={0} readCount={1}/><div className="announcement-actions"><Link className="button button-secondary button-md" href={href("manager")}>Editar</Link><Link className="button button-primary button-md" href={href("announcements")}>Ver publicação como membro</Link></div></>}
  </div>
 </AreaShellClient>;
}
export default async function MemberExperience03Preview({searchParams}:{searchParams:Promise<{view?:string}>}){
 if(process.env.NODE_ENV!=="development")notFound();
 const {view="home"}=await searchParams;
 if(view==="splash")return <MemberSplash preview/>;
 if(view.startsWith("skeleton-")){const variant=view.slice(9) as MemberSkeletonVariant;return <MemberSkeleton variant={(["home","announcements","detail","notifications","profile"] as string[]).includes(variant)?variant:"home"}/>;}
 if(view==="manager"||view==="manager-preview")return <ManagerPreview view={view}/>;
 if(view==="manager-tour")return <AreaShellClient module="visao-geral" organization={{id:church.organization_id,name:church.organization_name}} organizations={[{id:church.organization_id,name:church.organization_name}]} userEmail="gestor@exemplo.invalid" canAdminister={false} canManageMembers>
  <div className="work-dashboard"><p className="member-preview-note">Prévia local com dados sintéticos. Os links mostram destinos reais; o progresso do tutorial não é salvo aqui.</p><section className="work-intro"><div><span className="work-eyebrow">CENTRAL DE TRABALHO</span><h2>O que precisa de atenção</h2><p>Conheça os acessos disponíveis para a gestão da comunidade.</p></div></section><AreaQuickActions organizationId={church.organization_id} connectEnabled={false}/></div>
  <MemberProductTour progress={null} preview tour={managerTourDefinition(false)} managerOrganizationId={church.organization_id}/>
 </AreaShellClient>;
 const section=view==="announcements"||view==="detail"?"announcements":view.startsWith("notifications")?"notifications":view==="profile"?"profile":"home";
 return <CommunityShell church={church} churches={[church]} section={section} unreadCount={view==="notifications-read"?0:2} previewBase={base}><div className={view==="home"||view==="tour"?"community-preview-home":"community-preview-inner"}>{note}
  {view==="home"||view==="tour"||view==="scripture-error"||view==="scripture-unavailable"?<><CommunityHomeView church={church} hasPastoralAccess={false} recent={[notice]} previewBase={base} dailyVerse={view==="home"||view==="tour"?dailyVerse:null} dailyVerseUnavailable={view==="scripture-error"}/>{view==="tour"&&<MemberProductTour progress={null} preview/>}</>
   :view==="announcements"?<AnnouncementFeedView organizationName={church.organization_name} org={church.organization_id} items={[notice]} seen={new Set()} previewBase={base}/>
   :view==="detail"?<AnnouncementDetailView item={notice} org={church.organization_id} previewBase={base}/>
   :view==="notifications"?<NotificationCenterView organizationName={church.organization_name} org={church.organization_id} notices={[notification]} previewBase={base}/>
   :view==="notifications-read"?<NotificationCenterView organizationName={church.organization_name} org={church.organization_id} notices={[{...notification,is_read:true}]} previewBase={base} status="ok"/>
   :<MemberProfileView church={church} churches={[church]} email="ana@exemplo.invalid" previewBase={base}/>}
 </div></CommunityShell>;
}
