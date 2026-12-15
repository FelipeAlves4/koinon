import { createHash, randomBytes } from "node:crypto";

/** COMMERCIAL LAUNCH 01 · regras puras do fluxo comercial manual (sem gateway). */
export const PLAN_LABELS: Record<string, string> = { essential: "Essencial", professional: "Profissional", premium: "Premium" };
export const INVITE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const INVITE_VALID_HOURS = 72;

/** Token de 256 bits para o link do convite. O banco só recebe o hash. */
export function newInviteToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashInviteToken(token) };
}
export function hashInviteToken(token: string): string { return createHash("sha256").update(token, "utf8").digest("hex"); }
export function invitePath(token: string): string { return `/convite/${token}`; }

const CONTRACT: Record<string, string> = {
  ok: "Contrato registrado. Aguardando a confirmação do Pix.",
  invalid_request: "Escolha um plano válido.",
  invalid_amount: "Informe um valor válido, em reais.",
  organization_not_found: "Igreja não encontrada.",
};
export const contractMessage = (code: string) => CONTRACT[code] ?? "Não foi possível registrar o contrato.";

const PAYMENT: Record<string, string> = {
  ok: "Pix confirmado. A igreja já pode ser ativada.",
  invalid_reference: "Informe a referência do Pix (código da transação ou comprovante).",
  contract_not_found: "Registre o contrato antes de confirmar o pagamento.",
};
export const paymentMessage = (code: string) => PAYMENT[code] ?? "Não foi possível confirmar o pagamento.";

const COMPLIMENTARY: Record<string, string> = {
  ok: "Cortesia registrada e igreja ativada sem cobrança.",
  invalid_request: "Informe um motivo de 10 a 500 caracteres e confirme a concessão.",
  contract_not_found: "Registre o contrato da igreja antes de conceder cortesia.",
  organization_not_found: "Igreja não encontrada.",
  plan_mismatch: "O plano do contrato não corresponde ao plano atual da igreja.",
  zero_value_contract_required: "A cortesia exige contrato de R$ 0,00 aguardando pagamento.",
  organization_not_pending: "A cortesia só pode ativar uma igreja pendente.",
  complimentary_access_already_active: "A igreja já tem uma cortesia ativa.",
  complimentary_access_not_active: "Não há cortesia ativa para revogar.",
};
export const complimentaryMessage = (code: string) => COMPLIMENTARY[code] ?? "Não foi possível atualizar a cortesia comercial.";

const INVITE: Record<string, string> = {
  ok: "Convite criado. Copie o link agora: ele não será exibido novamente.",
  invalid_email: "Informe um e-mail válido.",
  invalid_role: "Escolha uma função válida.",
  invalid_request: "Não foi possível criar o convite.",
  organization_not_found: "Igreja não encontrada.",
  administrator_target: "Contas de administração global não recebem vínculo com igrejas.",
};
export const inviteMessage = (code: string) => INVITE[code] ?? "Não foi possível criar o convite.";

/** Resposta ao aceitar o convite: única e genérica para qualquer recusa (sem revelar o motivo). */
export function acceptMessage(code: string): string {
  return code === "ok" ? "Convite aceito." : code === "not_authenticated" ? "Entre na sua conta para aceitar o convite."
    : "Este convite não é válido para esta conta. Ele pode ter expirado, sido usado ou ser de outro e-mail.";
}

const WHATSAPP: Record<string, string> = {
  ok: "Acompanhamento do WhatsApp salvo.",
  checklist_incomplete: "Para marcar o roteiro como concluído, todas as etapas precisam estar cumpridas.",
  invalid_request: "Revise a situação e as anotações.",
  organization_not_found: "Igreja não encontrada.",
};
export const whatsappMessage = (code: string) => WHATSAPP[code] ?? "Não foi possível salvar o acompanhamento.";
export const WHATSAPP_STATUS: Record<string, string> = {
  not_started: "Não iniciado", collecting_data: "Coletando dados", waiting_meta: "Aguardando a Meta",
  ready_to_connect: "Pronto para conectar", connected: "Roteiro concluído", blocked: "Bloqueado",
};

export const ACTIVATION_BLOCKED = "Confirme o Pix ou conceda cortesia administrativa para contrato de R$ 0,00 antes de ativar a igreja.";

/** Mesma regra do cadastro autônomo: senha longa, sem espaço nas pontas, dentro do limite do bcrypt (72 bytes). */
export function validateSignup(email: unknown, password: unknown, confirm: unknown): "ok" | "email" | "password_short" | "password_long" | "mismatch" {
  if (typeof email !== "string" || email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email.trim())) return "email";
  if (typeof password !== "string" || password.length < 10) return "password_short";
  if (new TextEncoder().encode(password).length > 72) return "password_long";
  if (password !== confirm) return "mismatch";
  return "ok";
}

const CHANNEL_STATE: Record<string, string> = { disconnected: "Desconectado", connecting: "Conectando", awaiting_pairing: "Aguardando pareamento", connected: "Conectado", degraded: "Instável", failed: "Falhou" };
export const channelStateLabel = (state: string) => CHANNEL_STATE[state] ?? "Desconhecido";
export const CHANNEL_PROVIDER: Record<string, string> = { cloud: "WhatsApp oficial (Meta)", evolution: "Evolution (indisponível comercialmente)", mock: "Simulado" };
