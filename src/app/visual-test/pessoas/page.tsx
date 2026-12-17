import { notFound } from "next/navigation";
import { AreaShellClient } from "@/components/area-shell-client";
import { PeoplePanel, type Person } from "@/components/people-panel";
import "../../area/pessoas/people.css";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const organization = { id: id(1), name: "Comunidade Exemplo" };
const congregations = [{ id: id(2), name: "Centro", active: true }];
const people: Person[] = [
  { id: id(3), name: "Mariana Costa (sintética)", status: "membro", congregation_id: id(2), created_at: "2026-12-12T12:00:00Z" },
  { id: id(4), name: "João Lima (sintético)", status: "visitante", congregation_id: id(2), created_at: "2026-12-11T12:00:00Z" },
  { id: id(5), name: "Pessoa Sintética Arquivada", status: "arquivado", congregation_id: id(2), created_at: "2026-12-10T12:00:00Z" },
];

/** Development-only visual fixture; no operational data is read or submitted by its tests. */
export default async function PeopleVisualFixture({ searchParams }: { searchParams: Promise<{state?: string}> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { state } = await searchParams;
  const rows = state === "empty" ? [] : people;
  const metrics = state === "unavailable" ? { total: null, members: null, visitors: null, archived: null }
    : { total: rows.length, members: rows.filter(p => p.status === "membro").length, visitors: rows.filter(p => p.status === "visitante").length, archived: rows.filter(p => p.status === "arquivado").length };
  return <AreaShellClient module="pessoas" organization={organization} organizations={[organization]} userEmail="pessoa@exemplo.invalid" canAdminister={false} canManageMembers={true}>
    <PeoplePanel organizationId={organization.id} people={rows} congregations={congregations} filters={{q:"",status:"all",congregation:"all",sort:"recent",page:1}} resultCount={rows.length} metrics={metrics}/>
  </AreaShellClient>;
}
