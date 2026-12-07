import { notFound } from "next/navigation";
import { UsersRound, HeartHandshake, CheckSquare } from "lucide-react";
import { AreaShellClient } from "@/components/area-shell-client";

export default function WorkspaceVisualFixture() {
  if (process.env.NODE_ENV !== "development") notFound();
  const organization = { id: "00000000-0000-4000-8000-000000000001", name: "Comunidade Exemplo" };
  return <AreaShellClient module="visao-geral" organization={organization} organizations={[organization, { id: "00000000-0000-4000-8000-000000000002", name: "Comunidade de Teste" }]} userEmail="pessoa@exemplo.invalid" canAdminister={false}>
    <section className="area-intro area-dashboard-intro"><div><span>VISÃO GERAL</span><h2>O cuidado certo, no momento certo.</h2><p>Prévia visual com dados fictícios. Nenhum registro operacional é consultado nesta rota de desenvolvimento.</p></div></section>
    <div className="area-metrics"><article><span>Pessoas</span><strong>24</strong><small>dados fictícios</small><UsersRound size={17}/></article><article><span>Visitantes</span><strong>5</strong><small>dados fictícios</small><UsersRound size={17}/></article><article><span>Em acompanhamento</span><strong>3</strong><small>dados fictícios</small><HeartHandshake size={17}/></article><article><span>Tarefas pendentes</span><strong>2</strong><small>dados fictícios</small><CheckSquare size={17}/></article><article><span>Automações ativas</span><strong>—</strong><small>indisponível</small></article></div>
    <section className="area-dashboard-grid"><div className="area-panel"><div className="area-panel-heading"><div><h2>Atividades recentes</h2><p>Últimos cadastros da organização.</p></div></div><div className="area-row"><div><b>Pessoa de exemplo</b><small>Cadastro fictício</small></div><span className="badge">visitante</span></div></div><div className="area-panel"><div className="area-panel-heading"><div><h2>Próximos passos de cuidado</h2><p>Jornadas com prazo registrado.</p></div></div><div className="area-empty" role="status"><h2>Sem compromissos com prazo</h2><p>Prazos aparecerão quando forem registrados.</p></div></div></section>
  </AreaShellClient>;
}
