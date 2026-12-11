"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { FIREBASE_COOKIE, firebaseCookieOptions } from "@/lib/auth/firebase-session";
import { AFTER_CONFIRM_COOKIE } from "@/lib/auth/email-confirmation";
import { parseTokenHash } from "@/lib/auth/password-recovery";
import { safeNextPath } from "@/lib/firebase/session-exchange";
import { createSupabaseAuthClient } from "@/lib/supabase/server";

/**
 * Confirma o e-mail do cadastro. O token só é consumido AQUI, ao enviar o formulário (nunca ao abrir a página), então leitores automáticos
 * de e-mail que seguem o link não o gastam. Token expirado, inválido ou já usado dá a mesma resposta. O destino depois da confirmação nunca vem
 * da URL: vem de um cookie que o próprio cadastro gravou neste navegador e que passa de novo por safeNextPath (só caminhos internos).
 */
export async function confirmEmail(form: FormData) {
  const tokenHash = parseTokenHash(form.get("token_hash"));
  if (!tokenHash) redirect("/auth/confirm?error=link");
  const store = await cookies();
  const target = safeNextPath(store.get(AFTER_CONFIRM_COOKIE)?.value ?? "");
  let verified = false;
  try {
    const supabase = await createSupabaseAuthClient();
    verified = !(await supabase.auth.verifyOtp({ type: "signup", token_hash: tokenHash })).error;
  } catch { verified = false; }
  if (!verified) redirect("/auth/confirm?error=link");
  // Uma sessão de outro provedor nunca sobrevive a uma nova sessão do Supabase.
  store.set(FIREBASE_COOKIE, "", firebaseCookieOptions(0));
  store.set(AFTER_CONFIRM_COOKIE, "", { path: "/", maxAge: 0 });
  redirect(target);
}
