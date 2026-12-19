import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { flowWeeklyGraceMinutes, nextWeeklyRun } from "./flow";

const weeklyMigration = readFileSync("supabase/migrations/20261229130000_flow_weekly_verse_routines.sql", "utf8");
const bridgeMigration = readFileSync("supabase/migrations/20261229140000_flow_weekly_evolution_bridge.sql", "utf8");
const resultsMigration = readFileSync("supabase/migrations/20261229150000_flow_weekly_occurrence_results.sql", "utf8");
const flowMigration = readFileSync("supabase/migrations/20261204184811_koinon_flow_commercial_automations.sql", "utf8");

describe("weekly Flow schedule", () => {
  it("uses the upcoming weekday in Brasília and advances a missed weekday to next week", () => {
    const beforeTarget = new Date("2026-12-16T14:00:00.000Z"); // Wed 11:00 BRT
    expect(nextWeeklyRun(beforeTarget, 3, "12:00").toISOString()).toBe("2026-12-16T15:00:00.000Z");
    expect(nextWeeklyRun(new Date("2026-12-16T15:30:00.000Z"), 3, "12:00").toISOString()).toBe("2026-12-23T15:00:00.000Z");
    expect(nextWeeklyRun(beforeTarget, 4, "09:30").toISOString()).toBe("2026-12-17T12:30:00.000Z");
  });

  it("uses the existing unique outbox key with a stable weekly occurrence and recipient", () => {
    expect(flowMigration).toContain("unique(organization_id,idempotency_key)");
    expect(bridgeMigration).toContain("a.id::text||':'||v_occurrence::text||':'||e.person_id::text");
    expect(bridgeMigration).toContain("on conflict (organization_id,idempotency_key) do nothing");
    expect(bridgeMigration).toContain("for update skip locked");
  });
  it("uses the existing Evolution campaign claim and pilot gate", () => {
    expect(weeklyMigration).toContain("weekly_channel_id");
    expect(bridgeMigration).toContain("koinon_private.evolution_campaign_pilot_enabled");
    expect(bridgeMigration).toContain("cron.schedule('koinon-flow-weekly-evolution'");
    expect(bridgeMigration).toContain("'evolution'");
  });
  it("limits lateness to the same window the screen explains, and never sends a late occurrence", () => {
    expect(flowWeeklyGraceMinutes).toBe(60);
    expect(resultsMigration).toContain("select interval '1 hour'");
    expect(resultsMigration).toContain("now()-v_occurrence > koinon_private.flow_weekly_late_after()");
    const late = resultsMigration.slice(resultsMigration.indexOf("if now()-v_occurrence"), resultsMigration.indexOf("Still inside the window"));
    expect(late).toContain("'perdida'");
    expect(late).toContain("continue;");
    expect(late).not.toContain("communication_outbox");
  });
  it("keeps idempotency, consent revalidation and the existing scheduler when recording results", () => {
    expect(resultsMigration).toContain("a.id::text||':'||v_occurrence::text||':'||e.person_id::text");
    expect(resultsMigration).toContain("on conflict (organization_id,idempotency_key) do nothing");
    expect(resultsMigration).toContain("for update skip locked");
    expect(resultsMigration).toContain("a.consent_purpose,'canal') audience where audience.reason is null");
    expect(resultsMigration).toContain("unique (automation_id, occurrence_at)");
    expect(resultsMigration).not.toContain("cron.schedule");
    expect(resultsMigration).not.toMatch(/communication_outbox\s+set\s+status\s*=\s*'(enviada|aceita)'/);
  });
  it("records a readable result when the channel, pilot, organization or template is unavailable", () => {
    for (const reason of ["canal_indisponivel", "piloto_indisponivel", "organizacao_inativa", "modelo_inativo"]) expect(resultsMigration).toContain(`'${reason}'`);
    expect(resultsMigration).toContain("'aguardando',v_reason");
    expect(resultsMigration).toContain("for select to authenticated using (koinon_private.has_active_membership(organization_id,'gestor'))");
  });
  it("also expires weekly messages already in the outbox, from the scheduler and from the worker claim", () => {
    const sweep = resultsMigration.slice(resultsMigration.indexOf("function koinon_private.flow_weekly_expire_stale"), resultsMigration.indexOf("function koinon_private.flow_prepare_weekly_due"));
    expect(sweep).toContain("x.scheduled_at < now()-koinon_private.flow_weekly_late_after()");
    expect(sweep).toContain("a.trigger_type='semanal'");
    expect(sweep).toContain("x.status in ('agendada','pendente')");
    expect(sweep).not.toMatch(/status='(enviada|aceita|processando)'/);
    const prepare = resultsMigration.slice(resultsMigration.indexOf("function koinon_private.flow_prepare_weekly_due"));
    expect(prepare).toContain("perform koinon_private.flow_weekly_expire_stale(p_organization_id);");
    const claim = resultsMigration.slice(resultsMigration.indexOf("function koinon_whatsapp.evolution_campaign_claim_serialized"));
    expect(claim).toContain("perform koinon_private.flow_weekly_expire_stale(null);");
    expect(claim).toContain("return koinon_whatsapp.evolution_campaign_claim();");
  });
});
