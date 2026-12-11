import Link from "next/link";
import { Bell, House, Newspaper, UserRound } from "lucide-react";
import type { MemberChurch } from "@/lib/member-community";

type Section="home"|"announcements"|"notifications"|"profile";
function CommunityNav({section,mobile,org}:{section:Section;mobile:boolean;org:string}){
 const suffix=`?org=${encodeURIComponent(org)}`;
 return <nav className={mobile?"community-nav-mobile":"community-nav-desktop"} aria-label="Navegação da comunidade">
  <Link href={`/comunidade${suffix}`} aria-current={section==="home"?"page":undefined}><House size={20} aria-hidden="true"/>Início</Link>
  <Link href={`/comunidade/avisos${suffix}`} aria-current={section==="announcements"?"page":undefined}><Newspaper size={20} aria-hidden="true"/>Avisos</Link>
  <Link href={`/comunidade/perfil${suffix}`} data-tour-target="profile" aria-current={section==="profile"?"page":undefined}><UserRound size={20} aria-hidden="true"/>Perfil</Link>
 </nav>;
}

export function CommunityShell({church,churches,section,children,unreadCount=0,previewBase}:{church:MemberChurch;churches:MemberChurch[];section:Section;children:React.ReactNode;unreadCount?:number|null;previewBase?:string}){
 const route=section==="home"?"/comunidade":section==="announcements"?"/comunidade/avisos":section==="notifications"?"/comunidade/notificacoes":"/comunidade/perfil";
 return <div className="community-app"><a className="community-skip" href="#conteudo-comunidade">Ir para o conteúdo</a>
  <header className="community-app-header"><div className="community-header-inner"><Link className="community-wordmark" href={previewBase?`${previewBase}?view=home`:`/comunidade?org=${church.organization_id}`}>Salmo23<span> comunidade</span></Link>
   <div className="community-header-actions"><div className="community-active-church" data-tour-target="church"><span>Igreja ativa</span><strong>{church.organization_name}</strong></div>
    {churches.length>1&&<form method="get" action={route} className="community-church-switch"><label htmlFor="community-org">Trocar igreja</label><select id="community-org" name="org" defaultValue={church.organization_id}>{churches.map(item=><option key={item.organization_id} value={item.organization_id}>{item.organization_name}</option>)}</select><button type="submit">Abrir</button></form>}</div>
   <Link className="community-bell" href={previewBase?`${previewBase}?view=notifications`:`/comunidade/notificacoes?org=${church.organization_id}`} aria-current={section==="notifications"?"page":undefined} aria-label={unreadCount?`Notificações, ${unreadCount} não lidas`:"Notificações"}><Bell size={21} aria-hidden="true"/>{Boolean(unreadCount)&&<span aria-hidden="true">{Number(unreadCount)>99?"99+":unreadCount}</span>}</Link>
   {previewBase?<PreviewNav section={section} base={previewBase} mobile={false}/>:<CommunityNav section={section} org={church.organization_id} mobile={false}/>}</div></header>
  <main className="community-main" id="conteudo-comunidade">{children}</main>
  {previewBase?<PreviewNav section={section} base={previewBase} mobile/>:<CommunityNav section={section} org={church.organization_id} mobile/>}
 </div>;
}

function PreviewNav({section,base,mobile}:{section:Section;base:string;mobile:boolean}){
 return <nav className={mobile?"community-nav-mobile":"community-nav-desktop"} aria-label="Navegação da comunidade"><Link href={`${base}?view=home`} aria-current={section==="home"?"page":undefined}><House size={20} aria-hidden="true"/>Início</Link><Link href={`${base}?view=announcements`} aria-current={section==="announcements"?"page":undefined}><Newspaper size={20} aria-hidden="true"/>Avisos</Link><Link href={`${base}?view=profile`} aria-current={section==="profile"?"page":undefined}><UserRound size={20} aria-hidden="true"/>Perfil</Link></nav>;
}
