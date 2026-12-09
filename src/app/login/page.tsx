import Link from "next/link";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { authConfigured } from "@/lib/pilot-auth";
import { FirebaseAuthPanel } from "@/components/firebase-auth-panel";
import { firebaseSessionEnabled } from "@/lib/auth/firebase-session";
import { configuredFirebaseProviders } from "@/lib/firebase/client";
import { safeNextPath } from "@/lib/firebase/session-exchange";
import { signIn } from "./actions";
export const dynamic="force-dynamic";
export default async function LoginPage({searchParams}:{searchParams:Promise<{error?:string;next?:string;signedOut?:string;warning?:string}>}){
 await connection();
 const {error,next,signedOut,warning}=await searchParams;
 const ready=authConfigured();
 const providers=firebaseSessionEnabled()?configuredFirebaseProviders():[];
 const expired=error==="session"||error==="expired";
 return <main className="login-page"><div className="login-backdrop"/><div className="login-shell"><Link href="/" aria-label="Voltar à página inicial"><Brand light/></Link><section className="login-card"><span className="login-kicker">ACESSO SEGURO</span><h1>Bem-vindo ao Salmo23</h1><p>Entre com sua conta autorizada para acessar o ambiente piloto.</p>{!ready&&<p role="status" className="settings-callout">A autenticação ainda precisa ser configurada neste ambiente.</p>}{error&&<p role="alert" className="field-error">{error==="expired"?"Entre para continuar. Se você já tinha uma sessão, ela expirou.":error==="session"?"Sessão inválida ou expirada. Entre novamente.":"Não foi possível entrar. Confira seus dados ou tente novamente."}</p>}{warning==="global"&&<p role="alert" className="field-error">Você saiu deste dispositivo, mas não foi possível encerrar as outras sessões. Entre novamente e tente outra vez.</p>}<form action={signIn} className="form-field"><label htmlFor="email">E-mail</label><input className="field" id="email" name="email" type="email" autoComplete="username" required maxLength={254}/><label htmlFor="password">Senha</label><input className="field" id="password" name="password" type="password" autoComplete="current-password" required maxLength={1024}/><button className="button button-primary button-md" disabled={!ready} type="submit">Entrar com segurança</button></form>{ready&&providers.length>0&&<><div className="login-divider"/><FirebaseAuthPanel providers={providers} next={safeNextPath(next)} resume={expired} signedOut={signedOut==="firebase"}/></>}<div className="login-divider"/><Link className="text-link" href="/demo/gestor">Explorar demonstração com dados fictícios</Link><small className="muted">Acesso piloto por convite. Sua senha não é armazenada pelo Salmo23.</small></section></div></main>
}
