import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const cookieNames = vi.hoisted(() => ({ list: [] as string[] }));
const session = vi.hoisted(() => ({ user: null as null | { id: string } }));
const db = vi.hoisted(() => ({ admin: null as unknown, pastoral: [] as unknown[], churches: [] as unknown[], fail: false }));

vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => cookieNames.list.map(name => ({ name, value: "x" })) }) }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => {
    if (db.fail) throw new Error("down");
    return {
      from: (table: string) => {
        const chain: Record<string, unknown> = {};
        chain.select = () => chain; chain.eq = () => chain;
        chain.limit = async () => ({ data: table === "organization_memberships" ? db.pastoral : [] });
        chain.maybeSingle = async () => ({ data: table === "platform_administrators" ? db.admin : null });
        return chain;
      },
      rpc: async () => ({ data: db.churches }),
    };
  },
}));

import { signedInHome } from "./signed-in-home";

beforeEach(() => { cookieNames.list = ["sb-abc-auth-token"]; session.user = { id: "u1" }; db.admin = null; db.pastoral = []; db.churches = []; db.fail = false; });

describe("signedInHome", () => {
  it("anônimo sem cookie de sessão não consulta nada", async () => { cookieNames.list = ["theme"]; expect(await signedInHome()).toBeNull(); });
  it("cookie sem sessão válida volta para a central", async () => { session.user = null; expect(await signedInHome()).toBeNull(); });
  it("administrador da plataforma vai para /platform", async () => { db.admin = { user_id: "u1" }; expect(await signedInHome()).toBe("/platform"); });
  it("quem tem vínculo pastoral vai para /area, mesmo sendo também membro", async () => { db.pastoral = [{ organization_id: "o" }]; db.churches = [{}]; expect(await signedInHome()).toBe("/area"); });
  it("membro sem vínculo pastoral vai para /comunidade", async () => { db.churches = [{ organization_id: "o" }]; expect(await signedInHome()).toBe("/comunidade"); });
  it("sem nenhum vínculo cai no mesmo destino do login (/area)", async () => { expect(await signedInHome()).toBe("/area"); });
  it("falha de leitura mostra a central em vez de quebrar", async () => { db.fail = true; expect(await signedInHome()).toBeNull(); });
});
