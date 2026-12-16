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
