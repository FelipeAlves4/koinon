import { describe, expect, it } from "vitest";
import { audienceSchema, hasWork, messageSchema, statusLabels, type WhatsAppCampaign } from "./whatsapp";

const id = "00000000-0000-4000-8000-000000000001";

describe("contratos da central de WhatsApp", () => {
  it("não aceita organização nem número vindos do navegador", () => {
    expect(messageSchema.safeParse({ kind: "template", templateId: id, texts: {}, phone_number_id: "1" }).success).toBe(false);
    expect(audienceSchema.safeParse({ personIds: [id], organization_id: id }).success).toBe(false);
  });
  it("exige público e limita a mensagem livre", () => {
    expect(audienceSchema.safeParse({ personIds: [] }).success).toBe(false);
    expect(messageSchema.safeParse({ kind: "livre", purpose: "eventos", body: "x".repeat(801) }).success).toBe(false);
    expect(messageSchema.safeParse({ kind: "livre", purpose: "marketing", body: "Olá" }).success).toBe(false);
  });
  it("não apresenta aceite como entrega", () => {
    const labels = Object.fromEntries(statusLabels);
    expect(labels.aceita).not.toMatch(/entreg/i);
    expect(hasWork({ statuses: { aceita: 3 } } as unknown as WhatsAppCampaign)).toBe(false);
    expect(hasWork({ statuses: { pendente: 1 } } as unknown as WhatsAppCampaign)).toBe(true);
  });
});
