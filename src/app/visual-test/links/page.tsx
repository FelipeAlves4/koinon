import { notFound } from "next/navigation";
import { SignupForm } from "@/components/signup-form";
import { SignupLinksButton } from "@/components/signup-links-panel";
import { emptySignupConfig, type PublicSignupLink } from "@/domain/signup-link";
import type { SignupAdmin } from "@/lib/signup-links";
import "../../area/pessoas/people.css";
import "../../area/pessoas/signup-links.css";
import "../../f/signup.css";

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

/** Development-only fixture with synthetic data; no operational read happens here. */
export default async function SignupVisualFixture({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { view } = await searchParams;
  const config = { ...emptySignupConfig(id(1), id(2)), title: "Visitantes de domingo" };
  if (view === "painel") {
    const admin: SignupAdmin = {
      publicOrigin: "https://app.example.invalid",
      links: [
        { id: id(3), slug: "SinteticoAAAAAAAAAAAAA", draft: config, revision: 1, active: true, pendingChanges: false, submissions: 12 },
        { id: id(4), slug: "SinteticoBBBBBBBBBBBBB", draft: { ...config, title: "Encontro de casais", icon: "💚", color: "petroleo", defaultMode: "full" }, revision: 2, active: false, pendingChanges: false, submissions: 0 },
      ],
      reviews: [{ id: id(5), linkTitle: "Visitantes de domingo", reason: "ambiguous_match", personId: null, contact: { name: "Pessoa Sintética", whatsapp: "+5511900000001" }, createdAt: "2026-12-08T15:00:00Z" }],
      assignees: [{ id: id(2), label: "gestor@example.invalid" }],
      journeys: [{ id: id(6), name: "Novos visitantes" }],
    };
    return <main className="people-v2" style={{ padding: 20 }}><h1>Pessoas</h1><SignupLinksButton organizationId={id(7)} organizationName="Comunidade Sintética" congregations={[{ id: id(1), name: "Centro", active: true }]} admin={admin}/></main>;
  }
  const link: PublicSignupLink = {
    churchName: "Comunidade Sintética", congregationName: "Centro", version: 1, title: config.title, icon: config.icon, color: config.color,
    welcome: config.welcome, thanks: config.thanks, defaultMode: "quick", allowModeSwitch: true, fields: config.fields,
    journeys: [{ key: id(8), title: "Quero ser acompanhado", description: "Alguém da equipe falará com você." }],
  };
  return <main className="signup-page"><SignupForm slug="SinteticoAAAAAAAAAAAAA" link={link}/></main>;
}
