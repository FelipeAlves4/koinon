import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261204184811_koinon_flow_commercial_automations.sql", "utf8");

describe("Koinon Flow migration", () => {
  it("preserva finalidades de consentimento e valida variáveis estritas", () => {
    expect(sql).toContain("('acolhimento','eventos','comunicados')");
    expect(sql).toContain("'primeiro_nome','nome_completo','igreja','congregacao','data','hora','evento'");
    expect(sql).toContain("malformed template variable");
  });

  it("protege fila e automações por organização, RLS e chave idempotente", () => {
    expect(sql).toContain("alter table public.communication_outbox enable row level security");
    expect(sql).toContain("communication_outbox_manager_read");
    expect(sql).toContain("unique(organization_id,idempotency_key)");
    expect(sql).toContain("for update skip locked");
    expect(sql).toContain("consent_revalidated_before_processing");
  });

  it("mantém cron e provedores externos inativos", () => {
    expect(sql).toContain("Controlled activation only");
    expect(sql).toContain("pg_net is intentionally not invoked");
    expect(sql).toContain("-- select cron.schedule('koinon-flow-processor'");
  });
});
