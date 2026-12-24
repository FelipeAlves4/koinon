import { renderTemplatePreview, type TemplateVariable } from "@/lib/message-templates";

export const flowTriggers = ["novo_visitante", "novo_membro", "programado", "tarefa_proxima", "semanal"] as const;
export type FlowTrigger = (typeof flowTriggers)[number];
export const flowStatuses = ["agendada", "pendente", "processando", "simulada", "aceita", "enviada", "entregue", "lida", "falhou", "cancelada", "bloqueada_por_consentimento", "resultado_incerto"] as const;
export type FlowStatus = (typeof flowStatuses)[number];
export const consentPurposes = ["acolhimento", "eventos", "comunicados"] as const;
export type ConsentPurpose = (typeof consentPurposes)[number];

export function nextWeeklyRun(now: Date, dayOfWeek: number, time: string, timeZone = "America/Sao_Paulo") {
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6 || !/^\d{2}:\d{2}$/.test(time)) throw new Error("Invalid weekly schedule");
  const [hour, minute] = time.split(":").map(Number);
  if (hour > 23 || minute > 59) throw new Error("Invalid weekly schedule");
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now).map(part => [part.type, part.value]));
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const localDay = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
  let days = (dayOfWeek - weekdays.indexOf(String(parts.weekday)) + 7) % 7;
  if (days === 0 && (hour < Number(parts.hour) || (hour === Number(parts.hour) && minute <= Number(parts.minute)))) days = 7;
  const scheduledLocal = new Date(localDay + days * 86_400_000);
  const desiredUtc = Date.UTC(scheduledLocal.getUTCFullYear(), scheduledLocal.getUTCMonth(), scheduledLocal.getUTCDate(), hour, minute);
  const actual = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(desiredUtc)).map(part => [part.type, part.value]));
  const actualAsUtc = Date.UTC(Number(actual.year), Number(actual.month) - 1, Number(actual.day), Number(actual.hour), Number(actual.minute));
  return new Date(desiredUtc + desiredUtc - actualAsUtc);
}

export const flowPresets: ReadonlyArray<{ name: string; trigger: FlowTrigger; consentPurpose: ConsentPurpose; body: string; recipientStatus: "visitante" | "membro" | "todos" }> = [
  { name: "Boas-vindas ao visitante", trigger: "novo_visitante", consentPurpose: "acolhimento", recipientStatus: "visitante", body: "Olá, {primeiro_nome}! Foi uma alegria receber você na {igreja}. Conte com a gente." },
  { name: "Acompanhamento após a visita", trigger: "novo_visitante", consentPurpose: "acolhimento", recipientStatus: "visitante", body: "Olá, {primeiro_nome}! Como foi sua visita à {igreja}? Estamos por aqui se quiser conversar." },
  { name: "Lembrete de culto", trigger: "programado", consentPurpose: "eventos", recipientStatus: "todos", body: "Olá, {primeiro_nome}! Lembramos que teremos culto em {data}, às {hora}, na {igreja}." },
  { name: "Lembrete de reunião", trigger: "programado", consentPurpose: "comunicados", recipientStatus: "todos", body: "Olá, {primeiro_nome}! {evento} está marcado para {data}, às {hora}." },
];

export const flowTriggerLabel: Record<FlowTrigger, string> = { novo_visitante: "Novo visitante cadastrado", novo_membro: "Novo membro cadastrado", programado: "Data e horário programados", tarefa_proxima: "Tarefa próxima do vencimento", semanal: "Toda semana" };
export const flowStatusLabel: Record<FlowStatus, string> = { agendada: "Agendada", pendente: "Pendente", processando: "Processando", simulada: "Testada (não enviada)", aceita: "Aceita pelo provedor (entrega não confirmada)", enviada: "Enviada", entregue: "Entregue", lida: "Lida", falhou: "Falhou", cancelada: "Cancelada", bloqueada_por_consentimento: "Bloqueada por consentimento", resultado_incerto: "Resultado incerto" };

export function previewFlowMessage(body: string) {
  return renderTemplatePreview(body, { primeiro_nome: "Mariana", nome_completo: "Mariana Costa", nome: "Mariana", igreja: "Comunidade Salmo23", congregacao: "Sede", data: "domingo, 10 de dezembro", hora: "10:00", evento: "Culto de celebração" } satisfies Partial<Record<TemplateVariable, string>>);
}

export type FlowProvider = "simulado" | "whatsapp_cloud" | "waha" | "evolution";
const providerLabels: Record<FlowProvider, string> = { simulado: "Simulado (não envia)", whatsapp_cloud: "WhatsApp Cloud", waha: "WAHA", evolution: "WhatsApp Evolution" };

/** A rotina semanal guarda `provider = simulado` na automação, mas envia pelo canal Evolution escolhido nela. */
export function flowProviderLabel(trigger: FlowTrigger, provider: FlowProvider) {
  return trigger === "semanal" ? providerLabels.evolution : providerLabels[provider];
}

