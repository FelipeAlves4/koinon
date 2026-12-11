import { EmptyState } from "@/components/area-shell";
import { LogoutButtons } from "@/components/logout-buttons";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** Signed in, but with no active membership (or access could not be checked). */
export async function PendingAccess() {
  const user = await getSessionUser();
  // A global administrator has no pastoral membership by design: send them to their own area instead of "pending".
  const isAdministrator = user?.provider !== "firebase" && user ? Boolean((await (await createClient()).from("platform_administrators").select("user_id").eq("user_id", user.id).eq("active", true).maybeSingle()).data) : false;
  return <main className="access-state">
    {user
      ? <EmptyState title="Acesso pendente" body="Sua conta está autenticada, mas ainda não possui um vínculo ativo com uma organização."/>
      : <EmptyState title="Acesso indisponível" body="Não foi possível confirmar seu acesso agora. Tente novamente em instantes."/>}
    {user?.provider === "firebase" && <p>Informe este identificador a quem administra o acesso: <code>{user.id}</code></p>}
    {isAdministrator && <p>Esta conta é de administração global. <Link className="text-link" href="/platform">Abrir a administração global →</Link></p>}
    {user && <ol className="access-steps"><li>Peça a quem administra a sua igreja para liberar o acesso desta conta.</li><li>Informe o e-mail usado no cadastro{user.provider === "firebase" ? " ou o identificador acima" : ""}.</li><li>Depois da liberação, saia e entre novamente.</li></ol>}
    <div className="dialog-actions"><LogoutButtons className="button button-secondary button-md"/></div>
  </main>;
}
