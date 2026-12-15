import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Brand } from "@/components/brand";
import { LegalLinks } from "@/components/legal/legal-links";
import { BRAND } from "@/lib/brand";
import { isCampaignVisit, landingUrlWith } from "@/lib/landing-campaign";
import { signedInHome } from "@/lib/signed-in-home";
import "./central.css";

export const metadata: Metadata = {
  title: { absolute: `${BRAND.name} — acesse sua comunidade ou sua igreja` },
  description: "Entre na sua comunidade, acesse o painel da sua igreja ou conheça o Salmo23.",
  alternates: { canonical: "/" },
};

/**
 * Os destinos usam só rotas e o fluxo de autenticação que já existem. "Acessar minha comunidade" pede /comunidade
 * pelo parâmetro `next` do login (só um destino pedido, conferido no servidor); "Acessar minha igreja" deixa o login
 * decidir. Nenhuma das duas escolhas concede ou muda perfil: cada área autoriza de novo no servidor.
 */
const paths = [
  { href: "/login?next=%2Fcomunidade", title: "Acessar minha comunidade", body: "Para membros que já têm conta." },
  { href: "/login", title: "Acessar minha igreja", body: "Para pastores, gestores e equipes de liderança." },
] as const;

export default async function AccessCentral({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  // Tráfego de campanha era da landing comercial: segue para /igrejas com todos os parâmetros.
  if (isCampaignVisit(params)) redirect(landingUrlWith(params));
  const home = await signedInHome();
  if (home) redirect(home);

  return (
    <main className="hub" id="conteudo">
      <header className="hub-brand">
        <Link href="/" aria-label="Salmo23, início"><Brand light /></Link>
        <Image className="hub-seal" src="/brand/salmo23/simbolo.png" alt="" width={160} height={160} sizes="160px" />
        <p className="hub-tagline">{BRAND.tagline}</p>
      </header>
      <section className="hub-main" aria-labelledby="hub-title">
        <div className="hub-panel">
          <h1 id="hub-title">Como você quer entrar?</h1>
          <nav aria-label="Caminhos de acesso">
            <ul className="hub-paths">
              {paths.map(path => (
                <li key={path.href}>
                  <Link className="hub-path" href={path.href}>
                    <span className="hub-path-text"><strong>{path.title}</strong><span>{path.body}</span></span>
                    <ArrowRight size={20} aria-hidden="true" />
                  </Link>
                </li>
              ))}
              <li className="hub-path-apart">
                <Link className="hub-path hub-path-quiet" href="/igrejas">
                  <span className="hub-path-text"><strong>Conhecer o Salmo23</strong><span>Para igrejas que querem contratar a plataforma.</span></span>
                  <ArrowRight size={20} aria-hidden="true" />
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        <footer className="hub-foot"><span>© 2026 Salmo23</span><LegalLinks className="legal-links footer-legal" /></footer>
      </section>
    </main>
  );
}
