import Link from "next/link";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { authConfigured } from "@/lib/pilot-auth";
import { FirebaseAuthPanel } from "@/components/firebase-auth-panel";
import { firebaseSessionEnabled } from "@/lib/auth/firebase-session";
import { configuredFirebaseProviders } from "@/lib/firebase/client";
import { safeNextPath } from "@/lib/firebase/session-exchange";
import { BRAND } from "@/lib/brand";
import { LegalLinks } from "@/components/legal/legal-links";
import { signIn } from "./actions";
import "./auth.css";
export const dynamic="force-dynamic";
export default async function LoginPage({searchParams}:{searchParams:Promise<{error?:string;next?:string;signedOut?:string;warning?:string;reset?:string}>}){
 await connection();
 const {error,next,signedOut,warning,reset}=await searchParams;
 const ready=authConfigured();
 const providers=firebaseSessionEnabled()?configuredFirebaseProviders():[];
 const expired=error==="session"||error==="expired";
 return <main className="auth-page">
  <aside className="auth-aside" aria-hidden="true"><Brand light/><div><h2>Cuide de pessoas.<br/>Fortaleça sua igreja.</h2><p>{BRAND.description}</p></div><small>{BRAND.tagline}</small></aside>
  <section className="auth-main"><div className="auth-card">
   <Link className="auth-brand" href="/" aria-label="Voltar à página inicial"><Brand/></Link>
   <h1>Bem-vindo ao Salmo23</h1><p className="auth-lead">Entre com sua conta autorizada para acessar o ambiente piloto.</p>
   {!ready&&<p role="status" className="settings-callout">A autenticação ainda precisa ser configurada neste ambiente.</p>}
   {reset==="1"&&<p role="status" className="settings-callout">Senha alterada. Entre com a senha nova.</p>}
   {error&&<p role="alert" className="field-error">{error==="expired"?"Entre para continuar. Se você já tinha uma sessão, ela expirou.":error==="session"?"Sessão inválida ou expirada. Entre novamente.":"Não foi possível entrar. Confira seus dados ou tente novamente."}</p>}
   {warning==="global"&&<p role="alert" className="field-error">Você saiu deste dispositivo, mas não foi possível encerrar as outras sessões. Entre novamente e tente outra vez.</p>}
   {ready&&providers.length>0&&<><FirebaseAuthPanel providers={providers} next={safeNextPath(next)} resume={expired} signedOut={signedOut==="firebase"}/><div className="auth-or"><span>ou entre com a conta do piloto</span></div></>}
   <form action={signIn} className="form-field">{next&&safeNextPath(next)!=="/area"&&<input type="hidden" name="next" value={safeNextPath(next)}/>}<label htmlFor="email">E-mail</label><input className="field" id="email" name="email" type="email" autoComplete="username" required maxLength={254}/><label htmlFor="password">Senha</label><input className="field" id="password" name="password" type="password" autoComplete="current-password" required maxLength={1024}/><button className="button button-primary button-md" disabled={!ready} type="submit">Entrar com segurança</button></form>
   <Link className="text-link" href="/recuperar-senha">Esqueci minha senha</Link>
   <div className="auth-foot"><Link className="text-link" href={next&&safeNextPath(next)!=="/area"?`/cadastro?next=${encodeURIComponent(safeNextPath(next))}`:"/cadastro"}>Criar conta com e-mail e senha</Link><Link className="text-link" href="/demo/gestor">Explorar demonstração com dados fictícios</Link><small className="muted">Acesso piloto por convite. Sua senha não é armazenada pelo Salmo23.</small><small className="muted">No primeiro acesso, e quando os documentos mudarem de forma relevante, pediremos que você leia os Termos de Uso e a Política de Privacidade.</small><LegalLinks/></div>
  </div></section>
 </main>}
