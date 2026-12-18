import { notFound } from "next/navigation";
import { CongregationsView } from "@/components/congregations-view";
import { MembersView } from "@/components/members-view";
import "../../area/membros/members.css";
import { AreaShellClient } from "@/components/area-shell-client";
import { FlowPanel } from "@/components/flow-panel";
import { JourneyList } from "@/components/journey-list";
import { PeoplePanel } from "@/components/people-panel";
import "../../area/pessoas/people.css";
import "../../area/jornadas/journeys.css";

/** Development-only: the screens of a brand-new church, with no operational read. */
export default async function EmptyScreensFixture({ searchParams }: { searchParams: Promise<{ tela?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { tela = "pessoas" } = await searchParams;
  const organization = { id: "00000000-0000-4000-8000-000000000001", name: "Comunidade Exemplo" };
  const sede = { id: "00000000-0000-4000-8000-0000000000c1", name: "Sede", city: "Cidade Exemplo", state: "SP", active: true };
  const filled = tela.endsWith("-cheia");
  return <AreaShellClient module={tela.startsWith("convites") ? "membros" : tela.replace("-cheia", "")} organization={organization} organizations={[organization]} userEmail="pessoa@exemplo.invalid" canAdminister={false} canManageMembers>
    {tela.startsWith("congregacoes") ? <CongregationsView organizationId={organization.id} organizationName={organization.name} churches={filled ? [sede] : []} error={false}/>
      : tela.startsWith("convites") ? <MembersView organizationId={organization.id} search="" origin="https://exemplo.invalid" failed={false} churchesError={false} invites={filled ? [{ id: "i1", slug: "convite-sintetico", expires_at: "2099-01-01T12:00:00Z", revoked_at: null }] : []} requests={filled ? [{ id: "r1", identity_id: "u1", requested_name: "Pessoa Sintética", created_at: "2026-12-10T12:00:00Z" }] : []} churches={[sede]} people={[]} accesses={filled ? [{ identity_id: "u2", person_id: "p2", revoked_at: null }] : []} revoked={[]} names={new Map([["p2", "Outra Pessoa Sintética"]])}/>
      : tela === "automacoes" ? <FlowPanel organizationId={organization.id} automations={[]} templates={[]} messages={[]} attempts={[]}/>
      : tela === "jornadas" ? <JourneyList organizationId={organization.id} definitions={[]} openCounts={{}}/>
      : <PeoplePanel organizationId={organization.id} signup={null} people={[]} congregations={[sede]} filters={{ q: "", status: "all", congregation: "all", sort: "recent", page: 1 }} resultCount={0} metrics={{ total: 0, members: 0, visitors: 0, archived: 0 }}/>}
  </AreaShellClient>;
}
