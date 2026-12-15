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
  if (process.env.KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED !== "true") {
    return { ok: false, message: "A autorização de disparos está desativada neste ambiente." };
  }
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
  if (process.env.KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED !== "true") {
    return { ok: false, message: "A autorização de disparos está desativada neste ambiente." };
  }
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

export type CampaignDraftInput = {
  id: string | null; name: string; provider: "cloud" | "evolution"; channelId: string | null;
  message: unknown; audience: unknown; scheduledAt: string | null; scheduleTimezone: string | null;
};

const draftFeatureEnabled = () => process.env.KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED === "true";

export async function saveCampaignDraft(organizationId: string, draft: CampaignDraftInput): Promise<WhatsAppResult<string>> {
  const m = messageSchema.safeParse(draft.message), a = audienceSchema.safeParse(draft.audience);
  const title = z.string().trim().min(3).max(100).safeParse(draft.name);
  if (!draftFeatureEnabled()) return { ok: false, message: "Rascunhos de campanha estão indisponíveis neste ambiente." };
  if (!uuid(organizationId) || (draft.id && !uuid(draft.id)) || !title.success || !m.success || !a.success
      || !["cloud", "evolution"].includes(draft.provider)
      || (draft.channelId && !uuid(draft.channelId))
      || (draft.scheduledAt && (!Number.isFinite(Date.parse(draft.scheduledAt)) || !draft.scheduleTimezone))) return invalid;
  if (draft.provider === "evolution" && m.data.kind !== "livre") return { ok: false, message: "A Evolution aceita campanhas de texto livre." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_whatsapp_campaign_draft", {
    p_organization_id: organizationId, p_draft_id: draft.id, p_name: title.data,
    p_provider: draft.provider, p_channel_id: draft.channelId, p_message: m.data,
    p_audience: a.data, p_scheduled_at: draft.scheduledAt, p_schedule_timezone: draft.scheduleTimezone,
  });
  if (error) return { ok: false, message: error.message.includes("person not found")
    ? "Uma pessoa selecionada não pertence a esta organização. Revise a seleção."
    : "Não foi possível salvar o rascunho. Confira sua seleção e tente novamente." };
  revalidatePath("/area/comunicacao");
  return { ok: true, data: data as string };
}

export async function reviewCampaignDraft(organizationId: string, draftId: string): Promise<WhatsAppResult<WhatsAppPreview>> {
  if (!draftFeatureEnabled() || !uuid(organizationId) || !uuid(draftId)) return invalid;
  return call("review_whatsapp_campaign_draft", { p_organization_id: organizationId, p_draft_id: draftId }, false);
}

export async function authorizeCampaignDraft(organizationId: string, draftId: string, expectedEligible: number): Promise<WhatsAppResult<{ campaignId: string; state: string }>> {
  if (process.env.KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED !== "true") {
    return { ok: false, message: "A autorização de disparos está desativada neste ambiente." };
  }
  if (!uuid(organizationId) || !uuid(draftId) || !Number.isInteger(expectedEligible) || expectedEligible < 1) return invalid;
  return call("authorize_whatsapp_campaign_draft", {
    // The database owns a private idempotency key and binds the created campaign
    // to this draft id; retries recover the same operation without trusting a client key.
    p_organization_id: organizationId, p_draft_id: draftId,
    p_expected_eligible: expectedEligible, p_confirm: true,
  });
}

export async function deleteCampaignDraft(organizationId: string, draftId: string): Promise<WhatsAppResult<boolean>> {
  if (!draftFeatureEnabled() || !uuid(organizationId) || !uuid(draftId)) return invalid;
  return call("delete_whatsapp_campaign_draft", { p_organization_id: organizationId, p_draft_id: draftId });
}
