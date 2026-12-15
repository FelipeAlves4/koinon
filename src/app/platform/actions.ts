"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdministrator } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { membershipOutcome } from "@/lib/platform/membership-messages";
import { ACTIVATION_BLOCKED, INVITE_VALID_HOURS, complimentaryMessage, contractMessage, invitePath, inviteMessage, newInviteToken, paymentMessage, whatsappMessage } from "@/lib/platform/commercial";

/** Server actions answer with a result, never with a thrown error: a throw becomes the generic Next.js error screen. */
export type ActionResult = { ok: boolean; message: string; values?: Record<string, string> };
const fail = (message: string): ActionResult => ({ ok: false, message });
const done = (message: string): ActionResult => ({ ok: true, message });

const organizationSchema = z.object({
  id: z.string().uuid().optional(), name: z.string().trim().min(1).max(160), tradingName: z.string().trim().max(160).optional(),
  responsibleName: z.string().trim().max(160).optional(), contactEmail: z.string().trim().email().or(z.literal("")),
  contactPhone: z.string().trim().max(32).optional(), city: z.string().trim().max(100).optional(), state: z.string().trim().max(2).optional(),
  planCode: z.enum(["essential", "professional", "premium"]),
});
const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

export async function saveOrganization(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requirePlatformAdministrator();
  const parsed = organizationSchema.safeParse({ id: text(formData, "id") || undefined, name: text(formData, "name"), tradingName: text(formData, "tradingName"), responsibleName: text(formData, "responsibleName"), contactEmail: text(formData, "contactEmail"), contactPhone: text(formData, "contactPhone"), city: text(formData, "city"), state: text(formData, "state").toUpperCase(), planCode: text(formData, "planCode") });
  if (!parsed.success) return fail("Revise os campos obrigatórios da igreja: nome, plano e um e-mail de contato válido.");
  const p = parsed.data, s = await createClient();
  const args = { p_name:p.name,p_trading_name:p.tradingName||null,p_responsible_name:p.responsibleName||null,p_contact_email:p.contactEmail||null,p_contact_phone:p.contactPhone||null,p_city:p.city||null,p_state:p.state||null,p_plan_code:p.planCode };
  const result = p.id ? await s.rpc("update_organization_administration", { p_organization_id:p.id, ...args }) : await s.rpc("create_organization", args);
  if (result.error) return fail("Não foi possível salvar a igreja. Confira os dados e tente novamente.");
  revalidatePath("/platform"); revalidatePath("/platform/igrejas");
  return done(p.id ? "Igreja atualizada." : "Igreja cadastrada.");
}

export async function setOrganizationStatus(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requirePlatformAdministrator();
  const id = z.string().uuid().safeParse(text(formData, "organizationId")), status = z.enum(["active","pending","suspended"]).safeParse(text(formData,"status"));
  if (!id.success || !status.success) return fail("Escolha uma situação válida.");
  const s = await createClient(), { error } = await s.rpc("change_organization_status", { p_organization_id:id.data,p_status:status.data });
  if (error) return fail(error.message.includes("payment not confirmed") ? ACTIVATION_BLOCKED : "Não foi possível alterar a situação.");
  revalidatePath("/platform"); revalidatePath(`/platform/igrejas/${id.data}`);
  return done("Situação atualizada.");
}

export async function saveCongregation(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requirePlatformAdministrator();
  const org = z.string().uuid().safeParse(text(formData,"organizationId")), id = z.string().uuid().safeParse(text(formData,"id")), name=z.string().trim().min(1).max(160).safeParse(text(formData,"name"));
  if (!org.success || !name.success) return fail("Informe o nome da congregação (até 160 caracteres).");
  const s = await createClient(), { error } = await s.rpc("save_congregation", {p_congregation_id:id.success?id.data:null,p_organization_id:org.data,p_name:name.data,p_city:text(formData,"city")||null,p_state:text(formData,"state").toUpperCase()||null,p_active:text(formData,"active")!=="false"});
  if (error) return fail("Não foi possível salvar a congregação.");
  revalidatePath("/platform"); revalidatePath(`/platform/igrejas/${org.data}`);
  return done("Congregação salva.");
}

