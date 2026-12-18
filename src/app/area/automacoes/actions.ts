"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { consentPurposes, flowTriggers } from "@/lib/flow";
import { createClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();
const raw = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const optionalTime = (value: string) => value ? z.string().regex(/^\d{2}:\d{2}$/).safeParse(value) : { success: true as const, data: null };
const optionalDateTime = (value: string) => {
  if (!value) return { success: true as const, data: null };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return { success: false as const };
  const date = new Date(`${value}:00-03:00`);
  return Number.isNaN(date.getTime()) ? { success: false as const } : { success: true as const, data: date.toISOString() };
};
const refresh = () => { revalidatePath("/area/automacoes"); revalidatePath("/area"); };

export async function saveFlowAutomation(form: FormData) {
  const id = raw(form, "id") ? uuid.safeParse(raw(form, "id")) : { success: true as const, data: null };
  const organizationId = uuid.safeParse(raw(form, "organizationId")); const templateId = uuid.safeParse(raw(form, "templateId"));
  const trigger = z.enum(flowTriggers).safeParse(raw(form, "trigger")); const purpose = z.enum(consentPurposes).safeParse(raw(form, "consentPurpose"));
  const name = z.string().trim().min(3).max(120).safeParse(raw(form, "name")); const recipientStatus = z.enum(["visitante", "membro", "todos"]).safeParse(raw(form, "recipientStatus"));
  const delay = z.coerce.number().int().min(0).max(10080).safeParse(raw(form, "delayMinutes")); const sendTime = optionalTime(raw(form, "sendTime")); const scheduledAt = optionalDateTime(raw(form, "scheduledAt")); const active = z.enum(["true", "false"]).safeParse(raw(form, "active"));
  if (!id.success || !organizationId.success || !templateId.success || !trigger.success || !purpose.success || !name.success || !recipientStatus.success || !delay.success || !sendTime.success || !scheduledAt.success || !active.success || (trigger.data === "programado" && !scheduledAt.data)) throw new Error("Revise os dados da automação e informe data e horário quando o gatilho for programado.");
  const s = await createClient();
  if (trigger.data === "semanal") {
    const day = z.coerce.number().int().min(0).max(6).safeParse(raw(form, "weeklyDay"));
    const rawChannelId = raw(form, "channelId");
    const channelId = rawChannelId ? uuid.safeParse(rawChannelId) : { success: true as const, data: null };
    const recipients = [...new Set(form.getAll("recipientId").map(String))];
    const recipientIds = z.array(uuid).max(20).safeParse(recipients);
    if (!day.success || !channelId.success || !sendTime.data || !recipientIds.success || (active.data === "true" && (!channelId.data || recipientIds.data.length < 1))) throw new Error("Escolha dia e horário; uma rotina ativa exige canal autorizado e ao menos uma pessoa elegível, com limite de 20.");
    const { error } = await s.rpc("save_weekly_flow_automation", { p_automation_id: id.data, p_organization_id: organizationId.data, p_name: name.data, p_template_id: templateId.data, p_consent_purpose: purpose.data, p_weekly_day: day.data, p_send_time: sendTime.data, p_person_ids: recipientIds.data, p_channel_id: channelId.data, p_active: active.data === "true" });
    if (error) throw new Error("Não foi possível salvar. Confirme o modelo, o consentimento e a elegibilidade dos destinatários.");
    refresh();
    return;
  }
  const { error } = await s.rpc("save_flow_automation", { p_automation_id: id.data, p_organization_id: organizationId.data, p_name: name.data, p_trigger: trigger.data, p_recipient_status: recipientStatus.data, p_template_id: templateId.data, p_consent_purpose: purpose.data, p_delay_minutes: delay.data, p_send_time: sendTime.data, p_scheduled_at: scheduledAt.data, p_active: active.data === "true" });
  if (error) throw new Error("Não foi possível salvar a automação. Verifique o modelo, o consentimento e seu vínculo de gestor.");
  refresh();
}

export type RemoveResult = { ok: boolean; message: string };
/** Exclui (sem histórico) ou arquiva (com histórico) uma automação. Nunca despacha mensagens pendentes: elas são canceladas. */
export async function removeFlowAutomation(form: FormData): Promise<RemoveResult> {
  const automationId = uuid.safeParse(raw(form, "automationId")); const organizationId = uuid.safeParse(raw(form, "organizationId"));
  if (!automationId.success || !organizationId.success) return { ok: false, message: "Automação inválida." };
  const s = await createClient();
  const { data, error } = await s.rpc("remove_flow_automation", { p_automation_id: automationId.data, p_organization_id: organizationId.data });
  if (error) {
    const processing = error.message.includes("automation processing");
    return { ok: false, message: processing ? "Há mensagens sendo processadas agora. Tente novamente em alguns instantes." : "Não foi possível remover esta automação. Ela pode já ter sido removida ou seu acesso mudou." };
  }
  refresh();
  const result = data as { outcome?: string; cancelledMessages?: number } | null;
  const pending = result?.cancelledMessages ? ` ${result.cancelledMessages} mensagem(ns) pendente(s) foram canceladas e nada foi enviado.` : "";
  return result?.outcome === "archived"
    ? { ok: true, message: `Automação arquivada: ela já tem histórico de envios, que foi preservado.${pending}` }
    : { ok: true, message: `Automação excluída.${pending}` };
}

export async function duplicateFlowAutomation(form: FormData) { const automationId = uuid.safeParse(raw(form, "automationId")); const organizationId = uuid.safeParse(raw(form, "organizationId")); if (!automationId.success || !organizationId.success) throw new Error("Automação inválida."); const s = await createClient(); const { error } = await s.rpc("duplicate_flow_automation", { p_automation_id: automationId.data, p_organization_id: organizationId.data }); if (error) throw new Error("Não foi possível duplicar a automação."); refresh(); }
export async function setFlowAutomationActive(form: FormData) { const automationId = uuid.safeParse(raw(form, "automationId")); const organizationId = uuid.safeParse(raw(form, "organizationId")); const active = z.enum(["true", "false"]).safeParse(raw(form, "active")); if (!automationId.success || !organizationId.success || !active.success) throw new Error("Automação inválida."); const s = await createClient(); const { error } = await s.rpc("set_flow_automation_active", { p_automation_id: automationId.data, p_organization_id: organizationId.data, p_active: active.data === "true" }); if (error) throw new Error("Não foi possível alterar a automação. O modelo precisa estar ativo."); refresh(); }
export async function cancelFlowMessage(form: FormData) { const messageId = uuid.safeParse(raw(form, "messageId")); const organizationId = uuid.safeParse(raw(form, "organizationId")); if (!messageId.success || !organizationId.success) throw new Error("Mensagem inválida."); const s = await createClient(); const { error } = await s.rpc("cancel_flow_message", { p_message_id: messageId.data, p_organization_id: organizationId.data }); if (error) throw new Error("A mensagem não pode mais ser cancelada."); refresh(); }
export async function simulateFlowMessages(form: FormData) { const organizationId = uuid.safeParse(raw(form, "organizationId")); if (!organizationId.success) throw new Error("Organização inválida."); const s = await createClient(); const { error } = await s.rpc("simulate_flow_messages", { p_organization_id: organizationId.data, p_limit: 20 }); if (error) throw new Error("A simulação não pôde ser executada."); refresh(); }
