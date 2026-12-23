import { beforeEach, describe, expect, it, vi } from "vitest";

const org = "11111111-1111-4111-8111-111111111111", sede = "31111111-1111-4111-8111-111111111111", id = "91111111-1111-4111-8111-111111111111";
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("./assert-manager", () => ({ assertManager: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }));

import { savePerson } from "./actions";

function form(extra: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ organizationId: org, name: "Pessoa Sintética", status: "membro", congregationId: sede, ...extra })) data.set(key, value);
  return data;
}
const birthCalls = () => mocks.rpc.mock.calls.filter(([name]) => name === "set_person_birth_date");

beforeEach(() => mocks.rpc.mockReset().mockResolvedValue({ data: { kind: "saved", id }, error: null }));

describe("birth date on the person form", () => {
  it("refuses a date in the future or a broken one before saving anything", async () => {
    for (const birthDate of ["2999-01-01", "1990-02-31", "05/03/1990"]) {
      expect(await savePerson(form({ birthDate }))).toEqual({ kind: "invalid", message: "Data de nascimento inválida" });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("saves the date after the registration", async () => {
    await expect(savePerson(form({ birthDate: "1990-03-05" }))).resolves.toEqual({ kind: "saved", id });
    expect(birthCalls()[0][1]).toEqual({ p_person_id: id, p_organization_id: org, p_birth_date: "1990-03-05" });
  });
  it("clears the date when an edit leaves it empty, and leaves it alone otherwise", async () => {
    await savePerson(form({ id, birthDate: "" }));
    expect(birthCalls()[0][1]).toMatchObject({ p_birth_date: null });
    mocks.rpc.mockClear();
    await savePerson(form({ id }));
    await savePerson(form({ birthDate: "" }));
    expect(birthCalls()).toEqual([]);
  });
  it("keeps the registration and warns when only the date fails", async () => {
    mocks.rpc.mockImplementation(async name => name === "set_person_birth_date" ? { data: null, error: { message: "secret" } } : { data: { kind: "saved", id }, error: null });
    await expect(savePerson(form({ birthDate: "1990-03-05" }))).resolves.toEqual({ kind: "saved", id, warning: "birthDate" });
  });
});
