import Link from "next/link";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { LegalLinks } from "@/components/legal/legal-links";
import { authConfigured } from "@/lib/pilot-auth";
import { BRAND } from "@/lib/brand";
import { safeNextPath } from "@/lib/firebase/session-exchange";
import { SubmitButton } from "@/components/auth/submit-button";
import { signUp } from "./actions";
import "../login/auth.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "Criar conta" };

const ERRORS: Record<string, string> = {
  email: "Informe um e-mail válido.",
  password_short: "A senha precisa ter pelo menos 10 caracteres.",
  password_long: "A senha é longa demais. Use até 72 caracteres.",
  mismatch: "As senhas não conferem.",
  failed: "Não foi possível criar a conta. Tente novamente em instantes.",
};

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string; next?: string }> }) {
  await connection();
  const { error, sent, next } = await searchParams;
  const ready = authConfigured();
  const target = next ? safeNextPath(next) : "";
  const loginHref = target ? `/login?next=${encodeURIComponent(target)}` : "/login";
  return <main className="auth-page">
    <section className="auth-main"><div className="auth-card">
      <Link className="auth-brand" href="/" aria-label="Voltar à página inicial"><Brand /></Link>
      <h1>Criar conta no Salmo23</h1>
      <p className="auth-lead">A conta é só o primeiro passo. O acesso à sua igreja é liberado por convite de quem administra o Salmo23.</p>
      {!ready && <p role="status" className="settings-callout">A autenticação ainda precisa ser configurada neste ambiente.</p>}
      {sent ? <p role="status" className="settings-callout">Se o e-mail puder ser usado, enviamos as instruções para concluir o cadastro. Confira a caixa de entrada e o spam e aguarde alguns minutos antes de pedir outro e-mail: pedidos repetidos são limitados. Depois de confirmar, <Link className="text-link" href={loginHref}>entre na sua conta</Link>.</p> : <>
        {error && <p role="alert" className="field-error">{ERRORS[error] ?? ERRORS.failed}</p>}
        <form action={signUp} className="form-field">
          {target && <input type="hidden" name="next" value={target} />}
          <label htmlFor="email">E-mail</label>
          <input className="field" id="email" name="email" type="email" autoComplete="username" required maxLength={254} />
          <label htmlFor="password">Senha (mínimo de 10 caracteres)</label>
          <input className="field" id="password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
          <label htmlFor="confirm">Repita a senha</label>
          <input className="field" id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={10} maxLength={72} />
          <SubmitButton disabled={!ready} pending="Criando conta…">Criar conta</SubmitButton>
        </form>
      </>}
      <div className="auth-foot">
        <Link className="text-link" href={loginHref}>Já tenho conta</Link>
        <a className="text-link" href={BRAND.contactUrl}>Sua igreja ainda não usa o Salmo23? Agende uma apresentação</a>
        <small className="muted">No primeiro acesso, pediremos que você leia os Termos de Uso e a Política de Privacidade.</small>
        <LegalLinks />
      </div>
    </div></section>
  </main>;
}
