import Link from "next/link";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { LegalLinks } from "@/components/legal/legal-links";
import { authConfigured } from "@/lib/pilot-auth";
import { SubmitButton } from "@/components/auth/submit-button";
import { requestPasswordReset } from "./actions";
import "../login/auth.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Recuperar senha" };

const ERRORS: Record<string, string> = {
  email: "Informe um e-mail válido.",
  link: "Este link de recuperação não é mais válido. Peça um novo abaixo.",
};

export default async function RecoverPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string }> }) {
  await connection();
  const { error, sent } = await searchParams;
  const ready = authConfigured();
  return <main className="auth-page">
    <section className="auth-main"><div className="auth-card">
      <Link className="auth-brand" href="/" aria-label="Voltar à página inicial"><Brand /></Link>
      <h1>Recuperar senha</h1>
      <p className="auth-lead">Informe o e-mail da sua conta. Se ele puder ser usado, enviaremos um link para criar uma nova senha.</p>
      {!ready && <p role="status" className="settings-callout">A autenticação ainda precisa ser configurada neste ambiente.</p>}
      {sent ? <p role="status" className="settings-callout">Se o e-mail puder ser usado, enviamos as instruções de recuperação. Confira a caixa de entrada e o spam e aguarde alguns minutos antes de pedir outro e-mail: pedidos repetidos são limitados e não fazem a mensagem chegar mais rápido. O link vale por pouco tempo.</p> : <>
        {error && <p role="alert" className="field-error">{ERRORS[error] ?? ERRORS.link}</p>}
        <form action={requestPasswordReset} className="form-field">
          <label htmlFor="email">E-mail</label>
          <input className="field" id="email" name="email" type="email" autoComplete="username" required maxLength={254} />
          <SubmitButton disabled={!ready} pending="Enviando…">Enviar link de recuperação</SubmitButton>
        </form>
      </>}
      <div className="auth-foot">
        <Link className="text-link" href="/login">Voltar para entrar</Link>
        <LegalLinks />
      </div>
    </div></section>
  </main>;
}
