import fs from "node:fs";
import path from "node:path";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Brand } from "@/components/brand";
import { LegalLinks } from "@/components/legal/legal-links";
import { CareThread } from "@/components/landing/care-thread";
import { LandingMotion } from "@/components/landing/landing-motion";
import "./landing.css";

/**
 * Destino do convite comercial. A venda é assistida: o operador define `NEXT_PUBLIC_SALMO23_CONTACT_URL`
 * (mailto: ou https:) quando o canal comercial existir; sem isso o botão leva à demonstração, nunca a um destino vazio.
 */
const rawContact = process.env.NEXT_PUBLIC_SALMO23_CONTACT_URL ?? "";
const CONTACT = /^(mailto:|https:\/\/)/.test(rawContact) ? rawContact : "/demo/gestor";

/** Fotografia humana: só aparece quando existir um arquivo com direito de uso em public/landing (ver docs/design). */
const HERO_PHOTO = fs.existsSync(path.join(process.cwd(), "public/landing/hero-comunidade.jpg"));

const problems = [
  { t: "Visitantes sem continuidade", b: "Alguém deixa o contato no domingo. Na quinta, ninguém lembra quem ficou de ligar." },
  { t: "Lideranças sobrecarregadas", b: "Quem lidera vira a memória da igreja: quem está doente, quem sumiu, quem pediu apoio." },
  { t: "Comunicação fragmentada", b: "Um aviso em um grupo, uma lista em outro, um recado em conversa pessoal. Cada um conta uma versão." },
];

const features = [
  { id: "pessoas", n: "01", t: "Conheça quem faz parte da sua igreja.", k: "Gestão de pessoas", b: "Membros, visitantes e congregações em um único cadastro, com filtros e histórico. Sua equipe deixa de procurar em planilhas.", img: "produto-pessoas", alt: "Lista de pessoas da Comunidade Aurora na demonstração, com dados fictícios" },
  { id: "cuidado", n: "02", t: "O cuidado não termina no primeiro encontro.", k: "Cuidado pastoral", b: "Cada visitante tem um responsável, um próximo passo e uma etapa. O que foi combinado fica visível para quem precisa agir.", img: "produto-cuidado", alt: "Quadro de cuidado pastoral por etapas na demonstração, com dados fictícios" },
  { id: "jornadas", n: "03", t: "Cada pessoa tem uma jornada.", k: "Jornadas", b: "Defina as etapas que fazem sentido para a sua igreja, da primeira visita à vida em comunidade, e veja em que ponto cada pessoa está." },
  { id: "comunicacao", n: "04", t: "Comunique-se com mais clareza.", k: "Comunicação", b: "Modelos de mensagem com o nome da pessoa, pré-visualização e revisão humana antes de qualquer contato. Apenas para quem autorizou.", img: "produto-comunicacao", alt: "Tela de preparação de mensagem do Salmo23 Conexão na demonstração, com dados fictícios" },
  { id: "connect", n: "05", t: "Simplifique o trabalho da liderança.", k: "Connect", b: "Um painel que mostra quem acompanhar hoje, o que está atrasado e o que já foi feito. A liderança decide olhando para a tela, não de memória.", img: "produto-visao", alt: "Visão geral do painel do gestor na demonstração, com dados fictícios" },
];

const journey = ["Primeira visita", "Contato pendente", "Contato realizado", "Integração", "Discipulado", "Parte da comunidade"];

