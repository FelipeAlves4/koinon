import { describe, expect, it } from "vitest";
import { firebaseAuthErrorMessage, isFirebaseWebConfigured } from "./client";

describe("Firebase client configuration", () => {
  it("requires a complete public web configuration before it can initialize", () => {
    expect(isFirebaseWebConfigured({ apiKey: "", authDomain: "domain", projectId: "id", appId: "app" })).toBe(false);
    expect(isFirebaseWebConfigured({ apiKey: "key", authDomain: "domain", projectId: "id", appId: "app" })).toBe(true);
  });

  it("does not offer automatic linking for an account already owned by another provider", () => {
    expect(firebaseAuthErrorMessage({ code: "auth/account-exists-with-different-credential" })).toContain("não vinculamos");
  });

  it("guides an existing Firebase password account to sign in or recover its password", () => {
    expect(firebaseAuthErrorMessage({ code: "auth/email-already-in-use" })).toContain("recupere a senha");
  });
});
