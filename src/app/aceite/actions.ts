"use server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { loadPendingLegal } from "@/lib/legal/acceptance";
import { missingConfirmations } from "@/lib/legal/pending";
import { resolvePostLoginPath } from "@/lib/post-login";

/**
 * Registra o aceite dos Termos e a ciência da Política. O servidor refaz a consulta do que está pendente
 * (nunca confia no formulário), exige as marcações e deixa o banco derivar a identidade da sessão e conferir o hash.
 */
export async function acceptLegalDocuments(form: FormData) {
  const user = await getSessionUser();
  if (!user) redirect("/login?error=session");
  const pending = await loadPendingLegal();
  if (pending.state === "unavailable") redirect("/aceite?error=unavailable");
  if (pending.state === "pending") {
    if (missingConfirmations(pending.documents, form).length) redirect("/aceite?error=required");
    const supabase = await createClient();
    const { count } = await supabase.from("legal_acceptances").select("id", { count: "exact", head: true });
    const context = (count ?? 0) > 0 ? "reacceptance" : "first_access";
    for (const item of pending.documents) {
      const { error } = await supabase.rpc("accept_legal_document", { p_document: item.slug, p_version: item.version, p_content_hash: item.hash, p_context: context });
      if (error) redirect("/aceite?error=failed");
    }
  }
  const supabase = await createClient();
  const { data: admin } = await supabase.from("platform_administrators").select("user_id").eq("user_id", user.id).eq("active", true).maybeSingle();
  redirect(resolvePostLoginPath({ isPlatformAdministrator: Boolean(admin), next: form.get("next") }));
}
