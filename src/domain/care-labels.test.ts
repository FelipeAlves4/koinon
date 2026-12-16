import { describe, expect, it } from "vitest";
import { priorityLabel, stageLabel, taskStatusLabel } from "./care-labels";

describe("rótulos de cuidado", () => {
  it("mostra prioridade e situação com acento e maiúscula", () => {
    expect(priorityLabel("media")).toBe("Média");
    expect(priorityLabel("alta")).toBe("Alta");
    expect(taskStatusLabel("concluida")).toBe("Concluída");
    expect(taskStatusLabel("pendente")).toBe("Pendente");
  });
  it("traduz a etapa gravada com hífen ou com espaço", () => {
    expect(stageLabel("contato-pendente")).toBe("Contato pendente");
    expect(stageLabel("contato pendente")).toBe("Contato pendente");
    expect(stageLabel("integracao")).toBe("Integração");
  });
  it("não inventa rótulo para valor desconhecido", () => {
    expect(stageLabel("outra-etapa")).toBe("Outra etapa");
    expect(priorityLabel("urgente")).toBe("Urgente");
  });
});
