import { describe, expect, it } from "vitest";
import { isFirebaseWebConfigured } from "./client";

describe("Firebase client configuration", () => {
  it("requires a complete public web configuration before it can initialize", () => {
    expect(isFirebaseWebConfigured({ apiKey: "", authDomain: "domain", projectId: "id", appId: "app" })).toBe(false);
    expect(isFirebaseWebConfigured({ apiKey: "key", authDomain: "domain", projectId: "id", appId: "app" })).toBe(true);
  });
});
