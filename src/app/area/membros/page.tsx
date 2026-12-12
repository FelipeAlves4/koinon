import Link from "next/link";
import { redirect } from "next/navigation";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { AreaShell } from "@/components/area-shell";
import { SignupQr } from "@/components/signup-qr";
import { publicOrigin } from "@/lib/signup-links";
import { NEEDS_CONGREGATION, NEEDS_CONGREGATION_MESSAGE } from "@/lib/congregations";
import { createInvite,revokeInvite,reviewRequest,revokeAccess } from "./actions";
import "./members.css";
export const dynamic="force-dynamic";
type Invite={id:string;slug:string;expires_at:string;revoked_at:string|null};
type Request={id:string;identity_id:string;requested_name:string;created_at:string};
type Person={id:string;name:string};
type Church={id:string;name:string};
type Access={identity_id:string;person_id:string;revoked_at:string|null};
export default async function MemberManagement({searchParams}:{searchParams:Promise<{org?:string;status?:string;q?:string}>}){
 const {org,status,q}=await searchParams;
 const context=await getAreaContext(org);
 if(!context||!context.memberships.some(m=>m.organization_id===context.organization.id&&m.role==="gestor"))redirect("/area?notice=access");
 const s=await createClient(),organizationId=context.organization.id;
 const [invites,requests,churches,accesses]=await Promise.all([
  s.from("member_invites").select("id,slug,expires_at,revoked_at").eq("organization_id",organizationId).order("created_at",{ascending:false}).limit(20),
  s.from("member_access_requests").select("id,identity_id,requested_name,created_at").eq("organization_id",organizationId).eq("status","pending").order("created_at").limit(40),
  s.from("congregations").select("id,name").eq("organization_id",organizationId).eq("active",true).order("name"),
  s.from("member_access").select("identity_id,person_id,revoked_at").eq("organization_id",organizationId).is("revoked_at",null).limit(50)
 ]);
 const search=(q??"").trim().slice(0,80);
 const people=search?await s.from("people").select("id,name").eq("organization_id",organizationId).neq("status","arquivado").ilike("name",`%${search.replace(/[%_\\]/g,"\\$&")}%`).order("name").limit(30):{data:[] as Person[],error:null};
 const failed=[invites,requests,churches,accesses,people].some(result=>result.error);
 const base=`/area/membros?org=${organizationId}`;
 const latestActive=((invites.data??[]) as Invite[]).find(i=>!i.revoked_at&&new Date(i.expires_at)>new Date());
 const origin=publicOrigin();
 return <AreaShell context={context} module="membros"><div style={{display:"grid",gap:24}}><header><h2>Acessos de membros</h2><p>Convites por igreja e aprovação após verificação presencial ou documental. A conta não é vinculada automaticamente a Pessoas.</p><p><Link href={`/area/congregacoes?org=${organizationId}`}>Congregações da igreja</Link></p></header>
 {status==="error"&&<p role="alert">Não foi possível concluir a ação. Verifique os dados e tente novamente.</p>}{status==="invalid"&&<p role="alert">Dados inválidos. Atualize a página e tente novamente.</p>}{status==="ok"&&<p role="status">Alteração confirmada.</p>}{status===NEEDS_CONGREGATION&&<p role="alert">{NEEDS_CONGREGATION_MESSAGE} <Link href={`/area/congregacoes?org=${organizationId}`}>{(churches.data??[]).length?"Escolha uma na lista da solicitação ou gerencie as congregações.":"Cadastre a primeira congregação."}</Link></p>}{failed&&<p role="alert">Não foi possível carregar todos os acessos. Atualize a página.</p>}
 <section className="platform-card"><h3>Convites</h3><form action={createInvite}><input type="hidden" name="org" value={organizationId}/><button className="button button-primary button-md" disabled={failed}>Criar convite válido por 7 dias</button></form><ul>{((invites.data??[]) as Invite[]).map(i=><li key={i.id}><span>{i.revoked_at?"Revogado":new Date(i.expires_at)<=new Date()?"Expirado":"Ativo"} · {new Intl.DateTimeFormat("pt-BR",{dateStyle:"short"}).format(new Date(i.expires_at))}</span> {i.revoked_at?null:<><code>{origin?`${origin}/convite/${i.slug}`:`/convite/${i.slug}`}</code> <form action={revokeInvite} style={{display:"inline"}}><input type="hidden" name="org" value={organizationId}/><input type="hidden" name="invite" value={i.id}/><button className="button button-secondary button-sm">Revogar</button></form></>}</li>)}</ul>{!invites.data?.length&&<p>Nenhum convite criado.</p>}{latestActive&&origin?<><p>QR Code do convite ativo mais recente:</p><SignupQr url={`${origin}/convite/${latestActive.slug}`} title="da comunidade"/></>:latestActive?<p>Configure a origem pública da aplicação para gerar um QR Code com endereço completo.</p>:null}</section>
 <section className="platform-card"><h3>Solicitações pendentes</h3>{!churches.error&&!(churches.data??[]).length&&<p role="status" className="settings-callout">Sua igreja ainda não tem congregação ativa. Para aprovar um novo cadastro de membro, <Link href={`/area/congregacoes?org=${organizationId}`}>cadastre a primeira congregação</Link>.</p>}<form method="get"><input type="hidden" name="org" value={organizationId}/><label htmlFor="member-search">Buscar Pessoa existente pelo nome</label><input className="field" id="member-search" name="q" defaultValue={search} maxLength={80}/><button className="button button-secondary button-sm">Buscar</button></form><p>Compare os dados presencialmente ou por documento fora desta tela. Selecione uma Pessoa apenas após confirmar a titularidade; possíveis correspondências nunca são exibidas ao solicitante.</p>
 {((requests.data??[]) as Request[]).map(r=><article key={r.id} style={{borderTop:"1px solid #dce4dc",padding:"16px 0"}}><h4>{r.requested_name}</h4><p>Solicitado em {new Intl.DateTimeFormat("pt-BR",{dateStyle:"short"}).format(new Date(r.created_at))}</p><form action={reviewRequest} style={{display:"grid",gap:10,maxWidth:420}}><input type="hidden" name="org" value={organizationId}/><input type="hidden" name="request" value={r.id}/><input type="hidden" name="decision" value="approved"/><label>Verificação<select className="select" name="method" required defaultValue=""><option value="" disabled>Selecione o método usado</option><option value="in_person">Confirmada presencialmente</option><option value="document_checked">Documento conferido</option></select></label><label>Pessoa existente<select className="select" name="person" defaultValue=""><option value="">Criar novo cadastro</option>{((people.data??[]) as Person[]).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Congregação para novo cadastro<select className="select" name="congregation" defaultValue=""><option value="">Selecione se criar novo</option>{((churches.data??[]) as Church[]).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><button className="button button-primary button-md" disabled={failed}>Aprovar vínculo</button></form><form action={reviewRequest}><input type="hidden" name="org" value={organizationId}/><input type="hidden" name="request" value={r.id}/><input type="hidden" name="decision" value="rejected"/><button className="button button-secondary button-sm" disabled={failed}>Rejeitar solicitação</button></form></article>)}{!requests.data?.length&&<p>Nenhuma solicitação pendente.</p>}</section>
 <section className="platform-card"><h3>Acessos ativos</h3>{((accesses.data??[]) as Access[]).map(a=><div key={a.identity_id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12}}><span><code>{a.identity_id.slice(0,8)}…</code> · Pessoa <code>{a.person_id.slice(0,8)}…</code></span><form action={revokeAccess}><input type="hidden" name="org" value={organizationId}/><input type="hidden" name="identity" value={a.identity_id}/><button className="button button-secondary button-sm" disabled={failed}>Revogar acesso</button></form></div>)}{!accesses.data?.length&&<p>Nenhum acesso ativo.</p>}</section><Link href={base}>Atualizar lista</Link></div></AreaShell>;
}
