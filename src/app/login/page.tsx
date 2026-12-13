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
import { SubmitButton } from "@/components/auth/submit-button";
import { PasswordField } from "@/components/auth/password-field";
import { signIn } from "./actions";
import "./auth.css";
export const dynamic="force-dynamic";
export default async function LoginPage({searchParams}:{searchParams:Promise<{error?:string;next?:string;signedOut?:string;warning?:string;reset?:string}>}){
 await connection();
 const {error,next,warning,reset,signedOut}=await searchParams;
 const ready=authConfigured();
 const providers=firebaseSessionEnabled()?configuredFirebaseProviders().filter(provider=>provider==="google"):[];
 const googleAvailable=ready&&providers.length>0;
 const expired=error==="expired";
 const target=safeNextPath(next);
 const errorMessage=warning==="global"
  ? "Você saiu deste dispositivo, mas não foi possível encerrar as outras sessões. Entre novamente e tente outra vez."
  : error==="expired" ? "Sua sessão expirou. Entre novamente para continuar."
  : error==="session" ? "Não foi possível validar sua sessão. Entre novamente."
  : error==="google" ? "Não foi possível continuar com o Google. Tente outra forma de acesso ou fale com o suporte."
  : error ? "E-mail ou senha inválidos. Confira os dados e tente novamente."
  : null;
 return <main className="auth-page">
  <aside className="auth-aside" aria-hidden="true"><Brand light/><div><h2>Cuide de pessoas.<br/>Fortaleça sua igreja.</h2><p>{BRAND.description}</p></div><small>{BRAND.tagline}</small></aside>
  <section className="auth-main"><div className="auth-card">
   <Link className="auth-brand" href="/" aria-label="Voltar à página inicial"><Brand/></Link>
   <h1>Bem-vindo ao Salmo23</h1><p className="auth-lead">Entre com sua conta para continuar.</p>
   {!ready&&<p role="status" className="settings-callout">A autenticação ainda precisa ser configurada neste ambiente.</p>}
   {reset==="1"&&<p role="status" className="settings-callout">Senha alterada. Entre com a senha nova.</p>}
   {errorMessage&&!googleAvailable&&<p role="alert" className="field-error">{errorMessage}</p>}
   {googleAvailable&&<><FirebaseAuthPanel providers={providers} next={target} resume={expired} signedOut={signedOut==="firebase"} initialError={errorMessage??undefined}/><div className="auth-or"><span>ou</span></div></>}
   <form action={signIn} className="form-field">{target!=="/area"&&<input type="hidden" name="next" value={target}/>}<label htmlFor="email">E-mail</label><input className="field" id="email" name="email" type="email" autoComplete="username" required maxLength={254}/><label htmlFor="password">Senha</label><PasswordField/><Link className="text-link auth-recovery" href="/recuperar-senha">Esqueci minha senha</Link><SubmitButton ariaLabel="Entrar com segurança" disabled={!ready} pending="Entrando…">Entrar</SubmitButton></form>
   <div className="auth-foot"><Link className="text-link" href={target!=="/area"?`/cadastro?next=${encodeURIComponent(target)}`:"/cadastro"}>Criar conta</Link><Link className="text-link" href="/demo/gestor">Explorar demonstração com dados fictícios</Link><small className="muted">No primeiro acesso, pediremos que você leia os Termos de Uso e a Política de Privacidade.</small><LegalLinks/></div>
  </div></section>
 </main>}
