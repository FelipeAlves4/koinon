import Link from "next/link";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { LegalLinks } from "@/components/legal/legal-links";
import { authConfigured } from "@/lib/pilot-auth";
import { parseAuthCode, parseTokenHash } from "@/lib/auth/password-recovery";
import { resetPassword } from "./actions";
import "../login/auth.css";
export const dynamic = "force-dynamic";
// O token viaja na URL: nada dela pode vazar por Referer nem ser indexado.
export const metadata = { title: "Nova senha", referrer: "no-referrer" as const, robots: { index: false, follow: false } };

const ERRORS: Record<string, string> = {
  password_short: "A senha precisa ter pelo menos 10 caracteres.",
  password_long: "A senha é longa demais. Use até 72 caracteres.",
  mismatch: "As senhas não conferem.",
};

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token_hash?: string; code?: string; error?: string }> }) {
  await connection();
  const params = await searchParams;
  const tokenHash = parseTokenHash(params.token_hash), code = tokenHash ? null : parseAuthCode(params.code);
  const ready = authConfigured();
  return <main className="auth-page">
    <section className="auth-main"><div className="auth-card">
      <Link className="auth-brand" href="/" aria-label="Voltar à página inicial"><Brand /></Link>
      <h1>Criar nova senha</h1>
      {!tokenHash && !code ? <>
        <p role="alert" className="field-error">Este link de recuperação não é válido ou já foi usado.</p>
        <div className="auth-foot"><Link className="text-link" href="/recuperar-senha">Pedir um novo link</Link></div>
      </> : <>
        <p className="auth-lead">Escolha uma senha nova. Por segurança, você sairá de todos os dispositivos e entrará de novo.</p>
        {params.error && <p role="alert" className="field-error">{ERRORS[params.error] ?? ERRORS.mismatch}</p>}
        <form action={resetPassword} className="form-field">
          {tokenHash && <input type="hidden" name="token_hash" value={tokenHash} />}
          {code && <input type="hidden" name="code" value={code} />}
          <label htmlFor="password">Nova senha (mínimo de 10 caracteres)</label>
          <input className="field" id="password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
          <label htmlFor="confirm">Repita a senha</label>
          <input className="field" id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
          <button className="button button-primary button-md" disabled={!ready} type="submit">Salvar nova senha</button>
        </form>
      </>}
      <div className="auth-foot"><LegalLinks /></div>
    </div></section>
  </main>;
}
