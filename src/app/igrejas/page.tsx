import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LegalLinks } from "@/components/legal/legal-links";
import { EdgeClips, EdgePhoto } from "@/components/landing/edge-photo";
import { Brand } from "@/components/brand";
import { LandingMotion } from "@/components/landing/landing-motion";
import { WelcomeJourney } from "@/components/landing/welcome-journey";
import { BRAND } from "@/lib/brand";
import "../landing.css";

/**
 * Destino do convite comercial. A venda é assistida: o operador define `NEXT_PUBLIC_SALMO23_CONTACT_URL`
 * (mailto: ou https:) quando o canal comercial existir; sem isso o botão leva à demonstração, nunca a um destino vazio.
 */
// Mesmos título e descrição que a landing tinha como raiz (herdados do layout), agora com canonical próprio.
export const metadata: Metadata = {
  title: { absolute: `${BRAND.name} — ${BRAND.tagline}` },
  description: BRAND.description,
  alternates: { canonical: "/igrejas" },
  openGraph: { siteName: BRAND.name, title: `${BRAND.name} — ${BRAND.tagline}`, description: BRAND.description, locale: "pt_BR", type: "website", url: "/igrejas" },
};

const rawContact = process.env.NEXT_PUBLIC_SALMO23_CONTACT_URL ?? "";
const CONTACT = /^(mailto:|https:\/\/)/.test(rawContact) ? rawContact : "/demo/gestor";

const problems = [
  { t: "Visitantes sem continuidade", b: "Alguém deixa o contato no domingo. Na quinta, ninguém lembra quem ficou de ligar." },
  { t: "Lideranças sobrecarregadas", b: "Quem lidera vira a memória da igreja: quem está doente, quem sumiu, quem pediu apoio." },
  { t: "Comunicação fragmentada", b: "Um aviso em um grupo, uma lista em outro, um recado em conversa pessoal. Cada um conta uma versão." },
];

const journey = ["Primeira visita", "Contato pendente", "Contato realizado", "Integração", "Discipulado", "Parte da comunidade"];

