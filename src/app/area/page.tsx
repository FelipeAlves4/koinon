import Link from "next/link";
import { Brand } from "@/components/brand";
import { requirePilotSession } from "@/lib/pilot-auth";
import { signOut } from "../login/actions";
export const dynamic="force-dynamic";
export default async function AreaPage(){
 const session=await requirePilotSession();
 return <main className="wrap" style={{padding:"48px 0",maxWidth:760}}><Brand/><section className="panel" style={{marginTop:24}}><h1>{session.state==="active"?"Área piloto":session.state==="pending"?"Acesso pendente":"Acesso temporariamente indisponível"}</h1><p className="muted">{session.state==="active"?"Seu vínculo foi validado no banco. Os módulos operacionais reais ainda não estão liberados.":session.state==="pending"?"Sua conta precisa de um vínculo ativo com uma igreja.":"Não foi possível verificar seu vínculo. Nenhum acesso foi concedido."}</p>{session.state==="active"&&<ul>{session.memberships.map(m=><li key={m.organization_id}>Perfil: {m.role}</li>)}</ul>}<form action={signOut}><button className="button button-secondary button-md">Sair</button></form><p style={{marginTop:16}}><Link href="/demo/gestor" className="text-link">Visitar demonstração com dados fictícios</Link></p></section></main>
}
