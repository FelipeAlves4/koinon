"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdministrator } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";

const organizationSchema = z.object({
  id: z.string().uuid().optional(), name: z.string().trim().min(1).max(160), tradingName: z.string().trim().max(160).optional(),
  responsibleName: z.string().trim().max(160).optional(), contactEmail: z.string().trim().email().or(z.literal("")),
  contactPhone: z.string().trim().max(32).optional(), city: z.string().trim().max(100).optional(), state: z.string().trim().max(2).optional(),
  planCode: z.enum(["essential", "professional", "premium"]),
});
const text = (data: FormData, name: string) => String(data.get(name) ?? "").trim();

export async function saveOrganization(formData: FormData) {
  await requirePlatformAdministrator();
  const parsed = organizationSchema.safeParse({ id: text(formData, "id") || undefined, name: text(formData, "name"), tradingName: text(formData, "tradingName"), responsibleName: text(formData, "responsibleName"), contactEmail: text(formData, "contactEmail"), contactPhone: text(formData, "contactPhone"), city: text(formData, "city"), state: text(formData, "state").toUpperCase(), planCode: text(formData, "planCode") });
  if (!parsed.success) throw new Error("Revise os campos obrigatórios da igreja.");
  const p = parsed.data, s = await createClient();
  const args = { p_name:p.name,p_trading_name:p.tradingName||null,p_responsible_name:p.responsibleName||null,p_contact_email:p.contactEmail||null,p_contact_phone:p.contactPhone||null,p_city:p.city||null,p_state:p.state||null,p_plan_code:p.planCode };
  const result = p.id ? await s.rpc("update_organization_administration", { p_organization_id:p.id, ...args }) : await s.rpc("create_organization", args);
  if (result.error) throw new Error("Não foi possível salvar a igreja.");
  revalidatePath("/platform");
}

export async function setOrganizationStatus(formData: FormData) {
  await requirePlatformAdministrator();
  const id = z.string().uuid().safeParse(text(formData, "organizationId")), status = z.enum(["active","pending","suspended"]).safeParse(text(formData,"status"));
  if (!id.success || !status.success) throw new Error("Situação inválida.");
  const s = await createClient(), { error } = await s.rpc("change_organization_status", { p_organization_id:id.data,p_status:status.data });
  if (error) throw new Error("Não foi possível alterar a situação.");
  revalidatePath("/platform"); revalidatePath(`/platform/igrejas/${id.data}`);
}

export async function saveCongregation(formData: FormData) {
  await requirePlatformAdministrator();
  const org = z.string().uuid().safeParse(text(formData,"organizationId")), id = z.string().uuid().safeParse(text(formData,"id")), name=z.string().trim().min(1).max(160).safeParse(text(formData,"name"));
  if (!org.success || !name.success) throw new Error("Dados da congregação inválidos.");
  const s = await createClient(), { error } = await s.rpc("save_congregation", {p_congregation_id:id.success?id.data:null,p_organization_id:org.data,p_name:name.data,p_city:text(formData,"city")||null,p_state:text(formData,"state").toUpperCase()||null,p_active:text(formData,"active")!=="false"});
  if (error) throw new Error("Não foi possível salvar a congregação.");
  revalidatePath("/platform"); revalidatePath(`/platform/igrejas/${org.data}`);
}

export async function saveMembership(formData: FormData) {
  await requirePlatformAdministrator();
  const org=z.string().uuid().safeParse(text(formData,"organizationId")), user=z.string().uuid().safeParse(text(formData,"userId")), role=z.enum(["gestor","lider","colaborador"]).safeParse(text(formData,"role"));
  if (!org.success || !user.success || !role.success) throw new Error("Vínculo inválido.");
  const s=await createClient(), {error}=await s.rpc("assign_organization_membership",{p_organization_id:org.data,p_target_user_id:user.data,p_role:role.data,p_active:text(formData,"active")!=="false"});
  if(error) throw new Error("O vínculo não foi alterado. Confirme que a conta já acessou o Salmo23 e não é administradora global.");
  revalidatePath("/platform"); revalidatePath(`/platform/igrejas/${org.data}`);
}
