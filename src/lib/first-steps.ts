import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { AreaContext } from "@/lib/area-data";
import { centerEnabled } from "@/lib/whatsapp-center-bff";

export type FirstStep = { id: "membros" | "visitante" | "jornada" | "whatsapp"; title: string; hint: string; href: string; done: boolean };

/** `null` num contador significa "não sei"; `whatsapp: undefined` significa que o recurso não existe neste ambiente. */
export type FirstStepsCounts = { memberInvites: number | null; people: number | null; journeys: number | null; whatsapp?: number | null };

/** Sem certeza sobre algum passo, ou com tudo feito, o cartão não aparece: progresso nunca é presumido. */
export function buildFirstSteps(counts: FirstStepsCounts, organizationId: string): FirstStep[] | null {
  if (Object.values(counts).some(value => value === null)) return null;
  const org = encodeURIComponent(organizationId);
  const steps: FirstStep[] = [
    { id: "visitante", title: "Cadastre o primeiro visitante", hint: "Nome e telefone já bastam para começar.", href: `/area/pessoas?org=${org}&novo=visitante`, done: Boolean(counts.people) },
    { id: "jornada", title: "Crie a primeira jornada", hint: "Os passos de acolhimento da sua igreja.", href: `/area/jornadas?org=${org}`, done: Boolean(counts.journeys) },
    { id: "membros", title: "Convide os membros", hint: "Gere um convite com link e QR Code.", href: `/area/membros?org=${org}`, done: Boolean(counts.memberInvites) },
  ];
  if (counts.whatsapp !== undefined) steps.push({ id: "whatsapp", title: "Conecte o WhatsApp", hint: "Fale com as pessoas pelo número da igreja.", href: `/area/comunicacao?org=${org}`, done: Boolean(counts.whatsapp) });
  return steps.every(step => step.done) ? null : steps;
}

/** Só para gestor. Leituras de contagem sob a RLS da própria sessão. */
export async function getFirstSteps(context: AreaContext): Promise<FirstStep[] | null> {
  const organizationId = context.organization.id;
  const isManager = context.memberships.some(m => m.organization_id === organizationId && m.role === "gestor" && m.active);
  if (!isManager || context.unavailable) return null;
  const supabase = await createClient();
  const head = { count: "exact" as const, head: true };
  const [invites, definitions, whatsapp] = await Promise.all([
    supabase.from("member_invites").select("id", head).eq("organization_id", organizationId),
    supabase.from("care_journey_definitions").select("id", head).eq("organization_id", organizationId),
    // O canal "mock" é simulação: não conta como WhatsApp conectado.
    centerEnabled() ? supabase.from("whatsapp_channels").select("id", head).eq("organization_id", organizationId).eq("state", "connected").neq("provider", "mock") : null,
  ]);
  const count = (result: { error: unknown; count: number | null }) => result.error ? null : result.count;
  const journeys = context.metrics.journeys;
  const definitionCount = count(definitions);
  return buildFirstSteps({
    memberInvites: count(invites),
    people: context.metrics.people,
    journeys: definitionCount === null || journeys === null ? null : definitionCount + journeys,
    ...(whatsapp ? { whatsapp: count(whatsapp) } : {}),
  }, organizationId);
}
