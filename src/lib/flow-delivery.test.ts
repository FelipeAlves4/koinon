import { describe, expect, it } from "vitest";
import { flowMessageDeliveryNote, flowProviderLabel, flowStatuses, flowStatusLabel, summarizeFlowMessages } from "./flow";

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
    expect(counts).toEqual({ aguardando: 3, simulada: 1, aceitaOuEntregue: 4, falhou: 2 });
  });
});
