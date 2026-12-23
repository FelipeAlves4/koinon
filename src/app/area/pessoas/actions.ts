"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { optionalPhone } from "@/lib/phone";
import { assertManager } from "./assert-manager";

const uuid = z.string().uuid();
const raw = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const schema = z.object({
  id: uuid.optional(), organizationId: uuid,
  name: z.string().trim().min(1, "Informe o nome.").max(160, "O nome deve ter até 160 caracteres."),
  status: z.enum(["membro", "visitante", "arquivado"]), congregationId: uuid,
  phone: z.string().max(40, "Telefone longo demais.").or(z.literal("")),
  email: z.email("Informe um e-mail válido.").max(254).or(z.literal("")),
});

/** Validation problems come back as `invalid` (a thrown error would reach the browser as a generic message). */
export async function savePerson(form: FormData): Promise<{ kind: "saved"; id: string; warning?: "birthDate" } | { kind: "duplicate"; id: string; name: string } | { kind: "invalid"; message: string }> {
  const parsed = schema.safeParse({ id: raw(form, "id") || undefined, organizationId: raw(form, "organizationId"), name: raw(form, "name"), status: raw(form, "status"), congregationId: raw(form, "congregationId"), phone: raw(form, "phone"), email: raw(form, "email"), });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = String(issue?.path[0] ?? "");
    if (field === "congregationId") return { kind: "invalid", message: "Selecione uma congregação válida." };
    if (field === "status") return { kind: "invalid", message: "Selecione uma situação válida." };
    if (field === "organizationId" || field === "id") return { kind: "invalid", message: "Solicitação inválida. Abra o cadastro novamente." };
    return { kind: "invalid", message: issue?.message ?? "Revise os campos do cadastro." };
  }
  const phone = optionalPhone(parsed.data.phone);
  if (!phone.ok) return { kind: "invalid", message: phone.message };
  const person = { ...parsed.data, phone: phone.phone ?? "" };
  // Sem o campo no formulário nada muda; vazio numa edição limpa a data.
  const birthDate = form.has("birthDate") ? raw(form, "birthDate") : null;
  if (birthDate && (!z.iso.date().safeParse(birthDate).success || birthDate < "1900-01-01" || birthDate > new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()))) return { kind: "invalid", message: "Data de nascimento inválida" };
  await assertManager(person.organizationId);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_person_checked", { p_person_id: person.id ?? null, p_organization_id: person.organizationId, p_name: person.name, p_status: person.status, p_congregation_id: person.congregationId, p_phone: person.phone || null, p_email: person.email || null, p_confirm_duplicate: raw(form, "confirmDuplicate") === "true" });
  if (error || !data || typeof data !== "object" || typeof data.id !== "string") return { kind: "invalid", message: "Não foi possível salvar. Confira seu vínculo, a congregação e os dados informados." };
  if (data.kind === "duplicate" && typeof data.name === "string") return { kind: "duplicate", id: data.id, name: data.name };
  if (data.kind !== "saved") return { kind: "invalid", message: "Não foi possível confirmar o cadastro. Tente novamente." };
  // O cadastro já está salvo: a falha só da data vira aviso, senão um reenvio criaria repetida.
  const dateFailed = birthDate !== null && (birthDate !== "" || Boolean(person.id))
    && Boolean((await supabase.rpc("set_person_birth_date", { p_person_id: data.id, p_organization_id: person.organizationId, p_birth_date: birthDate || null })).error);
  revalidatePath("/area/pessoas"); revalidatePath(`/area/pessoas/${data.id}`);
  return { kind: "saved", id: data.id, ...(dateFailed ? { warning: "birthDate" as const } : {}) };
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
