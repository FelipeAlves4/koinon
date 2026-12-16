import { describe, expect, it } from "vitest";
import { campaignDraftBlockers, campaignFormSignature, campaignStepBlockers, type CampaignFormValues } from "./campaign-form";

const saved: CampaignFormValues = {
  name: "Retiro", provider: "evolution", channelId: "", message: { kind: "livre", purpose: "comunicados", body: "Olá" },
  audience: { personIds: ["a", "b"] }, scheduleMode: "immediate", scheduleLocal: "",
};
const signature = (change: Partial<CampaignFormValues> = {}) => campaignFormSignature({ ...saved, ...change });

describe("campaignFormSignature", () => {
  it("is equal for the same content", () => {
    expect(signature({ audience: { personIds: ["a", "b"] } })).toBe(signature());
  });

  it.each<[string, Partial<CampaignFormValues>]>([
    ["name", { name: "Outro" }],
    ["message", { message: { kind: "livre", purpose: "comunicados", body: "Texto novo" } }],
    ["audience", { audience: { personIds: ["a"] } }],
    ["schedule", { scheduleMode: "scheduled", scheduleLocal: "2027-01-10T10:00" }],
    ["channel", { channelId: "c1" }],
  ])("changes when the %s changes", (_, change) => {
    expect(signature(change)).not.toBe(signature());
  });
});

describe("campaignDraftBlockers", () => {
  const ready = { name: "Culto", message: { kind: "livre", purpose: "comunicados", body: "Olá" } as const, audience: { personIds: ["a"] } };
  it("não aponta nada quando o rascunho pode ser salvo", () => {
    expect(campaignDraftBlockers(ready)).toEqual([]);
  });
  it("diz o que falta, na ordem do formulário", () => {
    expect(campaignDraftBlockers({ name: " a ", message: { kind: "livre", purpose: "comunicados", body: "  " }, audience: { personIds: [] } }))
      .toEqual(["um nome com pelo menos 3 letras", "a mensagem", "pelo menos um destinatário"]);
  });
  it("aceita modelo aprovado e público por filtro", () => {
    expect(campaignDraftBlockers({ name: "Culto", message: { kind: "template", templateId: "t", texts: {} }, audience: { status: "todos", congregationIds: [] } })).toEqual([]);
  });
});

describe("campaignStepBlockers", () => {
  const values: CampaignFormValues = { name: "Culto", provider: "evolution", channelId: "", message: { kind: "livre", purpose: "comunicados", body: "Olá" }, audience: { personIds: ["a"] }, scheduleMode: "immediate", scheduleLocal: "" };
  it("libera cada etapa quando ela está completa", () => {
    expect([1, 2, 3].flatMap(step => campaignStepBlockers(step, values))).toEqual([]);
  });
  it("cobra em cada etapa apenas o que é dela", () => {
    const empty: CampaignFormValues = { ...values, name: "", message: { kind: "livre", purpose: "comunicados", body: "" }, audience: { personIds: [] }, scheduleMode: "scheduled" };
    expect(campaignStepBlockers(1, empty)).toEqual(["um nome com pelo menos 3 letras", "a mensagem"]);
    expect(campaignStepBlockers(2, empty)).toEqual(["pelo menos um destinatário"]);
    expect(campaignStepBlockers(3, empty)).toEqual(["a data e o horário"]);
  });
});
