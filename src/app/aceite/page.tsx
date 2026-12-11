import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { LegalLinks } from "@/components/legal/legal-links";
import { getSessionUser } from "@/lib/auth/session";
import { loadPendingLegal } from "@/lib/legal/acceptance";
import { CHECKBOX_FIELD } from "@/lib/legal/pending";
import { safeNextPath } from "@/lib/firebase/session-exchange";
import { signOut } from "@/app/login/actions";
import { acceptLegalDocuments } from "./actions";
import "@/app/login/auth.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Aceite dos documentos", robots: { index: false } };

const ERRORS: Record<string, string> = {
  required: "Marque as duas confirmações para continuar.",
  unavailable: "Não foi possível verificar os documentos agora. Tente novamente em instantes.",
  failed: "Não foi possível registrar sua confirmação. Tente novamente.",
};

export default async function AcceptPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  await connection();
  const { error, next } = await searchParams;
  if (!(await getSessionUser())) redirect("/login?error=session");
  const pending = await loadPendingLegal();
  const target = safeNextPath(next);
  if (pending.state === "clear") redirect(target);
  const documents = pending.state === "pending" ? pending.documents : [];
  const terms = documents.find(item => item.kind === "terms_acceptance");
  const privacy = documents.find(item => item.kind === "privacy_acknowledgement");

  return <main className="auth-page">
    <aside className="auth-aside" aria-hidden="true"><Brand light/><div><h2>Transparência com você.</h2><p>Antes de continuar, leia os documentos que regem o uso do Salmo23.</p></div></aside>
    <section className="auth-main"><div className="auth-card">
      <Link className="auth-brand" href="/" aria-label="Página inicial"><Brand/></Link>
      <h1>Antes de continuar</h1>
      <p className="auth-lead">Leia os documentos abaixo. Os links abrem em outra aba, e o que você marcou aqui continua preservado.</p>
      {error && ERRORS[error] && <p role="alert" className="field-error">{ERRORS[error]}</p>}
      {pending.state === "unavailable" && <p role="alert" className="field-error">{ERRORS.unavailable}</p>}
      {documents.length > 0 && <form action={acceptLegalDocuments} className="form-field legal-accept-form">
        {next && target !== "/area" && <input type="hidden" name="next" value={target}/>}
        {terms && <label className="legal-check"><input type="checkbox" name={CHECKBOX_FIELD.terms_acceptance} required/><span>Li e concordo com os <Link className="text-link" href={terms.route} target="_blank" rel="noopener">Termos de Uso</Link>.</span></label>}
        {privacy && <label className="legal-check"><input type="checkbox" name={CHECKBOX_FIELD.privacy_acknowledgement} required/><span>Declaro que estou ciente da <Link className="text-link" href={privacy.route} target="_blank" rel="noopener">Política de Privacidade</Link>.</span></label>}
        <p className="legal-fine">A ciência da Política de Privacidade não é um consentimento para todos os tratamentos de dados. Quando uma finalidade depender de consentimento, ele será pedido separadamente.</p>
        <button className="button button-primary button-md" type="submit">Continuar</button>
      </form>}
      <form action={signOut}><button className="text-link" type="submit">Sair sem aceitar</button></form>
      <div className="auth-foot"><LegalLinks/></div>
    </div></section>
  </main>;
}
