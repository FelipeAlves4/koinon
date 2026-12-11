import Link from "next/link";
import { Brand } from "@/components/brand";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";
import { signUpForCommunity } from "@/app/login/actions";
import { requestAccess } from "./actions";
import "../../login/auth.css";
export const dynamic="force-dynamic";
export default async function Invitation({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<{status?:string}>}){
 const {slug}=await params,{status}=await searchParams;
 if(!/^[A-Za-z0-9_-]{22}$/.test(slug)) return <main className="auth-main" style={{minHeight:"100svh"}}><h1>Convite indisponível</h1></main>;
 const supabase=await createClient();
 const {data,error}=await supabase.rpc("member_invite_preview",{p_slug:slug});
 const preview=Array.isArray(data)?data[0]:null;
 if(error||!preview) return <main className="auth-main" style={{minHeight:"100svh"}}><section className="auth-card"><Link className="auth-brand" href="/" aria-label="Salmo23, página inicial"><Brand/></Link><h1>Convite indisponível</h1><p>O link pode ter expirado ou sido revogado. Peça um novo convite à igreja.</p><Link href="/login">Ir para o login</Link></section></main>;
 const user=await getSessionUser();
 return <main className="auth-main" style={{minHeight:"100svh"}}><section className="auth-card"><Link className="auth-brand" href="/" aria-label="Salmo23, página inicial"><Brand/></Link><h1>Conheça {preview.organization_name}</h1><p>Solicite acesso à comunidade. Um gestor da igreja confirmará seu vínculo antes de liberar a área.</p>
 {status==="check-email"&&<p role="status">Se o cadastro foi aceito, confirme o e-mail quando solicitado. Depois entre com sua conta para pedir acesso.</p>}
 {status==="signup-error"&&<p role="alert">Não foi possível criar a conta. Tente entrar ou use outro e-mail.</p>}
 {status==="invalid"&&<p role="alert">Informe um nome válido.</p>}
 {status==="unavailable"&&<p role="alert">Este convite não está mais disponível.</p>}
 {user?<form action={requestAccess.bind(null,slug)} className="form-field"><label htmlFor="name">Seu nome</label><input className="field" id="name" name="name" autoComplete="name" minLength={2} maxLength={160} required/><p>A equipe fará uma verificação antes de associar sua conta a um cadastro existente. Nenhum possível cadastro será mostrado aqui.</p><button className="button button-primary button-md">Solicitar acesso</button></form>
 :<><form action={signUpForCommunity} className="form-field"><input type="hidden" name="slug" value={slug}/><label htmlFor="email">E-mail</label><input className="field" id="email" name="email" type="email" autoComplete="email" maxLength={254} required/><label htmlFor="password">Crie uma senha</label><input className="field" id="password" name="password" type="password" autoComplete="new-password" minLength={10} maxLength={1024} required/><p>Use pelo menos 10 caracteres. Criar a conta não libera acesso automaticamente.</p><button className="button button-primary button-md">Criar conta</button></form><Link href={`/login?next=/convite/${slug}`}>Já tenho conta · entrar</Link></>}
 </section></main>;
}
