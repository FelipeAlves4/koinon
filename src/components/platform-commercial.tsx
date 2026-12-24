"use client";
import { useActionState, useState } from "react";
import { confirmPayment, createInvite, grantCommercialCourtesy, revokeCommercialCourtesy, revokeInvite, saveContract, saveWhatsappSetup, type ActionResult } from "@/app/platform/actions";
import { FormFeedback } from "@/components/platform-console";
import { CHANNEL_PROVIDER, PLAN_LABELS, WHATSAPP_STATUS, channelStateLabel } from "@/lib/platform/commercial";

export type Contract = { plan_code: string; status: "awaiting_payment" | "confirmed"; amount_cents: number | null; pix_reference: string | null; notes: string | null; confirmed_at: string | null };
export type ComplimentaryAccess = { reason: string; granted_at: string; revoked_at: string | null; revoked_reason: string | null };
export type Invite = { id: string; email: string; role: string; expires_at: string; created_at: string; accepted_at: string | null; revoked_at: string | null };
export type WhatsappSetup = { status: string; business_verified: boolean; number_registered: boolean; template_approved: boolean; operator_has_credentials: boolean; notes: string | null };

const money = (cents: number | null) => cents === null ? "" : (cents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (iso: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
const ROLE: Record<string, string> = { gestor: "Gestor", lider: "Líder", colaborador: "Colaborador" };

export function inviteState(invite: Invite, now = Date.now()): "accepted" | "revoked" | "expired" | "pending" {
  return invite.accepted_at ? "accepted" : invite.revoked_at ? "revoked" : new Date(invite.expires_at).getTime() <= now ? "expired" : "pending";
}
const STATE_LABEL = { accepted: "Aceito", revoked: "Revogado", expired: "Expirado", pending: "Aguardando" } as const;

export function ContractPanel({ organizationId, contract, complimentaryAccess, organizationStatus, defaultPlan }: { organizationId: string; contract: Contract | null; complimentaryAccess: ComplimentaryAccess | null; organizationStatus: "active" | "pending" | "suspended"; defaultPlan: string }) {
  const [saved, save, saving] = useActionState<ActionResult | null, FormData>(saveContract, null);
  const [paid, confirm, confirming] = useActionState<ActionResult | null, FormData>(confirmPayment, null);
  const [courtesyResult, grant, granting] = useActionState<ActionResult | null, FormData>(grantCommercialCourtesy, null);
  const [revocationResult, revoke, revoking] = useActionState<ActionResult | null, FormData>(revokeCommercialCourtesy, null);
  const canGrantCourtesy = organizationStatus === "pending" && contract?.amount_cents === 0 && contract.status === "awaiting_payment" && (!complimentaryAccess || Boolean(complimentaryAccess.revoked_at));
  const courtesyPlanLabel = contract ? PLAN_LABELS[contract.plan_code] ?? contract.plan_code : "";
  return <div className="platform-form">
    <p className="muted">{contract ? (contract.status === "confirmed" ? `Pix confirmado${contract.confirmed_at ? ` em ${date(contract.confirmed_at)}` : ""} · referência ${contract.pix_reference}` : "Contrato registrado. Aguardando confirmação do Pix ou concessão administrativa de cortesia para contrato de R$ 0,00.") : "Nenhum contrato registrado. Atribua o plano e registre o valor combinado."}</p>
    <form action={save}>
      <input type="hidden" name="organizationId" value={organizationId} />
      <div className="form-grid">
        <label className="form-field">Plano<select className="select" name="planCode" defaultValue={contract?.plan_code ?? defaultPlan}>{Object.entries(PLAN_LABELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
        <label className="form-field">Valor combinado (R$)<input className="field" name="amount" inputMode="decimal" defaultValue={money(contract?.amount_cents ?? null)} maxLength={14} placeholder="0,00" /></label>
      </div>
      <label className="form-field">Observações<textarea className="field" name="notes" rows={2} maxLength={500} defaultValue={contract?.notes ?? ""} /></label>
      <button className="button button-secondary button-sm" disabled={saving}>{saving ? "Salvando…" : contract ? "Atualizar contrato" : "Registrar contrato"}</button>
      <FormFeedback result={saved} />
    </form>
    {contract && contract.status === "awaiting_payment" && <form action={confirm}>
      <input type="hidden" name="organizationId" value={organizationId} />
      <label className="form-field">Referência do Pix recebido<input className="field" name="pixReference" required maxLength={120} placeholder="Código da transação ou identificação do comprovante" /></label>
      <button className="button button-primary button-sm" disabled={confirming}>{confirming ? "Confirmando…" : "Confirmar Pix recebido"}</button>
      <FormFeedback result={paid} />
    </form>}
    {complimentaryAccess && !complimentaryAccess.revoked_at && <section aria-label="Cortesia comercial" className="platform-form">
      <p role="status"><strong>Acesso gratuito por cortesia comercial.</strong> Concedido em {date(complimentaryAccess.granted_at)}. Motivo: {complimentaryAccess.reason}</p>
      <form action={revoke}>
        <input type="hidden" name="organizationId" value={organizationId} />
        <label className="form-field">Motivo da revogação<textarea className="field" name="reason" rows={2} minLength={10} maxLength={500} required /></label>
        <label className="form-field"><span><input type="checkbox" name="confirm" required /> Confirmo a revogação. Sem contrato pago confirmado, a igreja será suspensa.</span></label>
        <button className="button button-secondary button-sm" disabled={revoking}>{revoking ? "Revogando…" : "Revogar cortesia"}</button>
        <FormFeedback result={revocationResult} />
      </form>
    </section>}
    {complimentaryAccess?.revoked_at && <p className="muted">Cortesia revogada em {date(complimentaryAccess.revoked_at)}. Motivo: {complimentaryAccess.revoked_reason}</p>}
    {canGrantCourtesy && <form action={grant}>
      <input type="hidden" name="organizationId" value={organizationId} />
      <label className="form-field">Motivo da cortesia comercial<textarea className="field" name="reason" rows={2} minLength={10} maxLength={500} required aria-describedby="courtesy-reason-help" /></label>
      <small id="courtesy-reason-help" className="field-help">A cortesia exige contrato de R$ 0,00 e fica registrada para revisão administrativa.</small>
      <label className="form-field"><span><input type="checkbox" name="confirm" required /> Confirmo a concessão gratuita do plano {courtesyPlanLabel} e a ativação desta igreja.</span></label>
      <button className="button button-primary button-sm" disabled={granting}>{granting ? "Concedendo…" : "Conceder cortesia e ativar igreja"}</button>
      <FormFeedback result={courtesyResult} />
    </form>}
  </div>;
}

function RevokeButton({ organizationId, inviteId }: { organizationId: string; inviteId: string }) {
  const [result, action, pending] = useActionState<ActionResult | null, FormData>(revokeInvite, null);
  return <form action={action}><input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="inviteId" value={inviteId} /><button className="button button-secondary button-sm" disabled={pending}>{pending ? "Revogando…" : "Revogar"}</button><FormFeedback result={result} /></form>;
}

export function InvitePanel({ organizationId, invites, defaultEmail }: { organizationId: string; invites: Invite[]; defaultEmail: string }) {
  const [result, action, pending] = useActionState<ActionResult | null, FormData>(createInvite, null);
  const [copied, setCopied] = useState(false);
  const link = result?.ok && result.values?.path ? `${typeof window === "undefined" ? "" : window.location.origin}${result.values.path}` : null;
  return <div className="platform-form">
    <form action={action}>
      <input type="hidden" name="organizationId" value={organizationId} />
      <div className="form-grid">
        <label className="form-field">E-mail do convidado<input className="field" type="email" name="email" required maxLength={254} defaultValue={defaultEmail} autoComplete="off" /></label>
        <label className="form-field">Função<select className="select" name="role" defaultValue="gestor">{Object.entries(ROLE).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
      </div>
      <button className="button button-primary button-sm" disabled={pending}>{pending ? "Criando…" : "Criar convite (válido por 72 horas)"}</button>
      <FormFeedback result={result} />
    </form>
    {link && <div role="status"><label className="form-field">Link do convite<input className="field" readOnly value={link} onFocus={event => event.currentTarget.select()} /></label>
      <button type="button" className="button button-secondary button-sm" onClick={() => { void navigator.clipboard?.writeText(link).then(() => setCopied(true)); }}>{copied ? "Link copiado" : "Copiar link"}</button>
      <p className="muted">Envie este link só para o e-mail convidado. Ele vale para uma única conta com esse e-mail e não pode ser visto de novo.</p></div>}
    {invites.length > 0 && <div className="table-wrap" role="region" aria-label="Convites" tabIndex={0}><table className="data-table platform-table"><thead><tr><th>E-mail</th><th>Função</th><th>Situação</th><th>Validade</th><th /></tr></thead><tbody>
      {invites.map(invite => { const state = inviteState(invite); return <tr key={invite.id}><td>{invite.email}</td><td>{ROLE[invite.role] ?? invite.role}</td><td><span className={`platform-status ${state === "accepted" ? "active" : state === "pending" ? "pending" : "suspended"}`}>{STATE_LABEL[state]}</span></td><td>{date(invite.expires_at)}</td><td>{state === "pending" && <RevokeButton organizationId={organizationId} inviteId={invite.id} />}</td></tr>; })}
    </tbody></table></div>}
  </div>;
}

export type ChannelStatus = { provider: string; state: string; simulated: boolean; last_state_change_at: string };

export function WhatsappSetupPanel({ organizationId, setup, channels }: { organizationId: string; setup: WhatsappSetup | null; channels: ChannelStatus[] }) {
  const [result, action, pending] = useActionState<ActionResult | null, FormData>(saveWhatsappSetup, null);
  const steps: [string, string, boolean][] = [
    ["businessVerified", "Empresa verificada na Meta", setup?.business_verified ?? false],
    ["numberRegistered", "Número oficial cadastrado e sem uso em outro WhatsApp", setup?.number_registered ?? false],
    ["templateApproved", "Modelo de mensagem aprovado", setup?.template_approved ?? false],
    ["operatorHasCredentials", "Credenciais entregues ao operador (nunca registradas aqui)", setup?.operator_has_credentials ?? false],
  ];
  return <form className="platform-form" action={action}>
    <input type="hidden" name="organizationId" value={organizationId} />
    <p className="muted">Este roteiro é do WhatsApp oficial (Meta Cloud API). A Evolution (gratuita, não oficial) é liberada pelo próprio gestor da igreja, na Central de Comunicação.</p>
    <div role="status"><strong>Estado real do canal (informado pelo backend)</strong>
      {channels.length ? <ul>{channels.map(c => <li key={`${c.provider}-${c.last_state_change_at}`}>{CHANNEL_PROVIDER[c.provider] ?? c.provider}: {channelStateLabel(c.state)}{c.simulated ? " (simulado)" : ""} · desde {date(c.last_state_change_at)}</li>)}</ul> : <p className="muted">Nenhum canal criado para esta igreja.</p>}
      <p className="muted">O roteiro abaixo é um controle manual e não comprova conexão: a conexão só vale quando o estado acima for “Conectado” em um canal não simulado.</p></div>
    <label className="form-field">Roteiro (controle manual)<select className="select" name="status" defaultValue={setup?.status ?? "not_started"}>{Object.entries(WHATSAPP_STATUS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select></label>
    <fieldset className="form-field"><legend>Roteiro oficial</legend>{steps.map(([name, label, checked]) => <label className="signup-check" key={name}><input type="checkbox" name={name} defaultChecked={checked} /> {label}</label>)}</fieldset>
    <label className="form-field">Anotações (sem tokens, senhas ou números pessoais)<textarea className="field" name="notes" rows={2} maxLength={500} defaultValue={setup?.notes ?? ""} /></label>
    <button className="button button-secondary button-sm" disabled={pending}>{pending ? "Salvando…" : "Salvar acompanhamento"}</button>
    <FormFeedback result={result} />
  </form>;
}
