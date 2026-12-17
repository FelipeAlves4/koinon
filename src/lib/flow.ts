import { renderTemplatePreview, type TemplateVariable } from "@/lib/message-templates";

export const flowTriggers = ["novo_visitante", "novo_membro", "programado", "tarefa_proxima"] as const;
export type FlowTrigger = (typeof flowTriggers)[number];
export const flowStatuses = ["agendada", "pendente", "processando", "simulada", "enviada", "entregue", "falhou", "cancelada", "bloqueada_por_consentimento", "resultado_incerto"] as const;
export type FlowStatus = (typeof flowStatuses)[number];
export const consentPurposes = ["acolhimento", "eventos", "comunicados"] as const;
export type ConsentPurpose = (typeof consentPurposes)[number];

export const flowPresets: ReadonlyArray<{ name: string; trigger: FlowTrigger; consentPurpose: ConsentPurpose; body: string; recipientStatus: "visitante" | "membro" | "todos" }> = [
  { name: "Boas-vindas ao visitante", trigger: "novo_visitante", consentPurpose: "acolhimento", recipientStatus: "visitante", body: "Olá, {primeiro_nome}! Foi uma alegria receber você na {igreja}. Conte com a gente." },
  { name: "Acompanhamento após a visita", trigger: "novo_visitante", consentPurpose: "acolhimento", recipientStatus: "visitante", body: "Olá, {primeiro_nome}! Como foi sua visita à {igreja}? Estamos por aqui se quiser conversar." },
  { name: "Lembrete de culto", trigger: "programado", consentPurpose: "eventos", recipientStatus: "todos", body: "Olá, {primeiro_nome}! Lembramos que teremos culto em {data}, às {hora}, na {igreja}." },
  { name: "Lembrete de reunião", trigger: "programado", consentPurpose: "comunicados", recipientStatus: "todos", body: "Olá, {primeiro_nome}! {evento} está marcado para {data}, às {hora}." },
];

export const flowTriggerLabel: Record<FlowTrigger, string> = { novo_visitante: "Novo visitante cadastrado", novo_membro: "Novo membro cadastrado", programado: "Data e horário programados", tarefa_proxima: "Tarefa próxima do vencimento" };
export const flowStatusLabel: Record<FlowStatus, string> = { agendada: "Agendada", pendente: "Pendente", processando: "Processando", simulada: "Testada (não enviada)", enviada: "Enviada", entregue: "Entregue", falhou: "Falhou", cancelada: "Cancelada", bloqueada_por_consentimento: "Bloqueada por consentimento", resultado_incerto: "Resultado incerto" };

export function previewFlowMessage(body: string) {
  return renderTemplatePreview(body, { primeiro_nome: "Mariana", nome_completo: "Mariana Costa", nome: "Mariana", igreja: "Comunidade Salmo23", congregacao: "Sede", data: "domingo, 10 de dezembro", hora: "10:00", evento: "Culto de celebração" } satisfies Partial<Record<TemplateVariable, string>>);
}
