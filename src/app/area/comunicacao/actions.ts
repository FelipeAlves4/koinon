"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hasOnlyAllowedVariables, templatePurposes } from "@/lib/message-templates";
import { createClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();
const raw = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const templateInput = z.object({
  id: z.string().uuid().optional(),
  organizationId: uuid,
  name: z.string().trim().min(3).max(100),
  purpose: z.enum(templatePurposes),
  body: z.string().trim().min(1).max(1200),
  active: z.enum(["true", "false"]),
});

function refresh() {
  revalidatePath("/area/comunicacao");
  revalidatePath("/area");
}

export async function saveMessageTemplate(form: FormData) {
  const parsed = templateInput.safeParse({
    id: raw(form, "id") || undefined,
    organizationId: raw(form, "organizationId"),
    name: raw(form, "name"),
    purpose: raw(form, "purpose"),
    body: raw(form, "body"),
    active: raw(form, "active") || "true",
  });
  if (!parsed.success || !hasOnlyAllowedVariables(parsed.data?.body ?? "")) throw new Error("Revise o modelo e use apenas as variáveis autorizadas.");
  const s = await createClient();
  const { error } = await s.rpc("save_communication_template", {
    p_template_id: parsed.data.id ?? null,
    p_organization_id: parsed.data.organizationId,
    p_name: parsed.data.name,
    p_purpose: parsed.data.purpose,
    p_body: parsed.data.body,
    p_active: parsed.data.active === "true",
  });
  if (error) throw new Error("Não foi possível salvar o modelo. Tente novamente; se continuar, confira se sua conta é de gestor.");
  refresh();
}

export async function duplicateMessageTemplate(form: FormData) {
  const id = uuid.safeParse(raw(form, "templateId"));
  const organizationId = uuid.safeParse(raw(form, "organizationId"));
  if (!id.success || !organizationId.success) throw new Error("Modelo inválido.");
  const s = await createClient();
  const { error } = await s.rpc("duplicate_communication_template", { p_template_id: id.data, p_organization_id: organizationId.data });
  if (error) throw new Error("Não foi possível duplicar o modelo.");
  refresh();
}

export async function setMessageTemplateActive(form: FormData) {
  const id = uuid.safeParse(raw(form, "templateId"));
  const organizationId = uuid.safeParse(raw(form, "organizationId"));
  const active = z.enum(["true", "false"]).safeParse(raw(form, "active"));
  if (!id.success || !organizationId.success || !active.success) throw new Error("Modelo inválido.");
  const s = await createClient();
  const { error } = await s.rpc("set_communication_template_active", { p_template_id: id.data, p_organization_id: organizationId.data, p_active: active.data === "true" });
  if (error) throw new Error("Não foi possível alterar o status do modelo.");
  refresh();
}