export default function ChurchesLanding() {
  return (
    <main className="l23" id="conteudo">
      <a className="l-skip" href="#h-hero">Ir para o conteúdo</a>
      <LandingMotion />
      <EdgeClips />

      <header className="l-header l-wrap">
        <Link href="/igrejas" aria-label="Salmo23, início desta página"><Brand /></Link>
        <nav aria-label="Navegação principal">
          <a href="#solucao">Plataforma</a><a href="#membro">Área do membro</a><a href="#implantacao">Implantação</a><a href="#confianca">Confiança</a>
        </nav>
        <div className="l-header-end">
          <Link className="l-link" href="/login">Entrar</Link>
          <Link className="l-btn l-btn-ghost" href="/demo/gestor">Demonstração</Link>
        </div>
      </header>

      {/* 1 · Hero emocional */}
      <section className="l-hero" aria-labelledby="h-hero">
        <EdgePhoto className="l-hero-photo" src="/landing/foto-abraco-familia.webp" priority sizes="(max-width: 900px) 100vw, 52vw" position="50% 32%"
          alt="Um pastor sorri ao cumprimentar uma senhora que abraça um menino e uma menina, com outros membros ao redor, no saguão de uma igreja. Imagem ilustrativa." />
        <div className="l-hero-peek" aria-hidden="false">
          <Image src="/landing/produto-acompanhar-hoje.webp" alt="Lista “Acompanhar hoje” do Salmo23, com pessoas, etapa e próximo passo, na demonstração com dados fictícios" width={796} height={637} sizes="340px" />
        </div>
        <div className="l-hero-copy l-wrap">
          <p className="l-eyebrow">Plataforma de gestão e cuidado pastoral</p>
          <h1 id="h-hero">Sua missão é cuidar de pessoas. <em>A nossa é facilitar esse cuidado.</em></h1>
          <p className="l-lead">Organize membros, acompanhe visitantes, conecte sua equipe e mantenha sua igreja mais próxima de cada pessoa. Tudo em uma única plataforma.</p>
          <div className="l-actions">
            <a className="l-btn l-btn-primary" href="#solucao">Conheça o Salmo23 <ArrowRight size={18} aria-hidden="true" /></a>
            <Link className="l-link-strong" href="/demo/gestor">Explorar demonstração</Link>
          </div>
          <p className="l-fine">A demonstração usa dados fictícios e não exige cadastro.</p>
        </div>
      </section>

      {/* 2 · Identificação com a liderança */}
      <section className="l-problem" aria-labelledby="h-problem">
        <div className="l-wrap l-problem-grid">
          <div data-reveal>
            <h2 id="h-problem">Uma igreja não é feita de números. É feita de <em>pessoas.</em></h2>
            <p className="l-lead">Mas, quando informações ficam espalhadas entre planilhas, conversas e anotações, acompanhar cada pessoa se torna um desafio.</p>
          </div>
          <ol className="l-problem-list">
            {problems.map((p, i) => (
              <li key={p.t} data-reveal style={{ transitionDelay: `${i * 70}ms` }}><span>{String(i + 1).padStart(2, "0")}</span><div><h3>{p.t}</h3><p>{p.b}</p></div></li>
            ))}
          </ol>
        </div>
      </section>

      {/* 3 · Apresentação tecnológica (superfície escura) + Connect */}
      <section className="l-tech" id="solucao" aria-labelledby="h-solution">
        <div className="l-wrap">
          <div className="l-tech-head" data-reveal>
            <h2 id="h-solution">Tudo o que sua igreja precisa para cuidar melhor, conectado.</h2>
            <p className="l-lead">O Salmo23 reúne gestão, acompanhamento pastoral e comunicação em um ambiente compartilhado pela liderança. Sua equipe sabe quem acompanhar, o que precisa ser feito e qual é o próximo passo.</p>
          </div>
          <div className="l-window l-window-rise" data-reveal>
            <div className="l-window-bar" aria-hidden="true"><i /><i /><i /><span>Visão geral · Comunidade Aurora (demonstração)</span></div>
            <Image src="/landing/produto-visao.webp" alt="Visão geral do painel do gestor: indicadores, pessoas para acompanhar hoje e frequência mensal, na demonstração com dados fictícios" width={1604} height={1280} sizes="(max-width: 1100px) 100vw, 1040px" />
          </div>
        </div>
        <div className="l-wrap l-tech-foot" data-reveal>
          <span className="l-kicker"><b>Connect</b></span>
          <h3>Simplifique o trabalho da liderança.</h3>
          <p>Um painel que mostra quem acompanhar hoje, o que está atrasado e o que já foi feito. A liderança decide olhando para a tela, não de memória.</p>
        </div>
      </section>

      {/* 4 · Gestão de pessoas */}
      <section className="l-people l-wrap" id="pessoas" aria-labelledby="h-people">
        <div className="l-split l-split-bleed-right">
          <div className="l-copy" data-reveal>
            <span className="l-kicker"><b>01</b> Gestão de pessoas</span>
            <h2 id="h-people">Conheça quem faz parte da sua igreja.</h2>
            <p>Membros, visitantes e congregações em um único cadastro, com filtros e histórico. Sua equipe deixa de procurar em planilhas.</p>
          </div>
          <div className="l-window l-window-flat-right" data-reveal>
            <Image src="/landing/produto-pessoas.webp" alt="Lista de pessoas da Comunidade Aurora com situação, congregação e ministério, na demonstração com dados fictícios" width={1604} height={1040} sizes="(max-width: 900px) 100vw, 820px" loading="lazy" />
          </div>
        </div>
      </section>

      {/* 5 · Cuidado pastoral: fotografia + captura real */}
      <section className="l-care" id="cuidado" aria-labelledby="h-care">
        <div className="l-care-grid">
          <div className="l-copy l-care-copy l-wrap-left" data-reveal>
            <span className="l-kicker"><b>02</b> Cuidado pastoral</span>
            <h2 id="h-care">O cuidado não termina no primeiro encontro.</h2>
            <p>Cada visitante tem um responsável, um próximo passo e uma etapa. O que foi combinado fica visível para quem precisa agir. A tecnologia lembra; o cuidado continua sendo de pessoa para pessoa.</p>
          </div>
          <figure className="l-care-photo" data-reveal>
            <Image src="/landing/foto-aconselhamento.webp" alt="Um pastor de óculos, com a Bíblia aberta no colo, conversa e apoia o ombro de um jovem em uma sala acolhedora da igreja. Imagem ilustrativa." width={1536} height={1024} sizes="(max-width: 900px) 100vw, 62vw" loading="lazy" />
          </figure>
          <div className="l-window l-care-shot" data-reveal>
            <Image src="/landing/produto-cuidado.webp" alt="Quadro de cuidado pastoral com visitantes por etapa e responsável, na demonstração com dados fictícios" width={1604} height={1120} sizes="(max-width: 900px) 100vw, 640px" loading="lazy" />
          </div>
        </div>
      </section>

      {/* 6 · Jornadas */}
      <section className="l-journeys" aria-labelledby="h-journeys">
        <div className="l-wrap l-split">
          <div className="l-copy" data-reveal>
            <span className="l-kicker"><b>03</b> Jornadas</span>
            <h2 id="h-journeys">Cada pessoa tem uma jornada.</h2>
            <p>Defina as etapas que fazem sentido para a sua igreja, da primeira visita à vida em comunidade, e veja em que ponto cada pessoa está.</p>
          </div>
          <div data-reveal className="l-journey-wrap">
            <ol className="l-journey" aria-label="Etapas da jornada de uma pessoa (exemplo da demonstração)">
              {journey.map((s, j) => <li key={s} style={{ transitionDelay: `${j * 90}ms` }}><i aria-hidden="true" /><span>{s}</span></li>)}
            </ol>
          </div>
        </div>
      </section>

      {/* 7 · Comunicação */}
      <section className="l-comm l-wrap" id="comunicacao" aria-labelledby="h-comm">
        <div className="l-split l-split-bleed-left l-split-flip">
          <div className="l-copy" data-reveal>
            <span className="l-kicker"><b>04</b> Comunicação</span>
            <h2 id="h-comm"><span style={{ whiteSpace: "nowrap" }}>Comunique-se</span> com mais clareza.</h2>
            <p>Modelos de mensagem com o nome da pessoa, pré-visualização e revisão humana antes de qualquer contato. Apenas para quem autorizou.</p>
          </div>
          <div className="l-window l-window-flat-left" data-reveal>
            <Image src="/landing/produto-comunicacao.webp" alt="Tela de preparação de mensagem do Salmo23 Conexão, com modelo e pré-visualização, na demonstração com dados fictícios" width={1604} height={1240} sizes="(max-width: 900px) 100vw, 820px" loading="lazy" />
          </div>
        </div>
      </section>

      <div className="l-wrap l-comm-example"><WelcomeJourney /></div>

      {/* 8 · Área do Membro */}
      <section className="l-member" id="membro" aria-labelledby="h-member">
        <div className="l-wrap l-member-top">
          <div className="l-member-copy" data-reveal>
            <h2 id="h-member">Uma igreja mais próxima. Onde quer que você esteja.</h2>
            <p className="l-lead">Uma experiência pensada também para quem faz parte da comunidade. Avisos, notificações e informações importantes em um ambiente acessível pelo celular.</p>
          </div>
          <div className="l-phones" data-reveal>
            <div className="l-phone l-phone-a"><Image src="/landing/membro-portal.webp" alt="Portal da comunidade no celular, com boas-vindas e informações da igreja, na demonstração com dados fictícios" width={780} height={1268} sizes="(max-width: 900px) 60vw, 290px" loading="lazy" /></div>
            <div className="l-phone l-phone-b"><Image src="/landing/membro-agenda.webp" alt="Agenda da Comunidade Aurora no celular, com os próximos eventos, na demonstração com dados fictícios" width={780} height={928} sizes="(max-width: 900px) 52vw, 290px" loading="lazy" /></div>
          </div>
        </div>
        <figure className="l-member-band">
          <Image src="/landing/foto-circulo-conversa.webp" alt="Pessoas de várias idades sorrindo em um círculo de conversa, com uma Bíblia aberta, em uma sala iluminada da igreja. Imagem ilustrativa." width={1536} height={1024} sizes="100vw" loading="lazy" />
        </figure>
      </section>

      {/* 9 · Implantação assistida */}
      <section className="l-deploy l-wrap" id="implantacao" aria-labelledby="h-deploy">
        <div data-reveal>
          <h2 id="h-deploy">Sua igreja não precisa entender de tecnologia para começar.</h2>
          <p className="l-lead">Nossa equipe acompanha a configuração inicial, orienta sua liderança e ajuda a preparar a plataforma para a realidade da sua comunidade.</p>
        </div>
        <ol className="l-steps">
          {[["Conversa inicial", "Entendemos como sua igreja se organiza hoje."], ["Configuração acompanhada", "Preparamos a plataforma junto com você."], ["Orientação da liderança", "Mostramos como a equipe usa no dia a dia."]].map(([t, b], i) => (
            <li key={t} data-reveal style={{ transitionDelay: `${i * 80}ms` }}><span>{String(i + 1).padStart(2, "0")}</span><h3>{t}</h3><p>{b}</p></li>
          ))}
        </ol>
      </section>

      {/* 10 · Confiança */}
      <section className="l-trust" id="confianca" aria-labelledby="h-trust">
        <div className="l-wrap l-trust-grid">
          <div data-reveal>
            <h2 id="h-trust">Responsabilidade com as informações. Respeito com as pessoas.</h2>
          </div>
          <dl data-reveal>
            <div><dt>Controle de acesso</dt><dd>Cada pessoa da equipe vê apenas o que o seu papel permite.</dd></div>
            <div><dt>Isolamento entre igrejas</dt><dd>As informações de uma igreja não aparecem para outra.</dd></div>
            <div><dt>Proteção dos dados</dt><dd>Contato apenas com quem autorizou, e documentos legais públicos: <Link className="l-link-strong" href="/privacidade">Privacidade</Link> e <Link className="l-link-strong" href="/termos-de-uso">Termos de Uso</Link>.</dd></div>
          </dl>
        </div>
      </section>

      {/* 11 · Fechamento */}
      <section className="l-close" aria-labelledby="h-close">
        <EdgePhoto className="l-close-photo" src="/landing/foto-casal-igreja.webp" sizes="(max-width: 900px) 100vw, 50vw" position="50% 38%"
          alt="Um casal sorri ao olhar juntos para o celular diante da porta de uma igreja, ao entardecer. Imagem ilustrativa." />
        <div className="l-close-copy l-wrap" data-reveal>
          <h2 id="h-close">Mais tempo para o que realmente importa.</h2>
          <p className="l-lead">Conheça uma nova maneira de organizar sua igreja, acompanhar pessoas e fortalecer sua comunidade.</p>
          <a className="l-btn l-btn-gold" href={CONTACT}>Quero conhecer o Salmo23 <ArrowRight size={18} aria-hidden="true" /></a>
        </div>
      </section>

      <footer className="l-footer l-wrap">
        <Brand />
        <p>Tecnologia que conecta vidas.</p>
        <span className="l-footer-note">© 2026 Salmo23 · Fotografias ilustrativas, sem relação com clientes</span>
        <LegalLinks className="legal-links footer-legal" />
      </footer>
    </main>
  );
}
