import { EmptyState } from "@/components/area-shell";
import { signOut } from "@/app/login/actions";
import { getSessionUser } from "@/lib/auth/session";

/** Signed in, but with no active membership (or access could not be checked). */
export async function PendingAccess() {
  const user = await getSessionUser();
  return <main className="access-state">
    {user
      ? <EmptyState title="Acesso pendente" body="Sua conta está autenticada, mas ainda não possui um vínculo ativo com uma organização."/>
      : <EmptyState title="Acesso indisponível" body="Não foi possível confirmar seu acesso agora. Tente novamente em instantes."/>}
    {user?.provider === "firebase" && <p>Informe este identificador a quem administra o acesso: <code>{user.id}</code></p>}
    <form action={signOut}><button className="button button-secondary button-md" type="submit">Sair da conta</button></form>
  </main>;
}
