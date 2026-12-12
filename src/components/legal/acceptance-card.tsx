import Link from "next/link";
import { Brand } from "@/components/brand";
import { LegalLinks } from "@/components/legal/legal-links";
import { CHECKBOX_FIELD, type PendingDocument } from "@/lib/legal/pending";
import "@/app/login/auth.css";

export const ACCEPT_ERRORS: Record<string, string> = {
  required: "Marque as duas confirmações para continuar.",
  unavailable: "Não foi possível verificar os documentos agora. Tente novamente em instantes.",
  failed: "Não foi possível registrar sua confirmação. Tente novamente.",
};

/** Tela de aceite. A mesma apresentação serve a rota real (/aceite) e a prévia de desenvolvimento. */
export function AcceptanceCard({ documents, unavailable = false, error, next, action, signOutAction }: {
  documents: PendingDocument[];
  unavailable?: boolean;
  error?: string;
  next?: string;
  action: (form: FormData) => void | Promise<void>;
  signOutAction: () => void | Promise<void>;
}) {
  const terms = documents.find(item => item.kind === "terms_acceptance");
  const privacy = documents.find(item => item.kind === "privacy_acknowledgement");
  return <main className="auth-page">
    <aside className="auth-aside" aria-hidden="true"><Brand light/><div><h2>Transparência com você.</h2><p>Antes de continuar, leia os documentos que regem o uso do Salmo23.</p></div></aside>
    <section className="auth-main"><div className="auth-card">
      <Link className="auth-brand" href="/" aria-label="Página inicial"><Brand/></Link>
      <h1>Antes de continuar</h1>
      <p className="auth-lead">Leia os documentos abaixo. Os links abrem em outra aba, e o que você marcou aqui continua preservado.</p>
      {error && ACCEPT_ERRORS[error] && <p role="alert" className="field-error">{ACCEPT_ERRORS[error]}</p>}
      {unavailable && <p role="alert" className="field-error">{ACCEPT_ERRORS.unavailable}</p>}
      {documents.length > 0 && <form action={action} className="form-field legal-accept-form">
        {next && <input type="hidden" name="next" value={next}/>}
        {terms && <label className="legal-check"><input type="checkbox" name={CHECKBOX_FIELD.terms_acceptance} required/><span>Li e concordo com os <Link className="text-link" href={terms.route} target="_blank" rel="noopener">Termos de Uso</Link>.</span></label>}
        {privacy && <label className="legal-check"><input type="checkbox" name={CHECKBOX_FIELD.privacy_acknowledgement} required/><span>Declaro que estou ciente da <Link className="text-link" href={privacy.route} target="_blank" rel="noopener">Política de Privacidade</Link>.</span></label>}
        <p className="legal-fine">A ciência da Política de Privacidade não é um consentimento para todos os tratamentos de dados. Quando uma finalidade depender de consentimento, ele será pedido separadamente.</p>
        <button className="button button-primary button-md" type="submit">Continuar</button>
      </form>}
      <form action={signOutAction}><button className="text-link" type="submit">Sair sem aceitar</button></form>
      <div className="auth-foot"><LegalLinks/></div>
    </div></section>
  </main>;
}
