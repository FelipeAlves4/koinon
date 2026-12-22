import Link from "next/link";
import {Bell, BookOpen, HandHeart, House, Newspaper, UserRound} from "lucide-react";
import type {MemberChurch} from "@/lib/member-community";
import {Brand} from "@/components/brand";
import {MemberSplash} from "@/components/member-splash";
import {dailyScriptureEnabled} from "@/lib/scripture";

type Section="home"|"announcements"|"notifications"|"profile"|"bible"|"contributions";
const previewView={home:"home",announcements:"announcements",profile:"profile",bible:"scripture",contributions:"home"} as const;

function CommunityNav({section,mobile,org,previewBase}:{section:Section;mobile:boolean;org:string;previewBase?:string}){
 const suffix=`?org=${encodeURIComponent(org)}`;
 const items=[
  {key:"home",label:"Início",Icon:House,path:"/comunidade"},
  {key:"announcements",label:"Avisos",Icon:Newspaper,path:"/comunidade/avisos"},
  ...(!previewBase&&!mobile?[{key:"contributions" as const,label:"Contribuições",Icon:HandHeart,path:"/comunidade/contribuicoes"}]:[]),
  ...(dailyScriptureEnabled()?[{key:"bible" as const,label:"Bíblia",Icon:BookOpen,path:"/comunidade/biblia"}]:[]),
  {key:"profile",label:"Perfil",Icon:UserRound,path:"/comunidade/perfil"},
 ] as const;
 return <nav className={mobile?"community-nav-mobile":"community-nav-desktop"} aria-label="Navegação da comunidade">{items.map(({key,label,Icon,path})=><Link key={key} href={previewBase?`${previewBase}?view=${previewView[key]}`:`${path}${suffix}`} data-tour-target={key==="profile"?"profile":undefined} aria-current={section===key?"page":undefined}><Icon size={20} strokeWidth={section===key?2.4:1.9} aria-hidden="true"/><span>{label}</span></Link>)}</nav>;
}

export function CommunityShell({church,churches,section,children,unreadCount=0,previewBase}:{church:MemberChurch;churches:MemberChurch[];section:Section;children:React.ReactNode;unreadCount?:number|null;previewBase?:string}){
 const route=section==="home"?"/comunidade":section==="announcements"?"/comunidade/avisos":section==="notifications"?"/comunidade/notificacoes":section==="bible"?"/comunidade/biblia":section==="contributions"?"/comunidade/contribuicoes":"/comunidade/perfil";
 const initials=church.organization_name.split(/\s+/).filter(Boolean).slice(0,2).map(word=>word[0]?.toLocaleUpperCase("pt-BR")).join("")||"S";
 const homeHref=previewBase?`${previewBase}?view=home`:`/comunidade?org=${church.organization_id}`;
 const notificationsHref=previewBase?`${previewBase}?view=notifications`:`/comunidade/notificacoes?org=${church.organization_id}`;
 return <div className="community-app">{!previewBase&&<MemberSplash/>}<a className="community-skip" href="#conteudo-comunidade">Ir para o conteúdo</a>
  <header className="community-app-header"><div className="community-header-inner">
   <Link className="community-wordmark" href={homeHref} ><Brand/><span className="community-wordmark-suffix">comunidade</span><span className="sr-only">, início</span></Link>
   <div className="community-header-actions"><div className="community-active-church" data-tour-target="church"><span className="community-church-avatar" aria-hidden="true">{initials}</span><span className="community-church-copy"><span>Igreja ativa</span><strong>{church.organization_name}</strong></span></div>
    {churches.length>1&&<form method="get" action={route} className="community-church-switch"><label htmlFor="community-org">Trocar igreja</label><select id="community-org" name="org" defaultValue={church.organization_id}>{churches.map(item=><option key={item.organization_id} value={item.organization_id}>{item.organization_name}</option>)}</select><button type="submit">Abrir</button></form>}</div>
   <Link className="community-bell" href={notificationsHref} aria-current={section==="notifications"?"page":undefined} aria-label={unreadCount?`Notificações, ${unreadCount} não lidas`:"Notificações"}><Bell size={21} strokeWidth={2} aria-hidden="true"/>{Boolean(unreadCount)&&<span aria-hidden="true">{Number(unreadCount)>99?"99+":unreadCount}</span>}</Link>
   <CommunityNav section={section} org={church.organization_id} previewBase={previewBase} mobile={false}/>
  </div></header>
  <main className="community-main" id="conteudo-comunidade">{children}</main>
  <CommunityNav section={section} org={church.organization_id} previewBase={previewBase} mobile/>
 </div>;
}
