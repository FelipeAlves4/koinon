"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();
const stage = z.enum(["primeira-visita", "contato-pendente", "contato-realizado", "integracao", "discipulado", "integrado"]);
const taskStatus = z.enum(["pendente", "concluida", "cancelada"]);
const priority = z.enum(["baixa", "media", "alta"]);
const raw = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const optionalUuid = (value: string) => value ? uuid.safeParse(value) : { success: true as const, data: null };
const optionalDate = (value: string) => value ? z.string().date().safeParse(value) : { success: true as const, data: null };

function refresh(personId?: string) {
  revalidatePath("/area/cuidado");
  revalidatePath("/area/pessoas");
  if (personId) revalidatePath(`/area/pessoas/${personId}`);
}

export async function startCareJourney(form: FormData) {
  const personId = uuid.safeParse(raw(form, "personId"));
  const organizationId = uuid.safeParse(raw(form, "organizationId"));
  const assigned = optionalUuid(raw(form, "assignedUserId"));
  if (!personId.success || !organizationId.success || !assigned.success) throw new Error("Solicitação de acompanhamento inválida.");
  const s = await createClient();
  const { error } = await s.rpc("start_care_journey", { p_person_id: personId.data, p_organization_id: organizationId.data, p_assigned_user_id: assigned.data });
  if (error) throw new Error("Não foi possível iniciar o acompanhamento. Confirme que a pessoa está ativa e seu vínculo permite esta ação.");
  refresh(personId.data);
}

export async function moveCareJourney(form: FormData) {
  const journeyId = uuid.safeParse(raw(form, "journeyId"));
  const organizationId = uuid.safeParse(raw(form, "organizationId"));
  const nextStage = stage.safeParse(raw(form, "stage"));
  const dueDate = optionalDate(raw(form, "dueDate"));
  const assigned = optionalUuid(raw(form, "assignedUserId"));
  if (!journeyId.success || !organizationId.success || !nextStage.success || !dueDate.success || !assigned.success) throw new Error("Movimentação de jornada inválida.");
  const s = await createClient();
  const { error } = await s.rpc("move_care_journey", { p_journey_id: journeyId.data, p_organization_id: organizationId.data, p_stage: nextStage.data, p_due_date: dueDate.data, p_assigned_user_id: assigned.data });
  if (error) throw new Error("Não foi possível atualizar a jornada. A operação foi bloqueada para proteger os vínculos da organização.");
  refresh();
}

export async function saveCareTask(form: FormData) {
  const taskId = optionalUuid(raw(form, "taskId"));
  const organizationId = uuid.safeParse(raw(form, "organizationId"));
  const personId = uuid.safeParse(raw(form, "personId"));
  const journeyId = optionalUuid(raw(form, "journeyId"));
  const title = z.string().trim().min(1).max(180).safeParse(raw(form, "title"));
  const taskPriority = priority.safeParse(raw(form, "priority") || "media");
  const dueDate = optionalDate(raw(form, "dueDate"));
  const assigned = optionalUuid(raw(form, "assignedUserId"));
  if (!taskId.success || !organizationId.success || !personId.success || !journeyId.success || !title.success || !taskPriority.success || !dueDate.success || !assigned.success) throw new Error("Revise os dados da tarefa.");
  const s = await createClient();
  const { error } = await s.rpc("save_care_task", { p_task_id: taskId.data, p_organization_id: organizationId.data, p_person_id: personId.data, p_journey_id: journeyId.data, p_title: title.data, p_priority: taskPriority.data, p_due_date: dueDate.data, p_assigned_user_id: assigned.data });
  if (error) throw new Error("Não foi possível salvar a tarefa.");
  refresh(personId.data);
}

export async function setCareTaskStatus(form: FormData) {
  const taskId = uuid.safeParse(raw(form, "taskId"));
  const organizationId = uuid.safeParse(raw(form, "organizationId"));
  const status = taskStatus.safeParse(raw(form, "status"));
  const dueDate = optionalDate(raw(form, "dueDate"));
  if (!taskId.success || !organizationId.success || !status.success || !dueDate.success) throw new Error("Atualização de tarefa inválida.");
  const s = await createClient();
  const { error } = await s.rpc("set_care_task_status", { p_task_id: taskId.data, p_organization_id: organizationId.data, p_status: status.data, p_due_date: dueDate.data });
  if (error) throw new Error("Não foi possível atualizar a tarefa.");
  refresh();
}

export async function recordCareVisit(form: FormData) {
  const personId = uuid.safeParse(raw(form, "personId"));
  const organizationId = uuid.safeParse(raw(form, "organizationId"));
  const congregationId = uuid.safeParse(raw(form, "congregationId"));
  const visitedAt = z.string().date().safeParse(raw(form, "visitedAt"));
  const notes = z.string().trim().max(1000).safeParse(raw(form, "notes"));
  if (!personId.success || !organizationId.success || !congregationId.success || !visitedAt.success || !notes.success) throw new Error("Registro de visita inválido.");
  const s = await createClient();
  const { error } = await s.rpc("record_care_visit", { p_person_id: personId.data, p_organization_id: organizationId.data, p_congregation_id: congregationId.data, p_visited_at: visitedAt.data, p_notes: notes.data || null });
  if (error) throw new Error("Não foi possível registrar a visita. Use uma data válida e uma congregação ativa.");
  refresh(personId.data);
}
