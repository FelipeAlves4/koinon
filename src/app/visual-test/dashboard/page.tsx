import { notFound } from "next/navigation";
import { AreaShellClient } from "@/components/area-shell-client";
import { AreaDashboard } from "@/components/area-dashboard";
import type { AreaContext } from "@/lib/area-data";
import type { DashboardTask, DashboardWork } from "@/lib/area-dashboard";
import type { FirstStep } from "@/lib/first-steps";
import "../../area/dashboard.css";
import "../../comunidade/community-experience.css";

const organization = { id: "00000000-0000-4000-8000-000000000001", name: "Comunidade Exemplo" };
const task = { id: "task-a", person_id: "person-a", title: "Retornar contato de exemplo", priority: "alta", status: "pendente", due_date: "2026-12-06", assigned_user_id: "user-a", created_at: "2026-12-05T14:00:00Z" } satisfies DashboardTask;
const otherTask = { id: "task-b", person_id: "person-b", title: "Preparar visita fictícia", priority: "media", status: "pendente", due_date: "2026-12-09", assigned_user_id: null, created_at: "2026-12-04T14:00:00Z" } satisfies DashboardTask;
const context = {
  userEmail: "pessoa@exemplo.invalid", memberships: [{ organization_id: organization.id, role: "gestor", active: true }],
  organization, organizations: [organization], metrics: { people: 24, members: 19, visitors: 5, journeys: 3, pending: 2 },
  people: [{ id: "person-a", name: "Pessoa de exemplo", status: "visitante", created_at: "2026-12-05T14:00:00Z" }],
  journeys: [], pendingTasks: 2, activeAutomations: null, unavailable: false,
} satisfies AreaContext;
const work = {
  mine: [task], pending: [task, otherTask], overdueCount: 1,
  visitors: [{ id: "person-a", name: "Visitante Exemplo", created_at: "2026-12-05T14:00:00Z" }],
  journeys: [{ id: "journey-a", person_id: "person-a", stage: "contato pendente", due_date: "2026-12-05", assigned_user_id: "user-a", people: { name: "Pessoa de exemplo" } }, { id: "journey-b", person_id: "person-b", stage: "primeira visita", due_date: "2026-12-07", assigned_user_id: null, people: { name: "Visitante Exemplo" } }, { id: "journey-c", person_id: "person-c", stage: "integracao", due_date: "2026-12-12", assigned_user_id: "user-z", people: { name: "Pessoa Sintética" } }],
  recentTasks: [task, otherTask], today: "2026-12-07", userId: "user-a",
} satisfies DashboardWork;

const sampleVerse = { bookId: 1, book: "Livro de exemplo", chapter: 1, verse: 1, text: "Texto fictício para conferir o espaço do versículo do dia nesta prévia.", translation: "exemplo", translationName: "Tradução fictícia", attributionText: "Crédito de demonstração sintético.", attributionUrl: "https://example.invalid/licenca" };
const newSteps = [
  { id: "visitante", title: "Cadastre o primeiro visitante", hint: "Nome e telefone já bastam para começar.", href: "#", done: true },
  { id: "jornada", title: "Crie a primeira jornada", hint: "Os passos de acolhimento da sua igreja.", href: "#", done: false },
  { id: "membros", title: "Convide os membros", hint: "Gere um convite com link e QR Code.", href: "#", done: false },
] satisfies FirstStep[];

export default async function WorkspaceVisualFixture({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { state } = await searchParams;
  const visibleContext = state === "empty" ? { ...context, metrics: { people: 0, members: 0, visitors: 0, journeys: 0, pending: 0 }, people: [], pendingTasks: 0 } : state === "error" ? { ...context, people: [], pendingTasks: null, unavailable: true } : context;
  const visibleWork: DashboardWork | null = state === "restricted" ? null : state === "empty" ? { ...work, mine: [], pending: [], overdueCount: 0, visitors: [], journeys: [], recentTasks: [] } : state === "error" ? { ...work, mine: null, pending: null, overdueCount: null, visitors: null, journeys: null, recentTasks: null } : work;
  return <AreaShellClient module="visao-geral" organization={organization} organizations={context.organizations} userEmail={context.userEmail} canAdminister={false}><AreaDashboard context={visibleContext} work={visibleWork} connectEnabled={false} preview verse={sampleVerse} firstSteps={state === "empty" ? newSteps : null}/></AreaShellClient>;
}
