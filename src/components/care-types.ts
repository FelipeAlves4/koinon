export const careStages = [
  ["primeira-visita", "Primeira visita"], ["contato-pendente", "Contato pendente"], ["contato-realizado", "Contato realizado"],
  ["integracao", "Integração"], ["discipulado", "Discipulado"], ["integrado", "Integrado"],
] as const;
export type Stage = (typeof careStages)[number][0];
export type Assignee = { id: string; label: string };
export type CarePerson = { id: string; name: string; status: string; created_at: string; congregation_id: string; congregations: { name: string } | null };
export type CareJourney = { id: string; person_id: string; stage: Stage; due_date: string | null; last_interaction_at: string | null; assigned_user_id: string | null; people: CarePerson | null };
export type CareTask = { id: string; person_id: string; journey_id: string | null; title: string; priority: "baixa" | "media" | "alta"; status: "pendente" | "concluida" | "cancelada"; due_date: string | null; assigned_user_id: string | null };
/** A journey a task may point to, legacy or custom. The label already names the engine and the step. */
export type TaskJourneyOption = { id: string; personId: string; label: string };
