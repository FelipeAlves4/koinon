"use server";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { INVITE_TOKEN_PATTERN, hashInviteToken, invitePath } from "@/lib/platform/commercial";

/** Vincula a conta da sessão à igreja do convite. A identidade vem da sessão; o banco confere token, validade e e-mail. */
export async function acceptInvite(form: FormData) {
  const token = String(form.get("token") ?? "");
  if (!INVITE_TOKEN_PATTERN.test(token)) redirect("/login");
  if (!(await getSessionUser())) redirect(`/login?next=${encodeURIComponent(invitePath(token))}`);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_organization_invite", { p_token_hash: hashInviteToken(token) });
  if (error) redirect(`${invitePath(token)}?error=failed`);
  if (data === "ok") redirect("/area");
  redirect(`${invitePath(token)}?error=invalid`);
}
