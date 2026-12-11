import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), maybeSingle: vi.fn(), from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({
  auth: { getUser: mocks.getUser },
  from: mocks.from,
}) }));
vi.mock("@/components/area-shell-client", () => ({ AreaShellClient: () => null }));

import { AreaShell } from "./area-shell";
import type { AreaContext } from "@/lib/area-data";

const context = { userEmail: "pessoa@exemplo.invalid", organization: { id: "org-1", name: "Exemplo" }, organizations: [{ id: "org-1", name: "Exemplo" }], memberships: [{ organization_id: "org-1", role: "gestor", active: true }] } as AreaContext;
const collaborator = { ...context, memberships: [{ organization_id: "org-1", role: "colaborador", active: true }] } as AreaContext;

describe("administration link presentation", () => {
  it("sends access to the client only when the server query confirms an active administrator", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1", is_anonymous: false } } });
    mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }) }) });
    mocks.maybeSingle.mockResolvedValueOnce({ data: { user_id: "user-1" } }).mockResolvedValueOnce({ data: null }).mockResolvedValueOnce({ data: null });
    const allowed = await AreaShell({ context, module: "visao-geral", children: null });
    const denied = await AreaShell({ context, module: "visao-geral", children: null });
    expect(allowed.props.canAdminister).toBe(true);
    expect(allowed.props.canManage).toBe(true);
    expect((await AreaShell({ context: collaborator, module: "visao-geral", children: null })).props.canManage).toBe(false);
    expect(denied.props.canAdminister).toBe(false);
    expect(mocks.from).toHaveBeenCalledWith("platform_administrators");
  });

  it("does not query administrator records for an anonymous user", async () => {
    mocks.from.mockClear();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "anon", is_anonymous: true } } });
    const result = await AreaShell({ context, module: "visao-geral", children: null });
    expect(result.props.canAdminister).toBe(false);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
