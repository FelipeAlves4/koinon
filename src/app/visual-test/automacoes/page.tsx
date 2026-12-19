import { notFound } from "next/navigation";
import { AreaShellClient } from "@/components/area-shell-client";
import type { FlowOccurrence } from "@/lib/flow";
import { FlowPanel, type FlowAutomation, type FlowAttempt, type FlowMessage, type FlowTemplate } from "@/components/flow-panel";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const organization = { id: id(1), name: "Comunidade Exemplo" };
const date = "2027-01-12T13:00:00Z";
const templates: FlowTemplate[] = [
  { id: id(2), name: "Boas-vindas", purpose: "acolhimento", body: "Olá, {primeiro_nome}! Que alegria receber você na {igreja}. Conte com nossa equipe de cuidado.", active: true },
  { id: id(3), name: "Lembrete de encontro", purpose: "eventos", body: "Olá, {primeiro_nome}! Nosso encontro será em {data}, às {hora}.", active: true },
];
const base: FlowAutomation = { id: id(4), name: "Acolhimento de visitantes", trigger_type: "novo_visitante", recipient_status: "visitante", template_id: templates[0].id, consent_purpose: "acolhimento", delay_minutes: 30, send_time: null, scheduled_at: null, next_run_at: null, active: true, provider: "simulado", updated_at: date };
const automations: FlowAutomation[] = [base, { ...base, id: id(5), name: "Lembrete de encontro", trigger_type: "programado", recipient_status: "todos", template_id: templates[1].id, consent_purpose: "eventos", delay_minutes: 0, scheduled_at: date, next_run_at: date, active: false }];
const messages: FlowMessage[] = (["agendada", "pendente", "simulada", "bloqueada_por_consentimento", "resultado_incerto", "entregue"] as const).map((status,index) => ({ id: id(20 + index), automation_id: index === 1 ? id(5) : base.id, provider: "simulado", person_id: id(40 + index), rendered_body: "Olá, pessoa de exemplo! Esta é uma mensagem sintética para revisar o layout.", scheduled_at: date, status, attempts: index < 2 ? 0 : 1, last_error: null, created_at: date }));
const weekly: FlowAutomation = { ...base, id: id(6), name: "Versículo semanal", trigger_type: "semanal", recipient_status: "todos", delay_minutes: 0, send_time: "09:00:00", next_run_at: date, weekly_day: 0, weekly_channel_id: id(7), recipient_ids: [id(40)], consent_purpose: "comunicados" };
const weeklyMessages: FlowMessage[] = (["pendente", "aceita"] as const).map((status, index) => ({ id: id(60 + index), automation_id: weekly.id, person_id: id(40), provider: "evolution", rendered_body: "Versículo da semana sintético.", scheduled_at: date, status, attempts: index, last_error: null, created_at: date }));
const occurrences: FlowOccurrence[] = [
  { id: id(70), automation_id: weekly.id, occurrence_at: "2027-01-10T12:00:00Z", outcome: "aguardando", reason: "piloto_indisponivel", queued_count: null },
  { id: id(71), automation_id: weekly.id, occurrence_at: "2027-01-03T12:00:00Z", outcome: "perdida", reason: "canal_indisponivel", queued_count: 0 },
  { id: id(72), automation_id: weekly.id, occurrence_at: "2026-12-27T12:00:00Z", outcome: "preparada", reason: null, queued_count: 1 },
];
const attempts: FlowAttempt[] = [{ id: id(90), outbox_id: messages[2].id, outcome: "simulated", created_at: date }];

/** Development-only: synthetic visual fixture, no data reads or submissions. */
export default async function FlowVisualFixture({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { state } = await searchParams;
  const rows = state === "empty" ? [] : state === "weekly" ? [weekly, base] : state === "external" ? [{ ...base, provider: "whatsapp_cloud" as const }] : automations;
  return <AreaShellClient module="automacoes" organization={organization} organizations={[organization]} userEmail="pessoa@exemplo.invalid" canAdminister={false}>
    <FlowPanel organizationId={organization.id} automations={rows} templates={state === "empty" ? [] : templates} messages={state === "empty" ? [] : state === "weekly" ? weeklyMessages : messages} attempts={state === "empty" ? [] : attempts} channelAuthorized={state === "weekly"} occurrences={state === "weekly" ? occurrences : []}/>
  </AreaShellClient>;
}
