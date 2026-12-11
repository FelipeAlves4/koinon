"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { parseRequestForm } from "@/domain/data-rights";
import { getSessionUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export async function submitDataRequest(form: FormData) {
  if (!(await getSessionUser())) redirect("/login?error=session");
  const input = parseRequestForm(form);
  if (!input) redirect("/meus-dados?error=invalid");
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_data_subject_request", { p_type: input.type, p_scope: input.scope, p_organization_id: input.organizationId, p_details: input.details });
  if (error) redirect(`/meus-dados?error=${/duplicate|too many/.test(error.message) ? "open" : "failed"}`);
  revalidatePath("/meus-dados");
  redirect("/meus-dados?sent=1");
}

export async function cancelDataRequest(form: FormData) {
  if (!(await getSessionUser())) redirect("/login?error=session");
  const id = String(form.get("id") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_data_subject_request", { p_request_id: id });
  revalidatePath("/meus-dados");
  redirect(error ? "/meus-dados?error=failed" : "/meus-dados?cancelled=1");
}