const membershipSchema = z.object({
  organizationId: z.string().uuid("Escolha a igreja."),
  email: z.string().trim().toLowerCase().min(3, "Informe o e-mail da conta.").max(254, "E-mail longo demais.").email("Informe um e-mail válido."),
  role: z.enum(["gestor", "lider", "colaborador"], "Escolha a função."),
});

/** The administrator names the account by e-mail; the database resolves it (exact match) and answers with a code. */
export async function saveMembership(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requirePlatformAdministrator();
  // O React 19 limpa o formulário depois de cada envio; no erro devolvemos o que foi digitado para não perder o trabalho.
  const typed = { organizationId: text(formData, "organizationId"), email: text(formData, "email"), role: text(formData, "role"), active: text(formData, "active") };
  const fail = (message: string): ActionResult => ({ ok: false, message, values: typed });
  const parsed = membershipSchema.safeParse({ organizationId: text(formData, "organizationId"), email: text(formData, "email"), role: text(formData, "role") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Revise os campos do formulário.");
  const s = await createClient();
  const { data, error } = await s.rpc("assign_organization_membership_by_email", { p_organization_id: parsed.data.organizationId, p_email: parsed.data.email, p_role: parsed.data.role, p_active: text(formData, "active") !== "false" });
  if (error) return fail("Não foi possível salvar o vínculo agora. Tente novamente.");
  const outcome = membershipOutcome(data);
  if (!outcome.ok) return fail(outcome.message);
  revalidatePath("/platform"); revalidatePath("/platform/acessos"); revalidatePath(`/platform/igrejas/${parsed.data.organizationId}`);
  return done(outcome.message);
}

// ---- COMMERCIAL LAUNCH 01 · contrato manual (Pix), convite do primeiro gestor e acompanhamento do WhatsApp oficial ----
const orgId = (data: FormData) => z.string().uuid().safeParse(text(data, "organizationId"));
const refresh = (id: string) => { revalidatePath("/platform"); revalidatePath(`/platform/igrejas/${id}`); };

export async function saveContract(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requirePlatformAdministrator();
  const id = orgId(formData), plan = z.enum(["essential", "professional", "premium"]).safeParse(text(formData, "planCode"));
  if (!id.success || !plan.success) return fail(contractMessage("invalid_request"));
  // Valor em reais (opcional), guardado em centavos.
  const raw = text(formData, "amount").replace(/\./g, "").replace(",", ".");
  const cents = raw ? Math.round(Number(raw) * 100) : null;
  if (cents !== null && (!Number.isFinite(cents) || cents < 0 || cents > 100000000)) return fail(contractMessage("invalid_amount"));
  const s = await createClient();
  const { data, error } = await s.rpc("record_organization_contract", { p_organization_id: id.data, p_plan_code: plan.data, p_amount_cents: cents, p_notes: text(formData, "notes") || null });
  if (error) return fail(contractMessage("error"));
  refresh(id.data);
  return data === "ok" ? done(contractMessage("ok")) : fail(contractMessage(String(data)));
}

export async function confirmPayment(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requirePlatformAdministrator();
  const id = orgId(formData);
  if (!id.success) return fail(paymentMessage("error"));
  const s = await createClient();
  const { data, error } = await s.rpc("confirm_organization_payment", { p_organization_id: id.data, p_pix_reference: text(formData, "pixReference") });
  if (error) return fail(paymentMessage("error"));
  refresh(id.data);
  return data === "ok" ? done(paymentMessage("ok")) : fail(paymentMessage(String(data)));
}

export async function grantCommercialCourtesy(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requirePlatformAdministrator();
  const id = orgId(formData);
  const reason = z.string().trim().min(10).max(500).safeParse(text(formData, "reason"));
  if (!id.success || !reason.success || text(formData, "confirm") !== "on") {
    return fail(complimentaryMessage("invalid_request"));
  }
  const s = await createClient();
  const { data, error } = await s.rpc("grant_organization_complimentary_access", { p_organization_id: id.data, p_reason: reason.data });
  if (error) return fail("Não foi possível conceder a cortesia. A igreja não foi ativada.");
  refresh(id.data);
  return data === "ok" ? done(complimentaryMessage("ok")) : fail(complimentaryMessage(String(data)));
}

export async function revokeCommercialCourtesy(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requirePlatformAdministrator();
  const id = orgId(formData);
  const reason = z.string().trim().min(10).max(500).safeParse(text(formData, "reason"));
  if (!id.success || !reason.success || text(formData, "confirm") !== "on") {
    return fail("Informe um motivo de 10 a 500 caracteres e confirme a revogação.");
  }
  const s = await createClient();
  const { data, error } = await s.rpc("revoke_organization_complimentary_access", { p_organization_id: id.data, p_reason: reason.data });
  if (error) return fail("Não foi possível revogar a cortesia.");
  refresh(id.data);
  return data === "ok" ? done("Cortesia revogada e alteração registrada.") : fail(complimentaryMessage(String(data)));
}

/** O link com o token só existe na resposta desta ação: o banco guarda apenas o hash. */
export async function createInvite(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requirePlatformAdministrator();
  const id = orgId(formData), role = z.enum(["gestor", "lider", "colaborador"]).safeParse(text(formData, "role") || "gestor");
  if (!id.success || !role.success) return fail(inviteMessage("invalid_request"));
  const { token, hash } = newInviteToken();
  const s = await createClient();
  const { data, error } = await s.rpc("create_organization_invite", { p_organization_id: id.data, p_email: text(formData, "email"), p_role: role.data, p_token_hash: hash, p_valid_hours: INVITE_VALID_HOURS });
  if (error) return fail(inviteMessage("error"));
  if (data !== "ok") return fail(inviteMessage(String(data)));
  refresh(id.data);
  // Caminho relativo: a tela monta o endereço completo com a origem em que a administração está aberta.
  return { ok: true, message: inviteMessage("ok"), values: { path: invitePath(token) } };
}

export async function revokeInvite(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requirePlatformAdministrator();
  const invite = z.string().uuid().safeParse(text(formData, "inviteId")), id = orgId(formData);
  if (!invite.success || !id.success) return fail("Convite inválido.");
  const s = await createClient();
  const { data, error } = await s.rpc("revoke_organization_invite", { p_invite_id: invite.data });
  if (error || data !== "ok") return fail("Não foi possível revogar o convite.");
  refresh(id.data);
  return done("Convite revogado.");
}

export async function saveWhatsappSetup(_previous: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requirePlatformAdministrator();
  const id = orgId(formData), status = z.enum(["not_started", "collecting_data", "waiting_meta", "ready_to_connect", "connected", "blocked"]).safeParse(text(formData, "status"));
  if (!id.success || !status.success) return fail(whatsappMessage("invalid_request"));
  const flag = (name: string) => formData.get(name) === "on";
  const s = await createClient();
  const { data, error } = await s.rpc("save_organization_whatsapp_setup", { p_organization_id: id.data, p_status: status.data, p_business_verified: flag("businessVerified"), p_number_registered: flag("numberRegistered"), p_template_approved: flag("templateApproved"), p_operator_has_credentials: flag("operatorHasCredentials"), p_notes: text(formData, "notes") || null });
  if (error) return fail(whatsappMessage("error"));
  refresh(id.data);
  return data === "ok" ? done(whatsappMessage("ok")) : fail(whatsappMessage(String(data)));
}
