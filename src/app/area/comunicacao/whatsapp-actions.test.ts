import { afterEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

import { authorizeCampaignDraft, createCampaign, createEvolutionCampaign, saveCampaignDraft } from "./whatsapp-actions";

describe("campaign feature gates", () => {
  afterEach(() => { vi.unstubAllEnvs(); createClient.mockReset(); });

  it("lets UI visibility and draft preparation stay separate from send authorization", async () => {
    vi.stubEnv("KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED", "true");
    vi.stubEnv("KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED", "false");
    const result = await authorizeCampaignDraft("11111111-1111-4111-8111-111111111111",
      "e1000000-0000-4000-8000-000000000001", 2);
    expect(result).toEqual({ ok: false, message: "A autorização de disparos está desativada neste ambiente." });
    expect(createClient).not.toHaveBeenCalled();
  });

  it("blocks the legacy immediate campaign actions while authorization is off", async () => {
    vi.stubEnv("KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED", "false");
    const org = "11111111-1111-4111-8111-111111111111";
    const audience = { personIds: ["e3000000-0000-4000-8000-000000000001"] };
    const message = { kind: "livre", purpose: "comunicados", body: "Texto sintético" };
    const cloud = await createCampaign(org, "e1000000-0000-4000-8000-000000000002", "Campanha sintética", message, audience, 1);
    const evolution = await createEvolutionCampaign(org, "e2000000-0000-4000-8000-000000000001",
      "e1000000-0000-4000-8000-000000000003", "Campanha sintética", message, audience, 1);
    expect(cloud.ok).toBe(false);
    expect(evolution.ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("refuses drafts when their separate creation flag is off", async () => {
    vi.stubEnv("KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED", "false");
    const result = await saveCampaignDraft("11111111-1111-4111-8111-111111111111", {
      id: null, name: "Rascunho sintético", provider: "evolution", channelId: null,
      message: { kind: "livre", purpose: "comunicados", body: "Texto sintético" },
      audience: { personIds: ["e3000000-0000-4000-8000-000000000001"] },
      scheduledAt: null, scheduleTimezone: null,
    });
    expect(result.ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });
});
