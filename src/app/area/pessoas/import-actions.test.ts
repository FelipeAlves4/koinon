import { beforeEach, describe, expect, it, vi } from "vitest";

const org = "11111111-1111-4111-8111-111111111111", sede = "31111111-1111-4111-8111-111111111111";
const mocks = vi.hoisted(() => ({ session: vi.fn(), rpc: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/pilot-auth", () => ({ getPilotSession: mocks.session }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));

import { findExistingContacts, importPeople } from "./import-actions";

const row = (extra = {}) => ({ line: 2, name: "Ana", status: "membro" as const, congregationId: sede, phone: "+5511999990001",
  email: null, birthDate: null, allowWhatsapp: true, confirmDuplicate: false, ...extra });
const input = (extra = {}) => ({ importId: "91111111-1111-4111-8111-111111111111", organizationId: org, fileName: "a.csv",
  consentDeclared: true, rows: [row()], ...extra });
const manager = { state: "active", memberships: [{ organization_id: org, role: "gestor", active: true }] };

beforeEach(() => {
  mocks.session.mockResolvedValue(manager);
  mocks.rpc.mockReset().mockResolvedValue({ data: { imported: 1, skipped: [] }, error: null });
});

describe("people import actions", () => {
  it("refuses anyone who is not the manager, before touching the database", async () => {
    mocks.session.mockResolvedValue({ state: "active", memberships: [{ organization_id: org, role: "lider", active: true }] });
    await expect(importPeople(input())).rejects.toThrow();
    await expect(findExistingContacts(org, ["+5511999990001"], [])).rejects.toThrow();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("refuses too many lines or a tampered line without calling the database", async () => {
    expect((await importPeople(input({ rows: Array.from({ length: 2001 }, () => row()) }))).ok).toBe(false);
    expect((await importPeople(input({ rows: [row({ congregationId: "x" })] }))).ok).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("sends the batch and never allows consent without the declaration", async () => {
    await expect(importPeople(input({ consentDeclared: false }))).resolves.toEqual({ ok: true, imported: 1, skipped: [] });
    expect(mocks.rpc).toHaveBeenCalledWith("import_people", expect.objectContaining({ p_consent_declared: false,
      p_rows: [expect.objectContaining({ congregation_id: sede, birth_date: null, allow_whatsapp: false, confirm_duplicate: false })] }));
  });
  it("hides the database message", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "relation secret" } });
    const result = await importPeople(input());
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("secret");
  });
  it("sends the contacts in the request body, never in the address", async () => {
    mocks.rpc.mockResolvedValue({ data: { phones: ["+5511999990001"], emails: [] }, error: null });
    await expect(findExistingContacts(org, ["+5511999990001"], ["a@exemplo.invalid"])).resolves.toEqual({ phones: ["+5511999990001"], emails: [] });
    expect(mocks.rpc).toHaveBeenCalledWith("find_existing_contacts", { p_organization_id: org, p_phones: ["+5511999990001"], p_emails: ["a@exemplo.invalid"] });
  });
});
