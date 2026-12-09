import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compactStep, differsFromPublished, draftFromTemplate, journeyDraftSchema, journeyTemplates, moveStep } from "./care-journey";

let counter = 0;
const newId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

describe("rascunho de jornada", () => {
  it("oferece quatro modelos válidos para revisão", () => {
    expect(journeyTemplates.map(item => item.key)).toEqual(["novos-visitantes", "novos-membros", "discipulado", "batismo"]);
    for (const template of journeyTemplates) expect(journeyDraftSchema.safeParse(draftFromTemplate(template, newId)).success).toBe(true);
  });

  it("recusa campos desconhecidos, prazo fora do limite e etapa sem título", () => {
    const step = { id: newId(), title: "Contato", instructions: "", dueDays: 3, createTask: false };
    const draft = (extra: object) => journeyDraftSchema.safeParse({ name: "J", description: "", steps: [{ ...step, ...extra }] }).success;
    expect(draft({})).toBe(true);
    expect(draft({ webhook: "https://example.invalid" })).toBe(false);
    expect(draft({ dueDays: 366 })).toBe(false);
    expect(draft({ title: "  " })).toBe(false);
  });

  it("reordena sem perder etapas e ignora movimentos fora da lista", () => {
    expect(moveStep(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveStep(["a", "b"], 0, -1)).toEqual(["a", "b"]);
  });

  it("grava responsável e permissão de mensagens só quando definidos", () => {
    const step = { id: newId(), title: "Contato", instructions: "", dueDays: 3, createTask: false };
    expect(compactStep({ ...step, assigneeId: null, allowMessages: false })).toEqual(step);
    const configured = { ...step, assigneeId: newId(), allowMessages: true };
    expect(compactStep(configured)).toEqual(configured);
    expect(journeyDraftSchema.safeParse({ name: "J", description: "", steps: [configured] }).success).toBe(true);
    const draft = { name: "J", description: "", steps: [step] };
    expect(differsFromPublished({ ...draft, steps: [{ ...step, allowMessages: false }] }, draft)).toBe(false);
    expect(differsFromPublished({ ...draft, steps: [configured] }, draft)).toBe(true);
  });

  it("identifica alterações ainda não publicadas", () => {
    const draft = draftFromTemplate(journeyTemplates[0], newId);
    expect(differsFromPublished(draft, structuredClone(draft))).toBe(false);
    expect(differsFromPublished({ ...draft, steps: moveStep(draft.steps, 0, 1) }, draft)).toBe(true);
    expect(differsFromPublished(draft, null)).toBe(true);
  });
});

describe("migration do construtor de jornadas", () => {
  const sql = readFileSync("supabase/migrations/20261209150000_care_journey_builder.sql", "utf8");

  it("mantém versões imutáveis, leitura só de gestor e identidade canônica", () => {
    expect(sql).toContain("published journey versions are immutable");
    expect(sql).toContain("revoke all on public.care_journey_definitions, public.care_journey_versions");
    expect(sql).toContain("has_active_membership(organization_id, 'gestor')");
    expect(sql).toContain("koinon_private.current_identity_id()");
    expect(sql).not.toContain("auth.uid()");
  });
});

describe("migration de opções por etapa", () => {
  const sql = readFileSync("supabase/migrations/20261213120000_care_journey_step_options.sql", "utf8");

  it("valida o responsável na organização e não cria envio", () => {
    expect(sql).toContain("active organization assignee required");
    expect(sql).not.toMatch(/outbox|whatsapp|auth\.uid\(\)/i);
  });
});
