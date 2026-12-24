"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type EvolutionTerms = { version: string; accepted: boolean; blocked: boolean };

// A autorização (gestor ativo da organização) é verificada dentro das duas funções do banco.
const id = z.uuid();
const terms = z.object({ version: z.string(), accepted: z.boolean(), blocked: z.boolean() });

export async function getEvolutionTerms(organizationId: string): Promise<EvolutionTerms | null> {
  if (!id.safeParse(organizationId).success) return null;
  const { data, error } = await (await createClient()).rpc("evolution_terms_status", { p_organization_id: organizationId });
  const parsed = terms.safeParse(data);
  return !error && parsed.success ? parsed.data : null;
}

export async function acceptEvolutionTerms(organizationId: string, version: string): Promise<boolean> {
  if (!id.safeParse(organizationId).success || !z.string().max(40).safeParse(version).success) return false;
  const { error } = await (await createClient()).rpc("accept_evolution_terms", { p_organization_id: organizationId, p_version: version });
  return !error;
}
