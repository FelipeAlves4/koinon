"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";
import { congregationOutcome } from "@/lib/congregations";

const id = z.uuid();
const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const back = (org: string, status: string) => `/area/congregacoes?org=${org}&status=${status}`;

/** O gestor só chega aqui pela sua própria igreja; a autorização real (gestor desta organização) é reaplicada pelo banco em cada chamada. */
async function call(name: string, args: Record<string, unknown>, org: string, okStatus: string) {
  if (!await getSessionUser()) redirect("/login?error=session");
  const s = await createClient();
  const { error } = await s.rpc(name, args);
  redirect(back(org, error ? congregationOutcome(error.message) : okStatus));
}

export async function saveManagerCongregation(form: FormData) {
  const org = text(form, "org"), congregation = text(form, "congregation"), name = text(form, "name"), city = text(form, "city"), state = text(form, "state").toUpperCase();
  if (!id.safeParse(org).success || (congregation && !id.safeParse(congregation).success)) redirect("/area/congregacoes?status=invalid");
  if (name.length < 1 || name.length > 160 || city.length > 100 || (state && !/^[A-Z]{2}$/.test(state))) redirect(back(org, "invalid"));
  await call("manager_save_congregation", { p_organization_id: org, p_congregation_id: congregation || null, p_name: name, p_city: city || null, p_state: state || null }, org, congregation ? "updated" : "created");
}

export async function setManagerCongregationActive(form: FormData) {
  const org = text(form, "org"), congregation = text(form, "congregation"), active = text(form, "active");
  if (!id.safeParse(org).success || !id.safeParse(congregation).success || (active !== "true" && active !== "false")) redirect("/area/congregacoes?status=invalid");
  await call("manager_set_congregation_active", { p_organization_id: org, p_congregation_id: congregation, p_active: active === "true" }, org, active === "true" ? "activated" : "deactivated");
}
