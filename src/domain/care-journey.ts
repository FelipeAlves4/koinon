import { z } from "zod";

export const MAX_JOURNEY_STEPS = 20;

export const journeyStepSchema = z.strictObject({
  id: z.uuid(),
  title: z.string().trim().min(1, "Dê um título a cada etapa.").max(120, "O título da etapa deve ter até 120 caracteres."),
  instructions: z.string().trim().max(600, "A orientação deve ter até 600 caracteres.").default(""),
  dueDays: z.number("Informe o prazo em dias.").int("O prazo deve ser um número inteiro de dias.").min(0, "O prazo não pode ser negativo.").max(365, "O prazo máximo é de 365 dias.").nullable().default(null),
  createTask: z.boolean().default(false),
  // Default responsible of the step; empty keeps whoever already follows the person.
  assigneeId: z.uuid("Selecione um responsável válido.").nullable().optional(),
  // Permission only: a journey sends nothing, and consent is still required to send.
  allowMessages: z.boolean().optional(),
});

export const journeyDraftSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome da jornada.").max(120, "O nome deve ter até 120 caracteres."),
  description: z.string().trim().max(600, "A descrição deve ter até 600 caracteres."),
  steps: z.array(journeyStepSchema).max(MAX_JOURNEY_STEPS, `Use no máximo ${MAX_JOURNEY_STEPS} etapas.`),
});

export type JourneyStep = z.infer<typeof journeyStepSchema>;
export type JourneyDraft = z.infer<typeof journeyDraftSchema>;

/** Unset options are omitted, so steps without them keep the 06B stored shape. */
export function compactStep({ assigneeId, allowMessages, ...step }: JourneyStep): JourneyStep {
  return { ...step, ...(assigneeId ? { assigneeId } : {}), ...(allowMessages ? { allowMessages } : {}) };
}

export function moveStep<T>(steps: T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset;
  if (index < 0 || index >= steps.length || target < 0 || target >= steps.length) return steps;
  const next = [...steps];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** True when the draft differs from what is published. Key order is irrelevant. */
export function differsFromPublished(draft: JourneyDraft, published: JourneyDraft | null): boolean {
  if (!published) return true;
  const canonical = (value: JourneyDraft) => JSON.stringify([value.name, value.description, value.steps.map(step => [step.id, step.title, step.instructions, step.dueDays, step.createTask, step.assigneeId ?? null, step.allowMessages ?? false])]);
  return canonical(draft) !== canonical(published);
}

export function dueLabel(days: number | null): string {
  if (days === null) return "Sem prazo";
  if (days === 0) return "No mesmo dia";
  return days === 1 ? "Em 1 dia" : `Em ${days} dias`;
}

export function stepPosition(steps: JourneyStep[], stepId: string) {
  const index = steps.findIndex(step => step.id === stepId);
  return { step: steps[index] ?? null, position: index + 1, total: steps.length };
}

type TemplateStep = [title: string, dueDays: number | null, createTask: boolean, instructions: string];
export type JourneyTemplate = { key: string; name: string; description: string; steps: TemplateStep[] };

/** Starting points only: nothing is saved until the manager reviews and saves. */
export const journeyTemplates: JourneyTemplate[] = [
  { key: "novos-visitantes", name: "Novos visitantes", description: "Acolhimento nas primeiras semanas depois da primeira visita.", steps: [
    ["Agradecer a visita", 2, true, "Fazer um contato pessoal respeitando as preferências de comunicação."],
    ["Convidar para o próximo encontro", 7, true, "Informar dia, horário e quem vai recepcionar."],
    ["Apresentar um grupo de convivência", 14, false, "Sugerir um grupo compatível com a rotina da pessoa."],
    ["Conversar sobre os próximos passos", 30, true, "Ouvir como foi a experiência e se deseja continuar."],
  ] },
  { key: "novos-membros", name: "Novos membros", description: "Integração de quem decidiu fazer parte da comunidade.", steps: [
    ["Conversa de boas-vindas", 7, true, "Apresentar a equipe de acompanhamento."],
    ["Encontro de integração", 30, false, "Explicar a organização, os ministérios e os compromissos."],
    ["Entrar em um grupo", 45, true, "Confirmar o grupo e o contato da liderança."],
    ["Conhecer áreas para servir", 60, false, "Apresentar oportunidades sem pressionar."],
  ] },
  { key: "discipulado", name: "Discipulado", description: "Acompanhamento individual ou em pequeno grupo.", steps: [
    ["Definir quem acompanha", 7, true, "Combinar frequência e formato dos encontros."],
    ["Primeiros encontros", 30, false, "Registrar apenas o necessário para dar continuidade."],
    ["Revisão do percurso", 90, true, "Conversar sobre o que ajudou e o que ajustar."],
    ["Encaminhar próximos passos", 120, false, "Combinar como a pessoa segue acompanhada."],
  ] },
  { key: "batismo", name: "Batismo", description: "Preparação para o batismo, do interesse ao acompanhamento posterior.", steps: [
    ["Conversa inicial", 7, true, "Entender a decisão e tirar dúvidas."],
    ["Encontros de preparação", 30, false, "Confirmar presença nos encontros."],
    ["Confirmar data do batismo", 45, true, "Revisar autorizações necessárias, especialmente para menores."],
    ["Acompanhar depois do batismo", 14, true, "Convidar para o discipulado."],
  ] },
];

export function draftFromTemplate(template: JourneyTemplate, newId: () => string): JourneyDraft {
  return { name: template.name, description: template.description, steps: template.steps.map(([title, dueDays, createTask, instructions]) => ({ id: newId(), title, dueDays, createTask, instructions })) };
}
