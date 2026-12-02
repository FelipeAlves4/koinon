import { AreaShell, EmptyState } from "@/components/area-shell";
import { PeoplePanel, type Congregation, type Person } from "@/components/people-panel";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ module: string }>; searchParams: Promise<{ org?: string }> }) {
  const { module } = await params, q = await searchParams, context = await getAreaContext(q.org);
  if (!context) return <main className="access-state"><EmptyState title="Acesso pendente" body="Sua conta não possui vínculo ativo para este ambiente." /></main>;
  if (module === "pessoas") {
    const s = await createClient(), organizationId = context.organization.id;
    const [people, congregations, total, members, visitors, archived] = await Promise.all([
      s.from("people").select("id,name,status,congregation_id,phone,email,created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }),
      s.from("congregations").select("id,name,active").eq("organization_id", organizationId).order("name"),
      s.from("people").select("id", { count: "exact", head: true }).eq("organization_id", organizationId),
      s.from("people").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("status", "membro"),
      s.from("people").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("status", "visitante"),
      s.from("people").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("status", "arquivado"),
    ]);
    if (people.error || congregations.error) return <AreaShell context={context} module={module}><EmptyState title="Pessoas indisponíveis" body="A migration People ainda não foi aplicada ou a leitura foi bloqueada pela política." /></AreaShell>;
    return <AreaShell context={context} module={module}><PeoplePanel organizationId={organizationId} people={(people.data ?? []) as Person[]} congregations={(congregations.data ?? []) as Congregation[]} metrics={{ total: total.count ?? 0, members: members.count ?? 0, visitors: visitors.count ?? 0, archived: archived.count ?? 0 }} /></AreaShell>;
  }
  if (module === "cuidado") return <AreaShell context={context} module={module}><h2 className="area-title">Acompanhamentos</h2>{context.journeys.length ? <section className="area-panel">{context.journeys.map(j => <div className="area-row" key={j.id}><b>{j.stage}</b><span>{j.due_date ?? "Sem prazo"}</span></div>)}</section> : <EmptyState title="Nenhum acompanhamento ativo" body="Quando existirem jornadas autorizadas, elas aparecerão aqui." />}</AreaShell>;
  return <AreaShell context={context} module={module}><h2 className="area-title">{module === "configuracoes" ? "Configurações da conta" : "Relatórios"}</h2><EmptyState title="Disponibilidade controlada" body="Este módulo ainda não foi liberado para escrita operacional." /></AreaShell>;
}
