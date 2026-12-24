import { describe, expect, it } from "vitest";
import { flowExpiredMessageNote, flowIsExpired, flowIsOverdue, flowMessageDeliveryNote, flowOccurrenceResult, flowWeeklyGraceMinutes, flowProviderLabel, flowStatuses, flowStatusLabel, flowWeeklyNotice, summarizeFlowMessages } from "./flow";

describe("Flow delivery clarity", () => {
  it("labels the weekly routine by its Evolution channel, not by the stored simulated provider", () => {
    expect(flowProviderLabel("semanal", "simulado")).toBe("WhatsApp Evolution");
    expect(flowProviderLabel("novo_visitante", "simulado")).toBe("Simulado (não envia)");
    expect(flowProviderLabel("programado", "whatsapp_cloud")).toBe("WhatsApp Cloud");
    expect(flowProviderLabel("tarefa_proxima", "waha")).toBe("WAHA");
  });

  it("has a label for every status the Evolution worker can write", () => {
    for (const status of ["aceita", "lida", "processando"] as const) {
      expect(flowStatuses).toContain(status);
      expect(flowStatusLabel[status]).toBeTruthy();
    }
    expect(flowStatusLabel.aceita).toMatch(/entrega não confirmada/i);
  });

  it("explains per message whether it will really leave", () => {
    expect(flowMessageDeliveryNote("simulado", true)).toMatch(/não será enviada/i);
    expect(flowMessageDeliveryNote("simulado", false)).toMatch(/nada foi enviado/i);
    expect(flowMessageDeliveryNote("evolution", true)).toMatch(/Evolution/);
    expect(flowMessageDeliveryNote("evolution", true)).toMatch(/liberado/i);
    expect(flowMessageDeliveryNote("evolution", false)).toBe("Via WhatsApp Evolution");
    expect(flowMessageDeliveryNote(undefined, true)).toBeNull();
  });

  it("counts accepted, processing and read messages without calling accepted a delivery", () => {
    const status = (value: string) => ({ status: value }) as never;
    const counts = summarizeFlowMessages(["agendada", "pendente", "processando", "simulada", "aceita", "enviada", "entregue", "lida", "falhou", "resultado_incerto", "cancelada"].map(status));
    expect(counts).toEqual({ aguardando: 3, simulada: 1, aceita: 1, enviadaOuEntregue: 3, falhou: 2 });
  });

  it("never promises sending: the weekly notice only states what the screen can see", () => {
    expect(flowWeeklyNotice(true)).toMatch(/não consegue ver essa liberação/);
    expect(flowWeeklyNotice(true)).toMatch(/ainda não é entrega/);
    expect(flowWeeklyNotice(false)).toMatch(/nada será enviado/);
    expect(flowWeeklyNotice(false)).not.toMatch(/saem no horário/);
  });

  it("flags an Evolution message that sat in the queue past the expected processing time", () => {
    expect(flowIsOverdue("2027-01-12T13:00:00Z", "2027-01-12T13:04:00Z")).toBe(false);
    expect(flowIsOverdue("2027-01-12T13:00:00Z", "2027-01-12T13:06:00Z")).toBe(true);
    expect(flowMessageDeliveryNote("evolution", true, true)).toMatch(/Atrasada/);
    expect(flowMessageDeliveryNote("simulado", true, true)).toMatch(/não será enviada/);
  });

  it("explains every weekly occurrence result without promising delivery", () => {
    const lost = flowOccurrenceResult("perdida", "canal_indisponivel", 0);
    expect(lost.title).toMatch(/perdida/);
    expect(lost.detail).toMatch(/não será enviada depois/);
    expect(lost.detail).toMatch(/próxima semana/);
    expect(lost.detail).toContain(`${flowWeeklyGraceMinutes} minutos`);
    expect(flowOccurrenceResult("aguardando", "piloto_indisponivel", null).detail).toMatch(/Evolution não está liberado/);
    expect(flowOccurrenceResult("preparada", null, 3).detail).toMatch(/3 mensagem/);
    expect(flowOccurrenceResult("preparada", null, 3).detail).toMatch(/só "Enviada" ou "Entregue" confirmam/);
    expect(flowOccurrenceResult("sem_elegiveis", null, 0).detail).toMatch(/Nada foi preparado/);
    expect(flowOccurrenceResult("cancelada", "rotina_alterada", null).title).toBe("Cancelada");
  });

  it("explains a prepared message that expired in the queue", () => {
    expect(flowIsExpired("weekly_occurrence_expired")).toBe(true);
    expect(flowIsExpired("pilot_unavailable")).toBe(false);
    expect(flowExpiredMessageNote).toMatch(/não será enviada/);
    expect(flowOccurrenceResult("perdida", "nao_processada", 0).detail).toMatch(/worker parado/);
  });
});
