"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getPilotSession } from "@/lib/pilot-auth";

const uuid = z.string().uuid();
const raw = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const schema = z.object({
  id: uuid.optional(), organizationId: uuid,
  name: z.string().trim().min(1, "Informe o nome.").max(160, "O nome deve ter até 160 caracteres."),
  status: z.enum(["membro", "visitante", "arquivado"]), congregationId: uuid,
  phone: z.string().regex(/^\+[1-9][0-9]{7,14}$/, "Use telefone internacional, como +5511999999999.").or(z.literal("")),
  email: z.email("Informe um e-mail válido.").max(254).or(z.literal("")),
});

async function assertManager(organizationId: string) {
  const session = await getPilotSession();
  if (session.state !== "active" || !session.memberships.some(item => item.organization_id === organizationId && item.role === "gestor" && item.active)) throw new Error("Sua conta não pode alterar pessoas nesta organização.");
}

export async function savePerson(form: FormData): Promise<{ kind: "saved"; id: string } | { kind: "duplicate"; id: string; name: string }> {
  const parsed = schema.safeParse({ id: raw(form, "id") || undefined, organizationId: raw(form, "organizationId"), name: raw(form, "name"), status: raw(form, "status"), congregationId: raw(form, "congregationId"), phone: raw(form, "phone"), email: raw(form, "email"), });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = String(issue?.path[0] ?? "");
    if (field === "congregationId") throw new Error("Selecione uma congregação válida.");
    if (field === "status") throw new Error("Selecione uma situação válida.");
    if (field === "organizationId" || field === "id") throw new Error("Solicitação inválida. Abra o cadastro novamente.");
    throw new Error(issue?.message ?? "Revise os campos do cadastro.");
  }
  const person = parsed.data;
  await assertManager(person.organizationId);
  const supabase = await createClient();
  if (!person.id && raw(form, "confirmDuplicate") !== "true" && (person.email || person.phone)) {
    const checks = await Promise.all([
      person.email ? supabase.from("people").select("id,name").eq("organization_id", person.organizationId).eq("email", person.email.toLowerCase()).limit(1) : null,
      person.phone ? supabase.from("people").select("id,name").eq("organization_id", person.organizationId).eq("phone", person.phone).limit(1) : null,
    ]);
    if (checks.some(result => result?.error)) throw new Error("Não foi possível verificar cadastros semelhantes. Tente novamente.");
    const candidate = checks.flatMap(result => result?.data ?? [])[0];
    if (candidate) return { kind: "duplicate", id: candidate.id, name: candidate.name };
  }
  const { data, error } = await supabase.rpc("save_person", { p_person_id: person.id ?? null, p_organization_id: person.organizationId, p_name: person.name, p_status: person.status, p_congregation_id: person.congregationId, p_phone: person.phone || null, p_email: person.email || null, p_family_group_id: null });
  if (error || typeof data !== "string") throw new Error("Não foi possível salvar. Confira seu vínculo, a congregação e os dados informados.");
  revalidatePath("/area/pessoas"); revalidatePath(`/area/pessoas/${data}`);
  return { kind: "saved", id: data };
}

export async function archivePerson(form: FormData) {
  const id = uuid.safeParse(raw(form, "personId")); const org = uuid.safeParse(raw(form, "organizationId")); const archived = z.enum(["true", "false"]).safeParse(raw(form, "archived"));
  if (!id.success || !org.success || !archived.success) throw new Error("Solicitação inválida.");
  await assertManager(org.data);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_person_archived", { p_person_id: id.data, p_organization_id: org.data, p_archived: archived.data === "true" });
  if (error) throw new Error("Não foi possível alterar o arquivo. Verifique o perfil e a congregação.");
  revalidatePath("/area/pessoas"); revalidatePath(`/area/pessoas/${id.data}`);
}

export async function setConsent(form: FormData) {
  const id = uuid.safeParse(raw(form, "personId")); const org = uuid.safeParse(raw(form, "organizationId")); const purpose = z.enum(["acolhimento", "eventos", "comunicados"]).safeParse(raw(form, "purpose")); const allowed = z.enum(["true", "false"]).safeParse(raw(form, "allowed"));
  if (!id.success || !org.success || !purpose.success || !allowed.success) throw new Error("Preferência de comunicação inválida.");
  await assertManager(org.data);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_communication_consent", { p_person_id: id.data, p_organization_id: org.data, p_purpose: purpose.data, p_allowed: allowed.data === "true" });
  if (error) throw new Error("Não foi possível registrar a preferência. Verifique se a pessoa está ativa.");
  revalidatePath(`/area/pessoas/${id.data}`);
}
