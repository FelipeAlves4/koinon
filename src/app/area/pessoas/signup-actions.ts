"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { signupConfigSchema } from "@/domain/signup-link";
import { createClient } from "@/lib/supabase/server";

export type SignupResult = { ok: true; id: string | null } | { ok: false; message: string };

// Authorization lives in the RPCs: each checks the active manager membership and
// that every ID belongs to that organization.
const messages: Record<string, string> = {
  "signup link changed": "Este link foi alterado em outra sessão. Feche o painel e recarregue a página.",
  "active congregation required": "Selecione uma congregação ativa.",
  "active organization assignee required": "Selecione um responsável ativo.",
  "full mode needs a required contact": "No modo completo, torne obrigatório o WhatsApp, o telefone ou o e-mail.",
  "contact consent needs whatsapp": "Para pedir autorização de contato, inclua o campo WhatsApp.",
  "select the published journeys": "Selecione a jornada deste link.",
  "published journey not found": "Uma das jornadas não está mais publicada.",
  "signup link not found": "Link não encontrado nesta organização.",
  "active organization manager required": "Sua conta não tem vínculo de gestor nesta organização.",
};
const invalid = { ok: false as const, message: "Solicitação inválida. Recarregue a página." };
const all = (...values: string[]) => values.every(value => z.uuid().safeParse(value).success);

async function call(name: string, args: Record<string, unknown>): Promise<SignupResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  if (error) {
    const known = Object.keys(messages).find(key => error.message.includes(key));
    return { ok: false, message: known ? messages[known] : "Não foi possível concluir. Tente novamente." };
  }
  revalidatePath("/area/pessoas");
  return { ok: true, id: typeof data === "string" ? data : null };
}

export async function saveSignupLink(organizationId: string, linkId: string | null, revision: number | null, config: unknown): Promise<SignupResult> {
  if (!all(organizationId, ...(linkId ? [linkId] : []))) return invalid;
  const parsed = signupConfigSchema.safeParse(config);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Revise o link." };
  return call("save_signup_link", { p_organization_id: organizationId, p_link_id: linkId, p_config: parsed.data, p_expected_revision: revision });
}
export async function publishSignupLink(organizationId: string, linkId: string, revision: number): Promise<SignupResult> {
  if (!all(organizationId, linkId) || !Number.isInteger(revision)) return invalid;
  return call("publish_signup_link", { p_organization_id: organizationId, p_link_id: linkId, p_expected_revision: revision });
}
export async function setSignupLinkState(organizationId: string, linkId: string, action: "unpublish" | "archive" | "rotate"): Promise<SignupResult> {
  if (!all(organizationId, linkId) || !["unpublish", "archive", "rotate"].includes(action)) return invalid;
  return call("set_signup_link_state", { p_organization_id: organizationId, p_link_id: linkId, p_action: action });
}
export async function duplicateSignupLink(organizationId: string, linkId: string): Promise<SignupResult> {
  if (!all(organizationId, linkId)) return invalid;
  return call("duplicate_signup_link", { p_organization_id: organizationId, p_link_id: linkId });
}
export async function resolveSignupReview(organizationId: string, submissionId: string): Promise<SignupResult> {
  if (!all(organizationId, submissionId)) return invalid;
  return call("resolve_signup_review", { p_organization_id: organizationId, p_submission_id: submissionId });
}
