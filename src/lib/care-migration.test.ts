import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261203164903_koinon_care.sql", "utf8");

describe("Koinon Care migration", () => {
  it("protege tarefas e históricos com RLS e vínculo gestor ativo", () => {
    expect(sql).toContain("alter table public.care_tasks enable row level security");
    expect(sql).toContain("care_task_manager_read");
    expect(sql).toContain("koinon_private.has_active_membership(organization_id,'gestor')");
    expect(sql).toContain("revoke all on public.care_tasks");
  });

  it("impede jornadas duplicadas, pessoas arquivadas e responsáveis externos", () => {
    expect(sql).toContain("where organization_id=p_organization_id and person_id=p_person_id for update");
    expect(sql).toContain("active person required");
    expect(sql).toContain("active organization assignee required");
    expect(sql).toContain("select id into v_journey_id");
  });

  it("audita transições, tarefas e visitas sem habilitar mensagens", () => {
    expect(sql).toContain("care_journey_history");
    expect(sql).toContain("care_task_history");
    expect(sql).toContain("record_care_visit");
    expect(sql).not.toContain("whatsapp_send");
  });
});
