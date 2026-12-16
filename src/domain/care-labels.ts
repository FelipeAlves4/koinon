/** Rótulos em português para os valores gravados de cuidado; um valor desconhecido nunca aparece cru. */
const priorities: Record<string, string> = { baixa: "Baixa", media: "Média", alta: "Alta" };
const taskStatuses: Record<string, string> = { pendente: "Pendente", concluida: "Concluída", cancelada: "Cancelada" };
const stages: Record<string, string> = {
  "primeira-visita": "Primeira visita", "contato-pendente": "Contato pendente", "contato-realizado": "Contato realizado",
  integracao: "Integração", discipulado: "Discipulado", integrado: "Integrado",
};

const readable = (value: string) => value.replace(/[-_]+/g, " ").replace(/^./, first => first.toLocaleUpperCase("pt-BR"));

export const priorityLabel = (value: string) => priorities[value] ?? readable(value);
export const taskStatusLabel = (value: string) => taskStatuses[value] ?? readable(value);
export const stageLabel = (value: string) => stages[value.replaceAll(" ", "-")] ?? readable(value);