export default function Home() {
  return (
    <main className="l23">
      <LandingMotion />
      <header className="l-header l-wrap">
        <Link href="/" aria-label="Salmo23, página inicial"><Brand /></Link>
        <nav aria-label="Navegação principal">
          <a href="#solucao">Plataforma</a><a href="#membro">Área do membro</a><a href="#implantacao">Implantação</a><a href="#confianca">Confiança</a>
        </nav>
        <div className="l-header-end">
          <Link className="l-link" href="/login">Entrar</Link>
          <Link className="l-btn l-btn-ghost" href="/demo/gestor">Demonstração</Link>
        </div>
      </header>

      <section className="l-hero l-wrap" aria-labelledby="h-hero">
        <div className="l-hero-copy">
          <h1 id="h-hero">Sua missão é cuidar de pessoas. <em>A nossa é facilitar esse cuidado.</em></h1>
          <p className="l-lead">Organize membros, acompanhe visitantes, conecte sua equipe e mantenha sua igreja mais próxima de cada pessoa. Tudo em uma única plataforma.</p>
          <div className="l-actions">
            <a className="l-btn l-btn-primary" href="#solucao">Conheça o Salmo23 <ArrowRight size={18} aria-hidden="true" /></a>
            <Link className="l-link-strong" href="/demo/gestor">Explorar demonstração</Link>
          </div>
          <p className="l-fine">A demonstração usa dados fictícios e não exige cadastro.</p>
        </div>
        <div className="l-hero-side">
          {HERO_PHOTO
            ? <Image src="/landing/hero-comunidade.jpg" alt="Pessoas reunidas em uma comunidade" width={900} height={1100} priority sizes="(max-width: 900px) 100vw, 40vw" className="l-photo" />
            : <CareThread />}
        </div>
        <div className="l-hero-product">
          <div className="l-window">
            <div className="l-window-bar" aria-hidden="true"><i /><i /><i /><span>Cuidado pastoral · Comunidade Aurora (demonstração)</span></div>
            <Image src="/landing/produto-cuidado.webp" alt="Quadro de cuidado pastoral com visitantes por etapa e responsável, na demonstração com dados fictícios" width={1204} height={760} priority sizes="(max-width: 900px) 100vw, 1100px" />
          </div>
        </div>
      </section>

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

      <section className="l-solution" id="solucao" aria-labelledby="h-solution">
        <div className="l-wrap">
          <div className="l-section-head" data-reveal>
            <h2 id="h-solution">Tudo o que sua igreja precisa para cuidar melhor, conectado.</h2>
            <p className="l-lead">O Salmo23 reúne gestão, acompanhamento pastoral e comunicação em um ambiente compartilhado pela liderança. Sua equipe sabe quem acompanhar, o que precisa ser feito e qual é o próximo passo.</p>
          </div>
          {features.map((f, i) => (
            <article className={`l-feature${i % 2 ? " l-feature-flip" : ""}`} id={f.id} key={f.id}>
              <div className="l-feature-copy" data-reveal>
                <span className="l-kicker"><b>{f.n}</b> {f.k}</span>
                <h3>{f.t}</h3>
                <p>{f.b}</p>
              </div>
              <div className="l-feature-visual" data-reveal>
                {f.img
                  ? <div className="l-window"><Image src={`/landing/${f.img}.webp`} alt={f.alt} width={1204} height={760} sizes="(max-width: 900px) 100vw, 640px" loading="lazy" /></div>
                  : (
                    <ol className="l-journey" aria-label="Etapas da jornada de uma pessoa (exemplo fictício)">
                      {journey.map((s, j) => <li key={s} style={{ transitionDelay: `${j * 90}ms` }}><i aria-hidden="true" /><span>{s}</span></li>)}
                    </ol>
                  )}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="l-member" id="membro" aria-labelledby="h-member">
        <div className="l-wrap l-member-grid">
          <div data-reveal>
            <h2 id="h-member">Uma igreja mais próxima. Onde quer que você esteja.</h2>
            <p className="l-lead">Uma experiência pensada também para quem faz parte da comunidade. Avisos, notificações e informações importantes em um ambiente acessível pelo celular.</p>
          </div>
          <div className="l-phone-wrap" data-reveal>
            <div className="l-phone">
              <Image src="/landing/membro-celular.webp" alt="Portal da comunidade no celular, na demonstração com dados fictícios" width={780} height={1268} sizes="(max-width: 900px) 280px, 320px" loading="lazy" />
            </div>
          </div>
        </div>
      </section>

      <section className="l-deploy l-wrap" id="implantacao" aria-labelledby="h-deploy">
        <div data-reveal>
          <h2 id="h-deploy">Sua igreja não precisa entender de tecnologia para começar.</h2>
          <p className="l-lead">Nossa equipe acompanha a configuração inicial, orienta sua liderança e ajuda a preparar a plataforma para a realidade da sua comunidade.</p>
        </div>
        <ol className="l-steps">
          {[["Conversa inicial", "Entendemos como sua igreja se organiza hoje."], ["Configuração acompanhada", "Preparamos a plataforma junto com você."], ["Orientação da liderança", "Mostramos como a equipe usa o dia a dia."]].map(([t, b], i) => (
            <li key={t} data-reveal style={{ transitionDelay: `${i * 80}ms` }}><span>{String(i + 1).padStart(2, "0")}</span><h3>{t}</h3><p>{b}</p></li>
          ))}
        </ol>
      </section>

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

      <section className="l-close" aria-labelledby="h-close">
        <div className="l-wrap l-close-inner" data-reveal>
          <div>
            <h2 id="h-close">Mais tempo para o que realmente importa.</h2>
            <p className="l-lead">Conheça uma nova maneira de organizar sua igreja, acompanhar pessoas e fortalecer sua comunidade.</p>
          </div>
          <a className="l-btn l-btn-gold" href={CONTACT}>Quero conhecer o Salmo23 <ArrowRight size={18} aria-hidden="true" /></a>
        </div>
      </section>

      <footer className="l-footer l-wrap">
        <Brand />
        <p>Tecnologia que conecta vidas.</p>
        <span>© 2026 Salmo23</span>
        <LegalLinks className="legal-links footer-legal" />
      </footer>
    </main>
  );
}
