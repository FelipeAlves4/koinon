import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";
import type { AreaContext } from "@/lib/area-data";

export type DashboardTask = {
  id: string;
  person_id: string;
  title: string;
  priority: "baixa" | "media" | "alta";
  status: "pendente" | "concluida" | "cancelada";
  due_date: string | null;
  assigned_user_id: string | null;
  created_at: string;
};
export type DashboardVisitor = { id: string; name: string; created_at: string };
export type DashboardJourney = {
  id: string;
  person_id: string;
  stage: string;
  due_date: string;
  assigned_user_id: string | null;
  people: { name: string } | null;
};

export type DashboardWork = {
  mine: DashboardTask[] | null;
  pending: DashboardTask[] | null;
  overdueCount: number | null;
  visitors: DashboardVisitor[] | null;
  journeys: DashboardJourney[] | null;
  recentTasks: DashboardTask[] | null;
  today: string;
  /** Usuário da sessão, só para rotular "Você" no responsável da jornada. */
  userId?: string;
};

export function businessToday(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** "Journey name: step title" for configurable journeys, which have no fixed stage. */
export function versionedStageLabel(version: unknown, stepId: string | null): string {
  const row = (Array.isArray(version) ? version[0] : version) as { snapshot?: { name: string; steps: { id: string; title: string }[] } } | null | undefined;
  const title = row?.snapshot?.steps.find(step => step.id === stepId)?.title;
  return title ? `${row!.snapshot!.name}: ${title}` : "Jornada personalizada";
}

const priorityWeight = { alta: 0, media: 1, baixa: 2 };
export function rankTasks(tasks: DashboardTask[], today: string): DashboardTask[] {
  return [...tasks].sort((a, b) => {
    const aLate = a.due_date !== null && a.due_date < today;
    const bLate = b.due_date !== null && b.due_date < today;
    if (aLate !== bLate) return aLate ? -1 : 1;
    const dateOrder = (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31");
    return dateOrder || priorityWeight[a.priority] - priorityWeight[b.priority];
  });
}

export async function getDashboardWork(context: AreaContext): Promise<DashboardWork | null> {
  const organizationId = context.organization.id;
  if (!context.memberships.some(membership => membership.organization_id === organizationId && membership.role === "gestor" && membership.active)) return null;

  const user = await getSessionUser();
  if (!user) return null;
  const supabase = await createClient();
  const today = businessToday();
  const [mine, pending, overdue, visitors, journeys, recentTasks] = await Promise.all([
    supabase.from("care_tasks").select("id,person_id,title,priority,status,due_date,assigned_user_id,created_at")
      .eq("organization_id", organizationId).eq("status", "pendente").eq("assigned_user_id", user.id)
      .order("due_date", { ascending: true, nullsFirst: false }).limit(12),
    supabase.from("care_tasks").select("id,person_id,title,priority,status,due_date,assigned_user_id,created_at")
      .eq("organization_id", organizationId).eq("status", "pendente")
      .order("due_date", { ascending: true, nullsFirst: false }).limit(12),
    supabase.from("care_tasks").select("id", { count: "exact", head: true })
      .eq("organization_id", organizationId).eq("status", "pendente").lt("due_date", today),
    supabase.from("people").select("id,name,created_at")
      .eq("organization_id", organizationId).eq("status", "visitante")
      .order("created_at", { ascending: false }).limit(5),
    supabase.from("journeys").select("id,person_id,stage,due_date,assigned_user_id,current_step_id,people(name),care_journey_versions(snapshot)")
      .eq("organization_id", organizationId).not("due_date", "is", null).or("definition_version_id.not.is.null,stage.neq.integrado")
      .order("due_date", { ascending: true }).limit(6),
    supabase.from("care_tasks").select("id,person_id,title,priority,status,due_date,assigned_user_id,created_at")
      .eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(5),
  ]);
  return {
    mine: mine.error ? null : rankTasks((mine.data ?? []) as DashboardTask[], today),
    pending: pending.error ? null : rankTasks((pending.data ?? []) as DashboardTask[], today),
    overdueCount: overdue.error ? null : overdue.count,
    visitors: visitors.error ? null : (visitors.data ?? []) as DashboardVisitor[],
    journeys: journeys.error ? null : (journeys.data ?? []).map(({ current_step_id, care_journey_versions, ...item }) => ({
      ...item, stage: item.stage?.replaceAll("-", " ") ?? versionedStageLabel(care_journey_versions, current_step_id),
      people: Array.isArray(item.people) ? item.people[0] ?? null : item.people,
    })) as DashboardJourney[],
    recentTasks: recentTasks.error ? null : (recentTasks.data ?? []) as DashboardTask[],
    today,
    userId: user.id,
  };
}
