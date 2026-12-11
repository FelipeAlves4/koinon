import Link from "next/link";
import type { MemberChurch } from "@/lib/member-community";

export function CommunityHomeView({church,hasPastoralAccess}:{church:MemberChurch;hasPastoralAccess:boolean}){
 const firstName=church.person_name.trim().split(/\s+/)[0]||"você";
 return <div className="community-editorial"><p className="community-kicker">Sua comunidade</p><h1 className="community-title" data-tour-target="home-title" tabIndex={-1}>Olá, {firstName}.</h1>
  <p className="community-lead">Um espaço para acompanhar sua igreja, no seu ritmo. Você está em <strong>{church.organization_name}</strong>.</p>
  <section className="community-section" aria-labelledby="community-welcome"><h2 id="community-welcome">Bem-vindo ao Salmo23</h2><p>Seu acesso à comunidade está ativo. Seu perfil reúne os dados da sua conta e as comunidades às quais você tem acesso.</p><Link className="community-inline-link" href={`/comunidade/perfil?org=${church.organization_id}`}>Ver meu perfil</Link></section>
  <section className="community-section" aria-labelledby="community-next"><h2 id="community-next">Em preparação</h2><p>Avisos, agenda e eventos aparecerão aqui quando estiverem disponíveis. Ainda não há conteúdo publicado nesta área.</p><ul className="community-future-list"><li><strong>Avisos</strong><span>Disponível em uma próxima etapa</span></li><li><strong>Agenda</strong><span>Disponível em uma próxima etapa</span></li><li><strong>Eventos</strong><span>Disponível em uma próxima etapa</span></li></ul></section>
  <section className="community-section" data-tour-target="help" aria-labelledby="community-help"><h2 id="community-help">Precisa de ajuda?</h2><p>Confira sua igreja ativa no topo da página. Para corrigir um dado pessoal ou esclarecer seu vínculo, fale com a equipe da igreja fora deste portal. Você pode voltar a este guia a qualquer momento pelo Perfil.</p><div className="community-help-actions"><Link className="community-button community-button-secondary" href={`/comunidade/perfil?org=${church.organization_id}`}>Abrir Perfil</Link>{hasPastoralAccess&&<Link className="community-button community-button-secondary" href="/area">Ir para gestão pastoral</Link>}</div></section>
 </div>;
}
