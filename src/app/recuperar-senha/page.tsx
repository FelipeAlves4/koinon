import Link from "next/link";
import { Brand } from "@/components/brand";
import { requestPasswordReset } from "@/app/login/actions";
import "../login/auth.css";
export default async function Recovery({searchParams}:{searchParams:Promise<{status?:string}>}){
 const {status}=await searchParams;
 return <main className="auth-main" style={{minHeight:"100svh"}}><section className="auth-card"><Link className="auth-brand" href="/" aria-label="Salmo23, página inicial"><Brand/></Link><h1>Recuperar senha</h1><p>Informe o e-mail da sua conta. Se houver um cadastro, você receberá as instruções.</p>{status==="sent"&&<p role="status">Se houver uma conta para este e-mail, enviamos as instruções.</p>}{status==="unavailable"&&<p role="alert">O envio está indisponível agora. Tente novamente em instantes.</p>}<form action={requestPasswordReset} className="form-field"><label htmlFor="email">E-mail</label><input id="email" name="email" type="email" autoComplete="email" required maxLength={254} className="field"/><button className="button button-primary button-md">Enviar instruções</button></form><Link href="/login">Voltar ao login</Link></section></main>;
}
