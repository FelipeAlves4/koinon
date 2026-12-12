"use server";
import { redirect } from "next/navigation";
import { createSupabaseAuthClient } from "@/lib/supabase/server";
import { parseAuthCode, parseTokenHash, validateNewPassword } from "@/lib/auth/password-recovery";

/**
 * Conclui a recuperação. O token do e-mail só é consumido AQUI (ao enviar o formulário), nunca ao abrir a página: leitores
 * automáticos de e-mail que abrem o link não gastam o token. Depois da troca, todas as sessões são encerradas e a pessoa
 * entra de novo com a senha nova.
 */
export async function resetPassword(form: FormData) {
  const tokenHash = parseTokenHash(form.get("token_hash"));
  const code = parseAuthCode(form.get("code"));
  const param = tokenHash ? `token_hash=${tokenHash}` : code ? `code=${code}` : "";
  const check = validateNewPassword(form.get("password"), form.get("confirm"));
  if (check !== "ok") redirect(`/redefinir-senha?${param ? `${param}&` : ""}error=${check}`);

  const supabase = await createSupabaseAuthClient();
  let verified = false;
  try {
    if (tokenHash) verified = !(await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash })).error;
    else if (code) verified = !(await supabase.auth.exchangeCodeForSession(code)).error;
    // Sem token de recuperação não há prova de posse do e-mail: uma sessão comum não basta para trocar a senha por aqui.
  } catch { verified = false; }
  if (!verified) redirect("/recuperar-senha?error=link");

  const { error } = await supabase.auth.updateUser({ password: form.get("password") as string });
  if (error) {
    await supabase.auth.signOut({ scope: "local" });
    // Token já consumido: um novo link é necessário, inclusive se a senha foi recusada pela política do provedor.
    redirect("/recuperar-senha?error=link");
  }
  await supabase.auth.signOut({ scope: "global" });
  redirect("/login?reset=1");
}
