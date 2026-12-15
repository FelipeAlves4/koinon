/** Contracts and labels of the Communication Center (Phase 02). No provider details live here. */
export type ChannelState = "disconnected" | "connecting" | "awaiting_pairing" | "connected" | "degraded" | "failed";
export type MessageState = "pending" | "processing" | "accepted" | "sent" | "delivered" | "read" | "failed" | "delivery_unknown" | "cancelled";
export type Purpose = "acolhimento" | "eventos" | "comunicados";

export type Channel = {
  id: string; provider: string; state: ChannelState; simulated: boolean;
  lastChangeAt: string | null; lastFailure: string | null;
  phoneNumber?: string | null; sendingPaused?: boolean;
  capabilities: { qrPairing: boolean; deliveryReceipts: boolean; officialApi: boolean } | null;
};
export type ChannelMessage = {
  id: string; direction: "outbound" | "inbound"; state: MessageState; simulated: boolean;
  purpose: Purpose | null; recipient: string | null; contentStored: false; length: number | null;
  failure: string | null; createdAt: string; updatedAt: string;
};
export type ActivityItem = {
  id: string; type: string; description: string; state: string | null; messageId: string | null; createdAt: string;
};
export type Page<T> = { items: T[]; nextCursor: string | null; limit: number };
export type Summary = { simulated: boolean; processed: number; delivered: number; pending: number; failed: number; uncertain: number; received: number };
export type Recipient = { id: string; name: string };
export type Template = {
  id: string; name: string; language: string; category: string; purpose: Purpose; body: string; textPositions: number[];
};
export type Pairing = { code: string; simulated: boolean; expiresAt: string | null };

export const channelStateLabels: Record<ChannelState, string> = {
  disconnected: "Desconectado", connecting: "Conectando", awaiting_pairing: "Aguardando pareamento",
  connected: "Conectado", degraded: "Conexão instável", failed: "Falha na conexão",
};
export const messageStateLabels: Record<MessageState, string> = {
  pending: "Pendente", processing: "Processando", accepted: "Aceita", sent: "Enviada", delivered: "Entregue",
  read: "Lida", failed: "Falhou", delivery_unknown: "Entrega incerta", cancelled: "Cancelada",
};
export type SendFeedback = { tone: "ok" | "warn" | "error"; text: string };
/** What the screen says after the server answered a send. A 2xx only means the request was recorded: the state decides the message. */
export function sendFeedback(state: string, failure: string | null | undefined, ok: string): SendFeedback {
  if (state === "failed") return { tone: "error", text: `Não enviada: ${failure ?? "o provedor recusou o envio."} Nada foi entregue.` };
  if (state === "delivery_unknown") return { tone: "warn", text: "Não sabemos se foi entregue. Confira o histórico e não reenvie sem conferir." };
  if (state === "cancelled") return { tone: "error", text: "O envio foi cancelado. Nada foi entregue." };
  if (state === "pending" || state === "processing") return { tone: "warn", text: "Envio em andamento. O resultado aparece no histórico." };
  return { tone: "ok", text: ok };
}
/** Inbound rows are real unless the channel is simulated. */
export const inboundLabel = (simulated: boolean) => (simulated ? "Recebida (simulada)" : "Recebida");
export const purposeLabels: Record<Purpose, string> = { acolhimento: "Acolhimento", eventos: "Eventos", comunicados: "Comunicados" };
export const activityKindLabels: Record<string, string> = {
  channel_created: "Conexão criada", pairing_requested: "Pareamento solicitado", state_changed: "Estado alterado",
  disconnected: "Desconexão", message_submitted: "Envio solicitado", message_accepted: "Mensagem aceita",
  message_sent: "Mensagem enviada", message_delivered: "Mensagem entregue", message_read: "Mensagem lida",
  message_failed: "Falha no envio", message_uncertain: "Entrega incerta", message_received: "Mensagem recebida",
  reconciled: "Conferência automática",
};

export const MAX_TEXT = 1000;
export const MAX_TEMPLATE_TEXT = 60;

/** Official Meta Cloud API channel: templates outside the 24 h window, free text only inside it. */
export const isOfficial = (channel: Channel) => channel.provider === "cloud";
export function providerLabel(channel: Channel): string {
  if (channel.simulated) return "WhatsApp simulado";
  if (channel.provider === "cloud") return "WhatsApp oficial (Meta Cloud API)";
  if (channel.provider === "evolution") return "WhatsApp (modo não oficial)";
  return "WhatsApp";
}
/** Template body with its numbered positions shown as lacunas, never filled with member data. */
export const templatePreview = (body: string) => body.replace(/\{\{(\d+)\}\}/g, "[$1]");

/** A connection still occupying the organization's slot (a disconnected or failed one frees it). */
export const isLive = (channel: Channel) => channel.state !== "disconnected" && channel.state !== "failed";
export const canPair = (channel: Channel) =>
  Boolean(channel.capabilities?.qrPairing) && (channel.state === "awaiting_pairing" || channel.state === "connecting" || channel.state === "degraded" || (channel.provider === "evolution" && channel.state === "disconnected"));
export const canDisconnect = (channel: Channel) => channel.state !== "disconnected";
export const canSend = (channel: Channel) => channel.state === "connected" && !channel.sendingPaused;
/** Messages that a simulated receipt can still move forward. */
export const canSimulateReceipt = (state: MessageState) => state === "accepted" || state === "sent" || state === "delivery_unknown";

/** The connection the center works on: the live one, otherwise the most recent. */
export function currentChannel(channels: Channel[]): Channel | null {
  return channels.find(isLive) ?? channels[0] ?? null;
}

export type Action = "create" | "pair" | "send" | "reconnect";
export function contextualAction(channel: Channel | null): { action: Action; label: string } {
  if (!channel) return { action: "create", label: "Criar conexão" };
  if (channel.state === "connected") return { action: "send", label: "Enviar uma mensagem" };
  if (canPair(channel)) return { action: "pair", label: "Parear conexão" };
  return { action: "reconnect", label: "Criar nova conexão" };
}

export function failureText(channel: Channel): string | null {
  if (channel.state === "degraded") return "A conexão está instável, mas ainda não foi encerrada. Atualize o estado em instantes.";
  if (channel.state === "failed") return "Não foi possível manter a conexão. Crie uma nova conexão para continuar.";
  return null;
}

export function formatWhen(value: string | null): string {
  return value ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—";
}

export function secondsLeft(expiresAt: string | null, now: number): number | null {
  if (!expiresAt) return null;
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000));
}

/** One idempotency key per send intent: reused while the same request may still be in flight. */
export function createSendIntent(newKey: () => string = () => crypto.randomUUID()) {
  let current: { signature: string; key: string } | null = null;
  return {
    keyFor(signature: string) {
      if (!current || current.signature !== signature) current = { signature, key: newKey() };
      return current.key;
    },
    reset() { current = null; },
  };
}
