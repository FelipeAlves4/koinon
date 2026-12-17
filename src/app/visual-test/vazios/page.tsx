import { notFound } from "next/navigation";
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
  return <AreaShellClient module={tela} organization={organization} organizations={[organization]} userEmail="pessoa@exemplo.invalid" canAdminister={false}>
    {tela === "automacoes" ? <FlowPanel organizationId={organization.id} automations={[]} templates={[]} messages={[]} attempts={[]}/>
      : tela === "jornadas" ? <JourneyList organizationId={organization.id} definitions={[]} openCounts={{}}/>
      : <PeoplePanel organizationId={organization.id} signup={null} people={[]} congregations={[]} filters={{ q: "", status: "all", congregation: "all", sort: "recent", page: 1 }} resultCount={0} metrics={{ total: 0, members: 0, visitors: 0, archived: 0 }}/>}
  </AreaShellClient>;
}
