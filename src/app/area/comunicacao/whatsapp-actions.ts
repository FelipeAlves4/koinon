"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audienceSchema, messageSchema, type WhatsAppPreview } from "@/domain/whatsapp";
import { createClient } from "@/lib/supabase/server";

export type WhatsAppResult<T = null> = { ok: true; data: T } | { ok: false; message: string };

// Authorization lives in the RPCs: each checks the active manager membership and
// that every ID belongs to that organization. The number is never sent from here.
const messages: Record<string, string> = {
  "active organization manager required": "Sua conta não tem vínculo de gestor nesta organização.",
  "whatsapp not connected": "O WhatsApp desta organização não está conectado.",
  "approved template required": "Escolha um modelo aprovado e ativo.",
  "invalid template variable": "Preencha cada campo do modelo com até 60 caracteres, sem quebra de linha.",
  "invalid message": "Revise a mensagem.",
  "invalid audience": "Selecione o público.",
  "audience too large": "O público passa de 1.000 pessoas. Filtre por congregação ou perfil.",
  "audience changed": "A quantidade de destinatários mudou. Confira novamente antes de confirmar.",
  "no eligible recipient": "Nenhuma pessoa deste público pode receber a mensagem.",
  "person not found": "Uma das pessoas não pertence a esta organização.",
};
const invalid = { ok: false as const, message: "Solicitação inválida. Recarregue a página." };
const uuid = (value: string) => z.uuid().safeParse(value).success;

async function call<T>(name: string, args: Record<string, unknown>, refresh = true): Promise<WhatsAppResult<T>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    const known = Object.keys(messages).find(key => error.message.includes(key));
    return { ok: false, message: known ? messages[known] : "Não foi possível concluir. Tente novamente." };
  }
  if (refresh) revalidatePath("/area/comunicacao");
  return { ok: true, data: data as T };
}

export async function previewCampaign(organizationId: string, message: unknown, audience: unknown): Promise<WhatsAppResult<WhatsAppPreview>> {
  const m = messageSchema.safeParse(message), a = audienceSchema.safeParse(audience);
  if (!uuid(organizationId) || !m.success || !a.success) return { ok: false, message: "Revise a mensagem e o público." };
  return call("preview_whatsapp_campaign", { p_organization_id: organizationId, p_message: m.data, p_audience: a.data }, false);
}

export async function createCampaign(organizationId: string, requestKey: string, name: string, message: unknown, audience: unknown, expected: number): Promise<WhatsAppResult<string>> {
  const m = messageSchema.safeParse(message), a = audienceSchema.safeParse(audience);
  const title = z.string().trim().min(3).max(100).safeParse(name);
  if (!title.success) return { ok: false, message: "Dê um nome ao disparo (3 a 100 caracteres)." };
  if (!uuid(organizationId) || !uuid(requestKey) || !m.success || !a.success || !Number.isInteger(expected)) return invalid;
  return call("create_whatsapp_campaign", { p_organization_id: organizationId, p_request_key: requestKey, p_name: title.data, p_message: m.data, p_audience: a.data, p_expected_eligible: expected });
}

export async function previewEvolutionCampaign(organizationId: string, channelId: string, message: unknown, audience: unknown): Promise<WhatsAppResult<WhatsAppPreview>> {
  const m = messageSchema.safeParse(message), a = audienceSchema.safeParse(audience);
  if (!uuid(organizationId) || !uuid(channelId) || !m.success || m.data.kind !== "livre" || !a.success) return { ok: false, message: "Revise a mensagem, o canal e o público." };
  return call("preview_evolution_whatsapp_campaign", { p_organization_id: organizationId, p_channel_id: channelId, p_message: m.data, p_audience: a.data }, false);
}

export async function createEvolutionCampaign(organizationId: string, channelId: string, requestKey: string, name: string, message: unknown, audience: unknown, expected: number): Promise<WhatsAppResult<string>> {
  const m = messageSchema.safeParse(message), a = audienceSchema.safeParse(audience);
  const title = z.string().trim().min(3).max(100).safeParse(name);
  if (!title.success) return { ok: false, message: "Dê um nome ao disparo (3 a 100 caracteres)." };
  if (!uuid(organizationId) || !uuid(channelId) || !uuid(requestKey) || !m.success || m.data.kind !== "livre" || !a.success || !Number.isInteger(expected)) return invalid;
  return call("create_evolution_whatsapp_campaign", { p_organization_id: organizationId, p_channel_id: channelId, p_request_key: requestKey, p_name: title.data, p_message: m.data, p_audience: a.data, p_expected_eligible: expected });
}

export async function setEvolutionCampaignPaused(organizationId: string, campaignId: string, paused: boolean): Promise<WhatsAppResult<boolean>> {
  if (!uuid(organizationId) || !uuid(campaignId) || typeof paused !== "boolean") return invalid;
  return call("set_evolution_whatsapp_campaign_paused", { p_organization_id: organizationId, p_campaign_id: campaignId, p_paused: paused });
}

export async function cancelCampaign(organizationId: string, campaignId: string): Promise<WhatsAppResult<number>> {
  if (!uuid(organizationId) || !uuid(campaignId)) return invalid;
  return call("cancel_whatsapp_campaign", { p_organization_id: organizationId, p_campaign_id: campaignId });
}

export async function setConnection(organizationId: string, action: "pause" | "resume" | "check" | "disconnect"): Promise<WhatsAppResult> {
  if (!uuid(organizationId) || !["pause", "resume", "check", "disconnect"].includes(action)) return invalid;
  return call("set_whatsapp_connection", { p_organization_id: organizationId, p_action: action });
}
