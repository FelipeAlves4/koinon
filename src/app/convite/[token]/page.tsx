import Link from "next/link";
import { connection } from "next/server";
import { Brand } from "@/components/brand";
import { getSessionUser } from "@/lib/auth/session";
import { INVITE_TOKEN_PATTERN, acceptMessage, invitePath } from "@/lib/platform/commercial";
import { acceptInvite } from "./actions";
import { MemberInvitationPage } from "../member-invitation";
import "../../login/auth.css";
export const dynamic = "force-dynamic";
// O endereço contém o segredo do convite: nunca vaza por Referer nem é indexado.
export const metadata = { title: "Convite", referrer: "no-referrer" as const, robots: { index: false, follow: false } };

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string; status?: string }> }) {
  await connection();
  const [{ token }, { error, status }] = await Promise.all([params, searchParams]);
  if (/^[A-Za-z0-9_-]{22}$/.test(token)) return <MemberInvitationPage slug={token} status={status}/>;
  const valid = INVITE_TOKEN_PATTERN.test(token);
  const user = valid ? await getSessionUser() : null;
  const next = encodeURIComponent(invitePath(token));
  return <main className="auth-page"><section className="auth-main"><div className="auth-card">
    <Link className="auth-brand" href="/" aria-label="Voltar à página inicial"><Brand /></Link>
    <h1>Convite para o Salmo23</h1>
    {!valid ? <p role="alert" className="field-error">{acceptMessage("invalid")}</p> : <>
      {error && <p role="alert" className="field-error">{error === "failed" ? "Não foi possível aceitar agora. Tente novamente em instantes." : acceptMessage("invalid")}</p>}
      {user ? <>
        <p className="auth-lead">Você entrou com <strong>{user.email ?? "sua conta"}</strong>. Aceitar vincula esta conta à igreja que enviou o convite.</p>
        <form action={acceptInvite}><input type="hidden" name="token" value={token} /><button className="button button-primary button-md" type="submit">Aceitar convite</button></form>
      </> : <>
        <p className="auth-lead">Para aceitar, entre ou crie sua conta usando o mesmo e-mail que recebeu este convite.</p>
        <div className="dialog-actions">
          <Link className="button button-primary button-md" href={`/login?next=${next}`}>Entrar</Link>
          <Link className="button button-secondary button-md" href={`/cadastro?next=${next}`}>Criar conta</Link>
        </div>
      </>}
    </>}
  </div></section></main>;
}
