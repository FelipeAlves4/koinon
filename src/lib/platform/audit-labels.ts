/** Portuguese labels for the administrative audit trail (the stored action codes stay in English). */
const ACTIONS: Record<string, string> = {
  membership_assigned: "Vínculo atribuído",
  membership_revoked: "Vínculo revogado",
  organization_created: "Igreja cadastrada",
  organization_updated: "Igreja atualizada",
  organization_status_changed: "Situação da igreja alterada",
  congregation_created: "Congregação cadastrada",
  congregation_updated: "Congregação atualizada",
  commercial_contract_recorded: "Contrato registrado",
  commercial_payment_confirmed: "Pix confirmado",
  commercial_courtesy_granted: "Cortesia comercial concedida",
  commercial_courtesy_revoked: "Cortesia comercial revogada",
  organization_invite_created: "Convite criado",
  organization_invite_revoked: "Convite revogado",
  organization_invite_accepted: "Convite aceito",
  whatsapp_setup_updated: "WhatsApp oficial atualizado",
};
const ROLES: Record<string, string> = { gestor: "Gestor", lider: "Líder", colaborador: "Colaborador" };
const STATUSES: Record<string, string> = { active: "Ativa", pending: "Pendente", suspended: "Suspensa" };
const PLANS: Record<string, string> = { essential: "Essencial", professional: "Profissional", premium: "Premium" };

export function auditActionLabel(action: string): string {
  return ACTIONS[action] ?? "Ação administrativa";
}

/** One short line from the safe, known detail keys; never prints identifiers or free text. */
export function auditDetailLabel(details: Record<string, unknown> | null | undefined): string {
  if (!details) return "";
  const parts: string[] = [];
  const text = (value: unknown, map: Record<string, string>) => typeof value === "string" ? map[value] : undefined;
  const role = text(details.role, ROLES); if (role) parts.push(`Função: ${role}`);
  const status = text(details.status, STATUSES); if (status) parts.push(`Situação: ${status}`);
  const plan = text(details.plan_code, PLANS); if (plan) parts.push(`Plano: ${plan}`);
  if (details.active === false) parts.push("Acesso revogado");
  return parts.join(" · ");
}
