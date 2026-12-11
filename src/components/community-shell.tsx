import Link from "next/link";
import { House, UserRound } from "lucide-react";
import type { MemberChurch } from "@/lib/member-community";

type Section="home"|"profile";
function CommunityNav({section,mobile,org}:{section:Section;mobile:boolean;org:string}){
 const suffix=`?org=${encodeURIComponent(org)}`;
 return <nav className={mobile?"community-nav-mobile":"community-nav-desktop"} aria-label="Navegação da comunidade">
  <Link href={`/comunidade${suffix}`} aria-current={section==="home"?"page":undefined}><House size={20} aria-hidden="true"/>Início</Link>
  <Link href={`/comunidade/perfil${suffix}`} data-tour-target="profile" aria-current={section==="profile"?"page":undefined}><UserRound size={20} aria-hidden="true"/>Perfil</Link>
 </nav>;
}

export function CommunityShell({church,churches,section,children}:{church:MemberChurch;churches:MemberChurch[];section:Section;children:React.ReactNode}){
 const route=section==="home"?"/comunidade":"/comunidade/perfil";
 return <div className="community-app"><a className="community-skip" href="#conteudo-comunidade">Ir para o conteúdo</a>
  <header className="community-app-header"><div className="community-header-inner"><Link className="community-wordmark" href={`/comunidade?org=${church.organization_id}`}>Salmo23<span> comunidade</span></Link>
   <div className="community-header-actions"><div className="community-active-church" data-tour-target="church"><span>Igreja ativa</span><strong>{church.organization_name}</strong></div>
    {churches.length>1&&<form method="get" action={route} className="community-church-switch"><label htmlFor="community-org">Trocar igreja</label><select id="community-org" name="org" defaultValue={church.organization_id}>{churches.map(item=><option key={item.organization_id} value={item.organization_id}>{item.organization_name}</option>)}</select><button type="submit">Abrir</button></form>}</div>
   <CommunityNav section={section} org={church.organization_id} mobile={false}/></div></header>
  <main className="community-main" id="conteudo-comunidade">{children}</main>
  <CommunityNav section={section} org={church.organization_id} mobile/>
 </div>;
}
