"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { compactStep, journeyDraftSchema } from "@/domain/care-journey";
import { createClient } from "@/lib/supabase/server";

// Results are returned instead of thrown: production builds redact thrown messages.
export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; message: string };

const uuid = z.uuid();
const revision = z.number().int().positive();

// Authorization lives in the RPCs: each one checks the caller's active manager
// membership and that every ID belongs to that organization.
const messages: Record<string, string> = {
  "journey draft changed": "Este rascunho foi alterado em outra sessão. Recarregue a página antes de salvar.",
  "journey needs at least one step": "Adicione pelo menos uma etapa antes de publicar.",
  "published journey not found": "Esta versão não está mais disponível. Recarregue a página e tente novamente.",
  "person already has an open journey": "Esta pessoa já está em outra jornada personalizada. Conclua ou encerre a atual antes.",
  "journey step changed": "Esta etapa já tinha sido concluída. A tela foi atualizada com a situação atual.",
  "open journey not found": "Esta jornada já foi concluída ou encerrada.",
  "active organization assignee required": "Um responsável escolhido não está mais ativo nesta organização. Revise as etapas.",
  "active person required": "Selecione uma pessoa ativa desta organização.",
  "journey definition not found": "Jornada não encontrada nesta organização.",
  "active organization manager required": "Sua conta não tem vínculo de gestor nesta organização.",
};

function failure(error: { message: string }): { ok: false; message: string } {
  const known = Object.keys(messages).find(key => error.message.includes(key));
  return { ok: false, message: known ? messages[known] : "Não foi possível concluir. Tente novamente." };
}
const invalid = { ok: false as const, message: "Solicitação inválida. Recarregue a página." };

function refresh(personId?: string) {
  for (const path of ["/area", "/area/jornadas", "/area/cuidado"]) revalidatePath(path);
  if (personId) revalidatePath(`/area/pessoas/${personId}`);
}

export async function saveJourneyDraft(input: { organizationId: string; definitionId: string | null; revision: number | null; draft: unknown }): Promise<ActionResult<{ id: string; revision: number }>> {
  const ids = z.object({ organizationId: uuid, definitionId: uuid.nullable(), revision: revision.nullable() }).safeParse(input);
  if (!ids.success) return invalid;
  const draft = journeyDraftSchema.safeParse(input.draft);
  if (!draft.success) return { ok: false, message: draft.error.issues[0]?.message ?? "Revise a jornada." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_care_journey_definition", { p_organization_id: ids.data.organizationId, p_definition_id: ids.data.definitionId, p_name: draft.data.name, p_description: draft.data.description, p_steps: draft.data.steps.map(compactStep), p_expected_revision: ids.data.revision });
  if (error) return failure(error);
  refresh();
  return { ok: true, id: data as string, revision: ids.data.definitionId ? (ids.data.revision ?? 0) + 1 : 1 };
}

async function call(name: string, args: Record<string, unknown>, valid: boolean, personId?: string): Promise<ActionResult<{ id: string | null }>> {
  if (!valid) return invalid;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(name, args);
  if (error) return failure(error);
  refresh(personId);
  return { ok: true, id: typeof data === "string" ? data : null };
}
const all = (...values: string[]) => values.every(value => uuid.safeParse(value).success);

export async function publishJourney(organizationId: string, definitionId: string, expectedRevision: number) {
  return call("publish_care_journey", { p_organization_id: organizationId, p_definition_id: definitionId, p_expected_revision: expectedRevision }, all(organizationId, definitionId) && revision.safeParse(expectedRevision).success);
}
export async function duplicateJourney(organizationId: string, definitionId: string) {
  return call("duplicate_care_journey", { p_organization_id: organizationId, p_definition_id: definitionId }, all(organizationId, definitionId));
}
export async function setJourneyArchived(organizationId: string, definitionId: string, archived: boolean) {
  return call("set_care_journey_archived", { p_organization_id: organizationId, p_definition_id: definitionId, p_archived: archived === true }, all(organizationId, definitionId));
}
export async function enrollPerson(organizationId: string, personId: string, versionId: string, requestId: string): Promise<ActionResult<{ id: string; outcome: "created" | "already_enrolled" | "idempotent_retry" }>> {
  if (!all(organizationId, personId, versionId, requestId)) return invalid;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("enroll_care_journey_result", {
    p_organization_id: organizationId, p_person_id: personId,
    p_version_id: versionId, p_request_id: requestId,
  });
  if (error) return failure(error);
  const parsed = z.object({ id: uuid, outcome: z.enum(["created", "already_enrolled", "idempotent_retry"]) }).safeParse(data);
  if (!parsed.success) return { ok: false, message: "Não foi possível confirmar a inserção. Recarregue a página." };
  refresh(personId);
  return { ok: true, ...parsed.data };
}
export async function completeJourneyStep(organizationId: string, journeyId: string, stepId: string, personId: string) {
  return call("complete_care_journey_step", { p_organization_id: organizationId, p_journey_id: journeyId, p_step_id: stepId }, all(organizationId, journeyId, stepId, personId), personId);
}
export async function cancelJourney(organizationId: string, journeyId: string, personId: string) {
  return call("cancel_care_journey_instance", { p_organization_id: organizationId, p_journey_id: journeyId }, all(organizationId, journeyId, personId), personId);
}
