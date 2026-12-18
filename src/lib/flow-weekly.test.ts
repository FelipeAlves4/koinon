import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { nextWeeklyRun } from "./flow";

const weeklyMigration = readFileSync("supabase/migrations/20261229130000_flow_weekly_verse_routines.sql", "utf8");
const bridgeMigration = readFileSync("supabase/migrations/20261229140000_flow_weekly_evolution_bridge.sql", "utf8");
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
});
