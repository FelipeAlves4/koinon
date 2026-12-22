import Link from "next/link";
import { HandHeart } from "lucide-react";
import { CommunityShell } from "@/components/community-shell";
import { CopyPixKey } from "@/components/copy-pix-key";
import { getMemberCommunityContext } from "@/lib/member-community";
import { getMemberUnreadCount } from "@/lib/community-announcements";
import { createClient } from "@/lib/supabase/server";
import "./contributions.css";

export const dynamic = "force-dynamic";
type PublishedInfo = { organization_name: string; pix_key: string; pix_type: string; instructions: string };
export default async function MemberContributions({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const { org } = await searchParams, context = await getMemberCommunityContext(org);
  if (context.error || !context.current) return <main className="community-app"><section className="community-state" role="alert">
    <h1>Contribuições indisponíveis</h1><p>Confira seu vínculo com a igreja e tente novamente.</p><Link href="/comunidade">Voltar à comunidade</Link>
  </section></main>;
  const church = context.current, db = await createClient();
  const [result, unread] = await Promise.all([
    db.rpc("member_contribution_info", { p_organization_id: church.organization_id }),
    getMemberUnreadCount(church.organization_id),
  ]);
  const info = (result.data?.[0] ?? null) as PublishedInfo | null;
  return <CommunityShell church={church} churches={context.churches} section="contributions" unreadCount={unread}>
    <div className="contribution-page"><header className="contribution-heading"><span className="contribution-eyebrow"><HandHeart size={17} aria-hidden="true"/> Comunidade</span>
      <h1>Contribuições</h1><p>Um espaço para conhecer as orientações de {church.organization_name} sobre dízimos, ofertas e doações.</p></header>
      {result.error ? <section className="contribution-card" role="alert"><h2>Informações indisponíveis</h2><p>Tente novamente mais tarde.</p></section>
      : !info ? <section className="contribution-card" role="status"><h2>Orientações em breve</h2><p>{church.organization_name} ainda não publicou uma chave Pix para contribuições.</p></section>
      : <section className="contribution-card" aria-labelledby="contribution-church"><span className="contribution-card-label">Igreja</span><h2 id="contribution-church">{info.organization_name}</h2>
        <p>Confira a chave com atenção no aplicativo do seu banco antes de concluir qualquer transferência.</p>
        <div className="contribution-key"><span>Chave Pix publicada</span><strong id="published-pix-key">{info.pix_key}</strong><small>{info.pix_type === "cnpj" ? "CNPJ" : info.pix_type === "cpf" ? "CPF" : info.pix_type === "aleatoria" ? "Chave aleatória" : info.pix_type === "telefone" ? "Telefone" : "E-mail"}</small></div>
        <CopyPixKey pixKey={info.pix_key}/>
        {info.instructions && <div className="contribution-instructions"><h3>Como contribuir</h3><p>{info.instructions}</p></div>}
        <p className="contribution-footnote">O Salmo23 apresenta as informações publicadas pela igreja. O pagamento acontece no seu banco e não é confirmado automaticamente aqui.</p>
      </section>}
    </div>
  </CommunityShell>;
}
