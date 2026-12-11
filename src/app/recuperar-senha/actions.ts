"use server";
import { redirect } from "next/navigation";
import { createSupabaseAuthClient } from "@/lib/supabase/server";
import { recoveryRedirectUrl, validRecoveryEmail } from "@/lib/auth/password-recovery";

/**
 * Pede o e-mail de recuperação. A resposta é idêntica para e-mail existente, inexistente, bloqueado por limite ou erro do
 * provedor: nunca revela se a conta existe. Só um e-mail malformado é recusado (sem consultar ninguém).
 */
export async function requestPasswordReset(form: FormData) {
  const email = form.get("email");
  if (!validRecoveryEmail(email)) redirect("/recuperar-senha?error=email");
  try {
    const supabase = await createSupabaseAuthClient();
    await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: recoveryRedirectUrl(process.env.KOINON_APP_ORIGIN) });
  } catch { /* mesma resposta: o motivo não é mostrado a quem pede */ }
  redirect("/recuperar-senha?sent=1");
}
