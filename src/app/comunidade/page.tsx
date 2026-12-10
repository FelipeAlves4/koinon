import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { LogoutButtons } from "@/components/logout-buttons";
import "./community.css";
export const dynamic="force-dynamic";
type Church={organization_id:string;organization_name:string;person_name:string};
export default async function Community({searchParams}:{searchParams:Promise<{org?:string;status?:string}>}){
 const user=await getSessionUser();if(!user)redirect("/login?next=/comunidade");
 const supabase=await createClient();
 const {data,error}=await supabase.rpc("my_member_churches");
 const churches=(!error&&Array.isArray(data)?data:[]) as Church[];
 const {org,status}=await searchParams;
 const current=churches.find(c=>c.organization_id===org)??churches[0];
 const {data:states,error:stateError}=churches.length?{data:null,error:null}:await supabase.rpc("my_member_access_state");
 const accessState=states?.[0]?.access_state;
 const title=accessState==="rejected"||status==="rejected"?"Solicitação não aprovada":accessState==="revoked"?"Acesso revogado":accessState==="unavailable"?"Igreja indisponível":accessState==="pending"?"Aguardando aprovação":"Acesso à comunidade";
 const detail=accessState==="rejected"||status==="rejected"?"Fale com a equipe da igreja para entender os próximos passos.":accessState==="revoked"?"Seu vínculo foi encerrado. Fale com a equipe da igreja se precisar de ajuda.":accessState==="unavailable"?"Esta igreja não está disponível no momento.":accessState==="pending"?"Sua conta está pronta. Um gestor da igreja precisa confirmar o vínculo antes de liberar o conteúdo.":"Use o link ou QR Code fornecido pela igreja para solicitar acesso.";
 return <main className="community"><header className="community-header"><Link href="/comunidade" className="community-brand">Salmo23</Link><span>Comunidade</span></header>
 <div className="community-content">{error||stateError?<section role="alert"><h1>Acesso indisponível</h1><p>Não foi possível conferir seu vínculo agora. Atualize a página ou tente novamente mais tarde.</p></section>
 :current?<><p className="community-eyebrow">Sua comunidade</p><h1>Olá, {current.person_name.split(" ")[0]}.</h1><p>Você está em <strong>{current.organization_name}</strong>.</p>
 {churches.length>1&&<form method="get" className="community-switch"><label htmlFor="org">Igreja</label><select id="org" name="org" defaultValue={current.organization_id}>{churches.map(c=><option key={c.organization_id} value={c.organization_id}>{c.organization_name}</option>)}</select><button type="submit">Abrir igreja</button></form>}
 <section className="community-next"><h2>Você chegou à comunidade</h2><p>Seu acesso foi aprovado. Avisos, agenda e eventos serão liberados nas próximas etapas.</p></section>
 {(await supabase.from("organization_memberships").select("organization_id").eq("user_id",user.id).eq("active",true).limit(1)).data?.length?<Link href="/area">Ir para gestão pastoral</Link>:null}</>
 :<section role="status"><p className="community-eyebrow">Acesso à comunidade</p><h1>{title}</h1><p>{detail}</p></section>}
 <div className="community-footer"><LogoutButtons className="button button-secondary button-md"/></div></div></main>;
}
