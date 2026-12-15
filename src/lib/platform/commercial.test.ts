import { describe, expect, it } from "vitest";
import { INVITE_TOKEN_PATTERN, acceptMessage, complimentaryMessage, hashInviteToken, invitePath, newInviteToken, paymentMessage, validateSignup } from "./commercial";

describe("commercial launch", () => {
  it("gera tokens de 256 bits, únicos, e só o hash SHA-256 sai para o banco", () => {
    const a = newInviteToken(), b = newInviteToken();
    expect(a.token).toMatch(INVITE_TOKEN_PATTERN);
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hash).toBe(hashInviteToken(a.token));
    expect(a.hash).not.toContain(a.token);
    expect(invitePath(a.token)).toBe(`/convite/${a.token}`);
  });
  it("o hash de um token conhecido é estável (mesmo SHA-256 do banco)", () => {
    expect(hashInviteToken("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
  it("recusa do convite é genérica e não revela o motivo", () => {
    expect(acceptMessage("invalid")).toBe(acceptMessage("qualquer"));
    expect(acceptMessage("invalid")).not.toMatch(/expirou\.$|revogad/);
    expect(acceptMessage("ok")).toBe("Convite aceito.");
  });
  it("mensagens do Pix são claras e conhecidas", () => {
    expect(paymentMessage("invalid_reference")).toMatch(/referência/);
    expect(paymentMessage("desconhecido")).toMatch(/Não foi possível/);
  });
  it("mensagens da cortesia distinguem concessão de pagamento e recusas", () => {
    expect(complimentaryMessage("ok")).toMatch(/sem cobrança/);
    expect(complimentaryMessage("zero_value_contract_required")).toMatch(/R\$ 0,00/);
    expect(complimentaryMessage("complimentary_access_not_active")).toMatch(/não há cortesia ativa/i);
    expect(complimentaryMessage("unknown")).toMatch(/Não foi possível/);
  });
  it("cadastro por e-mail: senha longa, confirmada, dentro do limite", () => {
    expect(validateSignup("a@b.co", "senha-bem-longa", "senha-bem-longa")).toBe("ok");
    expect(validateSignup("sem-arroba", "senha-bem-longa", "senha-bem-longa")).toBe("email");
    expect(validateSignup("a@b.co", "curta", "curta")).toBe("password_short");
    expect(validateSignup("a@b.co", "x".repeat(73), "x".repeat(73))).toBe("password_long");
    expect(validateSignup("a@b.co", "senha-bem-longa", "outra-senha-longa")).toBe("mismatch");
    expect(validateSignup(undefined, "senha-bem-longa", "senha-bem-longa")).toBe("email");
  });
});
