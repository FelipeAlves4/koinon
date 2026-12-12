import { describe, expect, it } from "vitest";
import { contentHash } from "@/legal/hash";
import { currentVersion } from "@/legal/registry";
import { CHECKBOX_FIELD, missingConfirmations, resolvePending } from "./pending";

const terms = currentVersion("terms"), privacy = currentVersion("privacy");
const rows = [
  { document: "terms", version: terms.version, content_hash: contentHash(terms), acceptance_kind: "terms_acceptance" },
  { document: "privacy", version: privacy.version, content_hash: contentHash(privacy), acceptance_kind: "privacy_acknowledgement" },
];
const form = (entries: Record<string, string>) => ({ get: (name: string) => entries[name] ?? null });

describe("documentos pendentes", () => {
  it("resolve a exigência do banco para o texto publicado", () => {
    const { documents, unavailable } = resolvePending(rows);
    expect(unavailable).toBe(false);
    expect(documents.map(item => item.route)).toEqual(["/termos-de-uso", "/privacidade"]);
  });

  it("recusa um hash diferente: ninguém aceita um texto que não viu", () => {
    expect(resolvePending([{ ...rows[0], content_hash: "0".repeat(64) }])).toEqual({ documents: [], unavailable: true });
  });

  it("recusa documento, versão ou tipo desconhecidos", () => {
    expect(resolvePending([{ ...rows[0], document: "outro" }]).unavailable).toBe(true);
    expect(resolvePending([{ ...rows[0], version: "9.9.9" }]).unavailable).toBe(true);
    expect(resolvePending([{ ...rows[0], acceptance_kind: "marketing" }]).unavailable).toBe(true);
  });

  it("exige as duas marcações separadas no servidor", () => {
    const { documents } = resolvePending(rows);
    expect(missingConfirmations(documents, form({})).length).toBe(2);
    expect(missingConfirmations(documents, form({ [CHECKBOX_FIELD.terms_acceptance]: "on" })).map(item => item.kind)).toEqual(["privacy_acknowledgement"]);
    expect(missingConfirmations(documents, form({ [CHECKBOX_FIELD.privacy_acknowledgement]: "on" })).map(item => item.kind)).toEqual(["terms_acceptance"]);
    expect(missingConfirmations(documents, form({ [CHECKBOX_FIELD.terms_acceptance]: "on", [CHECKBOX_FIELD.privacy_acknowledgement]: "on" }))).toEqual([]);
    expect(missingConfirmations(documents, form({ [CHECKBOX_FIELD.terms_acceptance]: "true", [CHECKBOX_FIELD.privacy_acknowledgement]: "1" })).length).toBe(2);
  });
});
