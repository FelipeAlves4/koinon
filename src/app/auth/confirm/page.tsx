import Link from "next/link";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { LegalLinks } from "@/components/legal/legal-links";
import { authConfigured } from "@/lib/pilot-auth";
import { parseTokenHash } from "@/lib/auth/password-recovery";
import { confirmEmail } from "./actions";
import "../../login/auth.css";
export const dynamic = "force-dynamic";
// O token viaja na URL: nada dela vaza por Referer nem é indexado.
export const metadata = { title: "Confirmar e-mail", referrer: "no-referrer" as const, robots: { index: false, follow: false } };

export default async function ConfirmEmailPage({ searchParams }: { searchParams: Promise<{ token_hash?: string; type?: string; error?: string }> }) {
  await connection();
  const params = await searchParams;
  const tokenHash = params.type === "signup" ? parseTokenHash(params.token_hash) : null;
  const ready = authConfigured();
  return <main className="auth-page">
    <section className="auth-main"><div className="auth-card">
      <Link className="auth-brand" href="/" aria-label="Voltar à página inicial"><Brand /></Link>
      <h1>Confirmar e-mail</h1>
      {!tokenHash || params.error ? <>
        <p role="alert" className="field-error">Este link de confirmação não é mais válido: ele pode ter expirado ou já ter sido usado.</p>
        <p className="auth-lead">Se você já confirmou, é só entrar. Se não, crie a conta de novo com o mesmo e-mail para receber outro link.</p>
        <div className="auth-foot"><Link className="text-link" href="/login">Entrar</Link><Link className="text-link" href="/cadastro">Criar conta</Link></div>
      </> : <>
        <p className="auth-lead">Falta só um passo: confirme que este e-mail é seu.</p>
        <form action={confirmEmail} className="form-field">
          <input type="hidden" name="token_hash" value={tokenHash} />
          <button className="button button-primary button-md" disabled={!ready} type="submit">Confirmar e-mail</button>
        </form>
      </>}
      <div className="auth-foot"><LegalLinks /></div>
    </div></section>
  </main>;
}
