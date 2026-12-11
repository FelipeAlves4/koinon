import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { LegalLinks } from "@/components/legal/legal-links";
import { OPEN_STATUSES, REQUEST_SCOPES, REQUEST_STATUS_LABEL, REQUEST_TYPES } from "@/domain/data-rights";
import { getSessionUser } from "@/lib/auth/session";
import { getPilotSession } from "@/lib/pilot-auth";
import { createClient } from "@/lib/supabase/server";
import { cancelDataRequest, submitDataRequest } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Meus dados e privacidade", robots: { index: false } };

const MESSAGES: Record<string, string> = {
  invalid: "Confira os campos do pedido.",
  open: "Você já tem um pedido igual em andamento, ou o limite de pedidos abertos foi atingido.",
  failed: "Não foi possível concluir agora. Tente novamente.",
};

export default async function MyDataPage({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string; cancelled?: string }> }) {
  await connection();
  const { error, sent, cancelled } = await searchParams;
  // Direitos do titular não dependem do aceite dos termos: só exigem identidade.
  if (!(await getSessionUser())) redirect("/login?error=session&next=/area");
  const supabase = await createClient();
  const pilot = await getPilotSession();
  const orgIds = pilot.memberships.map(item => item.organization_id);
  const [{ data: organizations }, { data: requests }] = await Promise.all([
    orgIds.length ? supabase.from("organizations").select("id,name").in("id", orgIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    supabase.from("data_subject_requests").select("id,request_type,scope,status,created_at,resolution_note,organization_id").order("created_at", { ascending: false }).limit(50),
  ]);
  const typeLabel = new Map<string, string>(REQUEST_TYPES.map(item => [item.id, item.label]));
  const scopeLabel = new Map<string, string>(REQUEST_SCOPES.map(item => [item.id, item.label]));

  return <div className="rights-page"><div className="legal-wrap">
    <header className="legal-top"><Link href="/area" aria-label="Voltar à plataforma"><Brand/></Link><LegalLinks/></header>
    <div className="legal-hero"><h1>Meus dados e privacidade</h1><p className="legal-meta">Abra e acompanhe pedidos sobre os seus dados pessoais. Nada é apagado automaticamente: cada pedido é analisado antes de qualquer medida irreversível.</p></div>
    {sent && <p role="status" className="settings-callout">Pedido recebido. Você pode acompanhá-lo abaixo.</p>}
    {cancelled && <p role="status" className="settings-callout">Pedido cancelado.</p>}
    {error && MESSAGES[error] && <p role="alert" className="field-error">{MESSAGES[error]}</p>}
    <form action={submitDataRequest} className="rights-card form-field">
      <h2>Novo pedido</h2>
      <label htmlFor="scope">Sobre o quê?</label>
      <select className="select" id="scope" name="scope" required defaultValue="account">{REQUEST_SCOPES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
      <p className="legal-fine">{REQUEST_SCOPES.map(item => `${item.label}: ${item.help}`).join(" ")}</p>
      {(organizations ?? []).length > 0 && <><label htmlFor="organization">Igreja (só para vínculo ou registros da igreja)</label>
      <select className="select" id="organization" name="organization" defaultValue=""><option value="">Selecione</option>{(organizations ?? []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></>}
      <label htmlFor="type">O que você precisa?</label>
      <select className="select" id="type" name="type" required defaultValue="access">{REQUEST_TYPES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
      <label htmlFor="details">Detalhes (opcional)</label>
      <textarea className="textarea" id="details" name="details" maxLength={1000} rows={4} aria-describedby="details-help"/>
      <small id="details-help" className="field-help">Não inclua dados sensíveis aqui. Máximo de 1000 caracteres.</small>
      <button className="button button-primary button-md" type="submit">Enviar pedido</button>
    </form>
    <section className="rights-card" aria-labelledby="my-requests"><h2 id="my-requests">Meus pedidos</h2>
      {(requests ?? []).length === 0 ? <p>Você ainda não abriu pedidos.</p> : <ul className="rights-list">{(requests ?? []).map(item => <li key={item.id}>
        <strong>{typeLabel.get(item.request_type) ?? item.request_type}</strong>
        <span>{scopeLabel.get(item.scope) ?? item.scope} · {new Date(item.created_at).toLocaleDateString("pt-BR")}</span>
        <span className="rights-status">{REQUEST_STATUS_LABEL[item.status] ?? item.status}</span>
        {item.resolution_note && <span>{item.resolution_note}</span>}
        {OPEN_STATUSES.includes(item.status) && <form action={cancelDataRequest}><input type="hidden" name="id" value={item.id}/><button className="text-link" type="submit">Cancelar pedido</button></form>}
      </li>)}</ul>}
    </section>
    <p className="legal-fine">Entenda os tipos de pedido na página <Link className="text-link" href="/exclusao-de-dados">Exclusão de dados e direitos do titular</Link>.</p>
  </div></div>;
}