/** Diz, por mensagem, se ela realmente sai. `null` quando o provedor é desconhecido: não inventa promessa. */
export function flowMessageDeliveryNote(provider: string | undefined, waiting: boolean, overdue = false) {
  if (provider === "simulado") return waiting ? "Simulação: não será enviada" : "Simulação: nada foi enviado";
  if (provider === "evolution") {
    if (waiting && overdue) return "Atrasada: ainda não foi processada. Confira se o envio está liberado";
    return waiting ? "Via WhatsApp Evolution; só sai com o envio liberado" : "Via WhatsApp Evolution";
  }
  return null;
}

/** Mensagem semanal cancelada por ter esperado mais que a tolerância na fila. */
export const flowExpiredMessageNote = "Expirada: ficou mais de 1 hora na fila e não será enviada";
export const flowIsExpired = (lastError: string | null | undefined) => lastError === "weekly_occurrence_expired";

/** Quanto tempo uma mensagem do Evolution pode esperar na fila antes de a tela avisar que algo não a processou. */
export const flowOverdueAfterMs = 5 * 60_000;
export const flowIsOverdue = (scheduledAt: string, now: string) => new Date(now).getTime() - new Date(scheduledAt).getTime() > flowOverdueAfterMs;

/** Aviso da rotina semanal: reflete só o que a tela enxerga (canal e liberação). As flags de envio ficam no servidor. */
export function flowWeeklyNotice(channelAuthorized: boolean) {
  return channelAuthorized
    ? "o canal Evolution está conectado e liberado para a igreja. Se o envio também estiver liberado no servidor, as mensagens saem no horário; esta tela não consegue ver essa liberação. “Aceita pelo provedor” ainda não é entrega."
    : "nenhum canal Evolution conectado e autorizado foi encontrado, então nada será enviado. A ocorrência fica registrada no Histórico.";
}

/** Aceita pelo provedor não é entrega: tem contador próprio, separado de enviadas e entregues. */
export function summarizeFlowMessages(messages: ReadonlyArray<{ status: FlowStatus }>) {
  const count = (statuses: readonly FlowStatus[]) => messages.filter(message => statuses.includes(message.status)).length;
  return {
    aguardando: count(["agendada", "pendente", "processando"]),
    simulada: count(["simulada"]),
    aceita: count(["aceita"]),
    enviadaOuEntregue: count(["enviada", "entregue", "lida"]),
    falhou: count(["falhou", "resultado_incerto"])
  };
}

/** Tolerância da rotina semanal: a ocorrência pode ser preparada até 1 hora depois do horário (igual a `flow_weekly_late_after()` no SQL). */
export const flowWeeklyGraceMinutes = 60;

export const flowOccurrenceOutcomes = ["aguardando", "preparada", "perdida", "sem_destinatarios", "sem_elegiveis", "cancelada"] as const;
export type FlowOccurrenceOutcome = (typeof flowOccurrenceOutcomes)[number];
export type FlowOccurrence = { id: string; automation_id: string; occurrence_at: string; outcome: FlowOccurrenceOutcome; reason: string | null; queued_count: number | null };

const occurrenceCause: Record<string, string> = {
  canal_indisponivel: "o canal Evolution está desconectado, pausado ou sem telefone",
  piloto_indisponivel: "o Evolution não está liberado para a igreja (termo de risco não aceito ou bloqueado)",
  organizacao_inativa: "a organização não está ativa",
  modelo_inativo: "o modelo de mensagem está inativo",
  atrasada: "a rotina não foi processada no horário (por exemplo, o agendador estava parado)",
  nao_processada: "as mensagens ficaram na fila e não foram processadas a tempo (envio não liberado ou worker parado)"
};

/** Resultado de uma ocorrência da rotina semanal em linguagem do gestor. Nunca promete envio. */
export function flowOccurrenceResult(outcome: FlowOccurrenceOutcome, reason: string | null, queued: number | null) {
  const cause = reason ? occurrenceCause[reason] : undefined;
  switch (outcome) {
    case "aguardando": return { tone: "warning", title: "Aguardando", detail: `Ainda não saiu: ${cause ?? "algo impede o envio"}. A rotina tenta a cada minuto até ${flowWeeklyGraceMinutes} minutos depois do horário; depois disso a ocorrência é perdida.` };
    case "preparada": return { tone: "neutral", title: "Preparada para envio", detail: `${queued ?? 0} mensagem(ns) entraram na fila. Acompanhe cada uma no Histórico: só "Enviada" ou "Entregue" confirmam a saída.` };
    case "perdida": return { tone: "danger", title: "Não enviada (perdida)", detail: `Passou mais de ${flowWeeklyGraceMinutes} minutos do horário e ${cause ?? "a mensagem não pôde ser preparada"}. Esta ocorrência não será enviada depois; a rotina segue na próxima semana. Se ainda quiser avisar, use a Central de disparos em Comunicação.` };
    case "sem_destinatarios": return { tone: "warning", title: "Sem destinatários", detail: "A rotina não tem pessoas selecionadas. Nada foi preparado." };
    case "sem_elegiveis": return { tone: "warning", title: "Ninguém elegível", detail: "No horário, nenhum destinatário tinha consentimento e telefone válidos. Nada foi preparado." };
    case "cancelada": return { tone: "neutral", title: "Cancelada", detail: "A rotina foi pausada ou editada antes do envio." };
  }
}
