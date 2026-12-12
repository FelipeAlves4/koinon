"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { FIREBASE_COOKIE, firebaseCookieOptions } from "@/lib/auth/firebase-session";
import { createSupabaseAuthClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/firebase/session-exchange";
import { validateSignup } from "@/lib/platform/commercial";
import { isAuthRateLimit } from "@/lib/auth/rate-limit";
import { AFTER_CONFIRM_COOKIE, AFTER_CONFIRM_MAX_AGE } from "@/lib/auth/email-confirmation";

/**
 * Cadastro autônomo por e-mail e senha. Criar a conta NÃO dá acesso a nenhuma igreja: o vínculo só nasce de um convite
 * (ou de uma atribuição da administração). A resposta é a mesma para e-mail novo ou já existente (sem enumerar contas).
 */
export async function signUp(form: FormData) {
  const email = form.get("email"), password = form.get("password"), next = form.get("next");
  const target = typeof next === "string" && next ? `&next=${encodeURIComponent(safeNextPath(next))}` : "";
  const check = validateSignup(email, password, form.get("confirm"));
  if (check !== "ok") redirect(`/cadastro?error=${check}${target}`);
  const supabase = await createSupabaseAuthClient();
  const { data, error } = await supabase.auth.signUp({ email: (email as string).trim(), password: password as string });
  // Uma sessão de outro provedor nunca sobrevive à criação da conta.
  const store = await cookies();
  store.set(FIREBASE_COOKIE, "", firebaseCookieOptions(0));
  // Para onde voltar depois de confirmar o e-mail NESTE navegador (ex.: o convite do gestor). Só caminho interno validado; sem segredo.
  if (typeof next === "string" && next) store.set(AFTER_CONFIRM_COOKIE, safeNextPath(next), { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: AFTER_CONFIRM_MAX_AGE });
  // Limite de envio de e-mail: mesma tela neutra do sucesso (mostrar um erro próprio revelaria que há um cadastro pendente para este endereço).
  if (error && !/already|registered/i.test(error.message) && !isAuthRateLimit(error)) redirect(`/cadastro?error=failed${target}`);
  // Sem confirmação de e-mail habilitada, a sessão já existe; com confirmação, a pessoa precisa abrir o e-mail antes.
  if (data?.session) redirect(typeof next === "string" && next ? safeNextPath(next) : "/area");
  redirect(`/cadastro?sent=1${target}`);
}
