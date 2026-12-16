import type { WhatsAppAudience, WhatsAppMessage } from "@/domain/whatsapp";

export type CampaignFormValues = {
  name: string; provider: "cloud" | "evolution"; channelId: string;
  message: WhatsAppMessage; audience: WhatsAppAudience;
  scheduleMode: "immediate" | "scheduled"; scheduleLocal: string;
};

/**
 * Conteúdo do formulário de campanha que vai para o rascunho. A revisão e a autorização agem sobre o
 * rascunho salvo: se a assinatura da tela difere da salva, o que se vê não é o que seria enviado.
 */
export function campaignFormSignature(values: CampaignFormValues): string {
  const { name, provider, channelId, message, audience, scheduleMode, scheduleLocal } = values;
  return JSON.stringify([name.trim(), provider, channelId, message, audience, scheduleMode, scheduleLocal]);
}

/** O que ainda falta para o rascunho poder ser salvo, em linguagem da tela. Lista vazia libera o botão. */
export function campaignDraftBlockers({ name, message, audience }: Pick<CampaignFormValues, "name" | "message" | "audience">): string[] {
  const missing: string[] = [];
  if (name.trim().length < 3) missing.push("um nome com pelo menos 3 letras");
  if (message.kind === "livre" && !message.body.trim()) missing.push("a mensagem");
  if ("personIds" in audience && audience.personIds.length === 0) missing.push("pelo menos um destinatário");
  return missing;
}

/** Pendências da etapa 1 (mensagem), 2 (destinatários) ou 3 (agendamento) do fluxo de criação. */
export function campaignStepBlockers(step: number, values: CampaignFormValues): string[] {
  if (step === 3) return values.scheduleMode === "scheduled" && !values.scheduleLocal ? ["a data e o horário"] : [];
  const audienceItem = "pelo menos um destinatário";
  return campaignDraftBlockers(values).filter(item => (item === audienceItem) === (step === 2));
}
