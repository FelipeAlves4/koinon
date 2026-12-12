import { describe, expect, it } from "vitest";
import { resolvePostLoginPath } from "./post-login";

describe("resolvePostLoginPath", () => {
  it("sends a global administrator to /platform by default", () => {
    expect(resolvePostLoginPath({ isPlatformAdministrator: true })).toBe("/platform");
    expect(resolvePostLoginPath({ isPlatformAdministrator: true, next: "/area" })).toBe("/area");
    expect(resolvePostLoginPath({ isPlatformAdministrator: true, next: "/platform/acessos" })).toBe("/platform/acessos");
  });
  it("sends managers and collaborators to /area and never to /platform", () => {
    expect(resolvePostLoginPath({ isPlatformAdministrator: false })).toBe("/area");
    expect(resolvePostLoginPath({ isPlatformAdministrator: false, next: "/platform" })).toBe("/area");
    expect(resolvePostLoginPath({ isPlatformAdministrator: false, next: "/area/pessoas" })).toBe("/area/pessoas");
  });
  it("ignores unsafe or foreign destinations", () => {
    for (const next of ["https://evil.example", "//evil.example", "/login", "/area/../x", "javascript:alert(1)", "/area?x=1", 42, null, undefined]) {
      expect(resolvePostLoginPath({ isPlatformAdministrator: false, next })).toBe("/area");
      expect(resolvePostLoginPath({ isPlatformAdministrator: true, next })).toBe("/platform");
    }
  });
});
