import { z } from "zod";

export const consentPurposes = ["acolhimento", "eventos", "comunicados"] as const;
export type ConsentPurpose = (typeof consentPurposes)[number];
export const purposeLabels: Record<ConsentPurpose, string> = { acolhimento: "Acolhimento", eventos: "Eventos", comunicados: "Comunicados" };

export const messageSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("template"), templateId: z.uuid(), texts: z.record(z.string().regex(/^[0-9]{1,2}$/), z.string().trim().max(60)) }),
  z.strictObject({ kind: z.literal("livre"), purpose: z.enum(consentPurposes), body: z.string().trim().min(1).max(800) }),
]);
export const audienceSchema = z.union([
  z.strictObject({ personIds: z.array(z.uuid()).min(1).max(500) }),
  z.strictObject({ status: z.enum(["membro", "visitante", "todos"]), congregationIds: z.array(z.uuid()).max(100) }),
]);
export type WhatsAppMessage = z.infer<typeof messageSchema>;
export type WhatsAppAudience = z.infer<typeof audienceSchema>;

export type WhatsAppConnection = {
  waba_id: string; phone_number_id: string; display_phone: string | null; verified_name: string | null; quality_rating: string | null;
  state: "pendente" | "conectado" | "erro" | "desconectado"; mocked: boolean; paused: boolean; per_minute_limit: number; daily_limit: number;
  last_check_at: string | null; last_error: string | null; last_webhook_at: string | null;
};
export type WhatsAppTemplate = { id: string; name: string; language: string; category: "utility" | "marketing"; purpose: ConsentPurpose; body: string; variables: string[] };
export type WhatsAppChannel = { id: string; provider: "mock" | "cloud" | "evolution"; state: string; sending_paused: boolean; connected_phone: string | null };
export type WhatsAppCampaign = {
  id: string; name: string; kind: "template" | "livre"; template_name: string | null; purpose: ConsentPurpose; author: string;
  created_at: string; cancelled_at: string | null; eligible: number; excluded: Record<string, number>; statuses: Record<string, number>; mocked: boolean;
  channel_id?: string | null; paused_at?: string | null; provider?: string; scheduled_at?: string | null; schedule_timezone?: string | null; authorized_at?: string | null;
  lifecycle_state?: "scheduled" | "processing" | "paused" | "cancelled" | "completed";
};
export type WhatsAppPreview = { eligible: number; excluded: Record<string, number>; sample: string | null; purpose: ConsentPurpose };

export const connectionStateLabels = { pendente: "Aguardando validação", conectado: "Conectado", erro: "Com erro", desconectado: "Desconectado" } as const;

export const exclusionLabels: Record<string, string> = {
  sem_consentimento: "Sem autorização para esta finalidade",
  descadastrado: "Pediu para não receber",
  arquivado: "Cadastro arquivado",
  telefone_invalido: "Sem telefone válido",
  telefone_repetido: "Telefone repetido no público",
  fora_da_janela: "Fora da janela de 24 horas",
  nao_encontrado: "Cadastro não encontrado",
};

// Order matters: it is the order shown in the history. "Aceita" is not delivery.
export const statusLabels: [string, string][] = [
  ["pendente", "Na fila"], ["processando", "Processando"], ["aceita", "Aceita pela API"], ["enviada", "Enviada"],
  ["entregue", "Entregue"], ["lida", "Lida"], ["falhou", "Falhou"], ["resultado_incerto", "Resultado incerto"],
  ["bloqueada_por_consentimento", "Bloqueada"], ["cancelada", "Cancelada"],
];

export const hasWork = (campaign: WhatsAppCampaign) => Boolean(campaign.statuses.pendente || campaign.statuses.processando);
