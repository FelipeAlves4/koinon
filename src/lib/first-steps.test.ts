import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/whatsapp-center-bff", () => ({ centerEnabled: () => false }));

import { buildFirstSteps, getFirstSteps } from "./first-steps";
import type { AreaContext } from "./area-data";

const done = (counts: Parameters<typeof buildFirstSteps>[0]) => buildFirstSteps(counts, "org-a")?.filter(step => step.done).map(step => step.id);

describe("primeiros passos", () => {
  it("marks only what the real counts prove", () => {
    expect(done({ memberInvites: 0, people: 3, journeys: 0 })).toEqual(["visitante"]);
  });

  it("offers the WhatsApp step only when the environment has it", () => {
    expect(buildFirstSteps({ memberInvites: 0, people: 0, journeys: 0 }, "org-a")?.map(step => step.id)).toEqual(["visitante", "jornada", "membros"]);
    expect(buildFirstSteps({ memberInvites: 0, people: 0, journeys: 0, whatsapp: 0 }, "org-a")?.map(step => step.id)).toContain("whatsapp");
  });

  it("disappears when everything is done or something is unknown", () => {
    expect(buildFirstSteps({ memberInvites: 1, people: 1, journeys: 1 }, "org-a")).toBeNull();
    expect(buildFirstSteps({ memberInvites: null, people: 0, journeys: 0 }, "org-a")).toBeNull();
    expect(buildFirstSteps({ memberInvites: 0, people: 0, journeys: 0, whatsapp: null }, "org-a")).toBeNull();
  });

  it("does not query for a role without manager access", async () => {
    const context = { organization: { id: "org-a" }, unavailable: false, memberships: [{ organization_id: "org-a", role: "colaborador", active: true }] } as AreaContext;
    expect(await getFirstSteps(context)).toBeNull();
    expect(mocks.createClient).not.toHaveBeenCalled();
  });
});
