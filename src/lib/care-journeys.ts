import "server-only";
import type { JourneyDraft } from "@/domain/care-journey";
import { createClient } from "@/lib/supabase/server";

export type JourneyDefinition = {
  id: string; name: string; description: string; revision: number; archived: boolean;
  draft: JourneyDraft; published: (JourneyDraft & { versionId: string; number: number }) | null;
};
export type JourneyInstance = {
  id: string; personId: string; personName: string; journeyName: string; version: number;
  currentStepId: string; steps: JourneyDraft["steps"]; dueDate: string | null; state: "open" | "completed" | "cancelled";
  versionId: string; assigneeId: string | null;
};

/** Open journeys are the work in hand; closed ones are recent history. */
export const journeyLimit = (state?: "open" | "closed") => state === "open" ? 500 : state === "closed" ? 100 : 200;

const one = <T>(value: T | T[] | null): T | null => Array.isArray(value) ? value[0] ?? null : value;

/** RLS limits every row to organizations the caller manages. `null` means unreadable. */
export async function getJourneyDefinitions(organizationId: string): Promise<JourneyDefinition[] | null> {
  const supabase = await createClient();
  const definitions = await supabase.from("care_journey_definitions").select("id,name,description,draft_steps,revision,current_version_id,archived_at").eq("organization_id", organizationId).order("updated_at", { ascending: false });
  if (definitions.error) return null;
  const current = (definitions.data ?? []).flatMap(row => row.current_version_id ? [row.current_version_id as string] : []);
  const versions = current.length ? await supabase.from("care_journey_versions").select("id,version_number,snapshot").eq("organization_id", organizationId).in("id", current) : { data: [], error: null };
  if (versions.error) return null;
  return (definitions.data ?? []).map(row => {
    const version = (versions.data ?? []).find(item => item.id === row.current_version_id);
    return {
      id: row.id, name: row.name, description: row.description, revision: row.revision, archived: Boolean(row.archived_at),
      draft: { name: row.name, description: row.description, steps: row.draft_steps as JourneyDraft["steps"] },
      published: version ? { ...(version.snapshot as JourneyDraft), versionId: version.id, number: version.version_number } : null,
    };
  });
}

/** Active members of the organization. `null` keeps the editor usable without the list. */
export async function getJourneyAssignees(organizationId: string): Promise<{ id: string; label: string }[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_signup_assignees", { p_organization_id: organizationId });
  return error ? null : ((data ?? []) as { user_id: string; label: string }[]).map(row => ({ id: row.user_id, label: row.label }));
}

export async function getJourneyInstances(organizationId: string, options: { personId?: string; state?: "open" | "closed" } = {}): Promise<JourneyInstance[] | null> {
  const supabase = await createClient();
  let query = supabase.from("journeys").select("id,person_id,definition_version_id,assigned_user_id,current_step_id,due_date,completed_at,cancelled_at,people(name),care_journey_versions(version_number,snapshot)").eq("organization_id", organizationId).not("definition_version_id", "is", null);
  if (options.personId) query = query.eq("person_id", options.personId);
  if (options.state === "open") query = query.is("completed_at", null).is("cancelled_at", null);
  if (options.state === "closed") query = query.or("completed_at.not.is.null,cancelled_at.not.is.null");
  const { data, error } = await query.order("started_at", { ascending: false }).limit(journeyLimit(options.state));
  if (error) return null;
  return (data ?? []).flatMap(row => {
    const version = one(row.care_journey_versions as unknown as { version_number: number; snapshot: JourneyDraft } | null);
    if (!version) return [];
    return [{
      id: row.id, personId: row.person_id, personName: one(row.people as unknown as { name: string } | null)?.name ?? "Pessoa indisponível",
      journeyName: version.snapshot.name, version: version.version_number, versionId: row.definition_version_id as string, assigneeId: row.assigned_user_id as string | null, currentStepId: row.current_step_id as string, steps: version.snapshot.steps,
      dueDate: row.due_date, state: row.cancelled_at ? "cancelled" as const : row.completed_at ? "completed" as const : "open" as const,
    }];
  });
}
