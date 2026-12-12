/** Pedidos de titulares (LGPD art. 18). Rótulos em português; os códigos são os do banco. */
export const REQUEST_TYPES = [
  { id: "confirmation", label: "Confirmar se tratam meus dados" },
  { id: "access", label: "Acessar meus dados" },
  { id: "correction", label: "Corrigir dados incompletos ou incorretos" },
  { id: "portability", label: "Portabilidade dos dados" },
  { id: "consent_revocation", label: "Revogar um consentimento" },
  { id: "anonymization", label: "Anonimizar dados" },
  { id: "blocking", label: "Bloquear dados" },
  { id: "deletion", label: "Eliminar dados" },
  { id: "sharing_information", label: "Saber com quem meus dados foram compartilhados" },
  { id: "automated_decision_review", label: "Revisão de decisão automatizada" },
] as const;

export const REQUEST_SCOPES = [
  { id: "account", label: "Minha conta de usuário no Salmo23", help: "Encerrar a conta e tratar os dados que o Salmo23 mantém como controlador." },
  { id: "church_link", label: "Meu vínculo com uma igreja", help: "Deixar de ter acesso aos dados da igreja. Não apaga, por si só, os registros dela." },
  { id: "organization_records", label: "Registros que uma igreja mantém sobre mim", help: "A igreja é a controladora: o pedido é encaminhado a ela." },
] as const;

export const REQUEST_STATUS_LABEL: Record<string, string> = {
  received: "Recebido",
  identity_verification: "Verificando identidade",
  in_review: "Em análise",
  awaiting_controller: "Aguardando a igreja controladora",
  completed: "Concluído",
  denied: "Negado, com justificativa",
  cancelled: "Cancelado",
};

export const OPEN_STATUSES = ["received", "identity_verification", "in_review", "awaiting_controller"];

const TYPE_IDS = new Set<string>(REQUEST_TYPES.map(item => item.id));
const SCOPE_IDS = new Set<string>(REQUEST_SCOPES.map(item => item.id));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type RequestInput = { type: string; scope: string; organizationId: string | null; details: string | null };

/** Valida o formulário no servidor. Para a conta, a organização é ignorada; para igreja, é obrigatória. */
export function parseRequestForm(form: { get(name: string): FormDataEntryValue | null }): RequestInput | null {
  const type = String(form.get("type") ?? ""), scope = String(form.get("scope") ?? "");
  if (!TYPE_IDS.has(type) || !SCOPE_IDS.has(scope)) return null;
  const rawOrg = String(form.get("organization") ?? "");
  if (scope !== "account" && !UUID.test(rawOrg)) return null;
  const details = String(form.get("details") ?? "").trim();
  if (details.length > 1000) return null;
  return { type, scope, organizationId: scope === "account" ? null : rawOrg, details: details || null };
}
