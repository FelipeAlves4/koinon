import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), user: vi.fn(), from: vi.fn(), administrator: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/pilot-auth", () => ({ requirePilotSession: mocks.session }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: mocks.user }));
vi.mock("@/lib/legal/acceptance", () => ({ requireLegalAcceptance: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: mocks.from }) }));

import { getShellContext } from "@/lib/area-data";

const memberships = [{ organization_id: "org-1", role: "gestor", active: true }];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ state: "active", memberships });
  mocks.user.mockResolvedValue({ id: "user-1", email: "pessoa@exemplo.invalid", provider: "supabase" });
  mocks.from.mockImplementation((table: string) => table === "organizations"
    ? { select: () => ({ in: async () => ({ data: [{ id: "org-1", name: "Exemplo" }] }) }) }
    : { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.administrator }) }) }) });
  mocks.administrator.mockResolvedValue({ data: null });
});

describe("contexto da moldura persistente", () => {
  it("leva ao cliente só os vínculos do usuário e os nomes dessas igrejas", async () => {
    await expect(getShellContext()).resolves.toMatchObject({ userEmail: "pessoa@exemplo.invalid", memberships, organizations: [{ id: "org-1", name: "Exemplo" }], canAdminister: false });
    expect(mocks.from.mock.calls.map(call => call[0]).sort()).toEqual(["organizations", "platform_administrators"]);
  });
  it("mostra a administração apenas quando o servidor confirma um administrador ativo", async () => {
    mocks.administrator.mockResolvedValue({ data: { user_id: "user-1" } });
    expect((await getShellContext())?.canAdminister).toBe(true);
  });
  it("não monta moldura nem consulta nada sem vínculo ativo", async () => {
    mocks.session.mockResolvedValue({ state: "pending", memberships: [] });
    await expect(getShellContext()).resolves.toBeNull();
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
