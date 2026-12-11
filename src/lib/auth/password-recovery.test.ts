import { describe, expect, it } from "vitest";
import { parseAuthCode, parseTokenHash, recoveryRedirectUrl, validateNewPassword, validRecoveryEmail } from "./password-recovery";

describe("recoveryRedirectUrl", () => {
  it("uses only the configured origin with a fixed path", () => {
    expect(recoveryRedirectUrl("https://salmo23.tech")).toBe("https://salmo23.tech/redefinir-senha");
    expect(recoveryRedirectUrl("https://salmo23.tech/")).toBe("https://salmo23.tech/redefinir-senha");
    expect(recoveryRedirectUrl("https://salmo23.tech/x?next=//evil")).toBe("https://salmo23.tech/redefinir-senha");
    expect(recoveryRedirectUrl("http://localhost:3000")).toBe("http://localhost:3000/redefinir-senha");
  });
  it("refuses missing, insecure or malformed origins", () => {
    for (const origin of [undefined, "", "not a url", "http://salmo23.tech", "javascript:alert(1)", "ftp://salmo23.tech"]) expect(recoveryRedirectUrl(origin)).toBeUndefined();
  });
});

describe("validRecoveryEmail", () => {
  it("accepts plain addresses and rejects junk without leaking why", () => {
    expect(validRecoveryEmail(" pessoa@igreja.org ")).toBe(true);
    for (const v of ["", "sem-arroba", "a@b", "a b@c.d", "<x>@c.d", 42, null, `${"a".repeat(250)}@c.dd`]) expect(validRecoveryEmail(v)).toBe(false);
  });
});

describe("validateNewPassword", () => {
  it("enforces length, bcrypt byte limit and confirmation", () => {
    expect(validateNewPassword("123456789", "123456789")).toBe("password_short");
    expect(validateNewPassword("a".repeat(73), "a".repeat(73))).toBe("password_long");
    expect(validateNewPassword("é".repeat(37), "é".repeat(37))).toBe("password_long");
    expect(validateNewPassword("senha-longa-1", "senha-longa-2")).toBe("mismatch");
    expect(validateNewPassword("senha-longa-1", "senha-longa-1")).toBe("ok");
    expect(validateNewPassword(undefined, undefined)).toBe("password_short");
  });
});

describe("token parsing", () => {
  it("accepts opaque tokens and rejects anything that could carry markup or a path", () => {
    expect(parseTokenHash("abcdEFGH1234_-xy")).toBe("abcdEFGH1234_-xy");
    for (const v of ["", "short", "a b c d e f g h", "../../etc", "x\"><script>", "&next=//evil", "a".repeat(129), null, 7]) expect(parseTokenHash(v)).toBeNull();
    expect(parseAuthCode("12345678-aaaa-bbbb")).toBe("12345678-aaaa-bbbb");
    for (const v of ["", "x", "a&b=c12345678", "<x>12345678", null]) expect(parseAuthCode(v)).toBeNull();
  });
});
