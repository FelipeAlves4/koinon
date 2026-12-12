import { describe, expect, it } from "vitest";
import { isAuthRateLimit } from "./rate-limit";

describe("isAuthRateLimit", () => {
  it("recognizes the Auth rate-limit shapes", () => {
    expect(isAuthRateLimit({ status: 429 })).toBe(true);
    expect(isAuthRateLimit({ code: "over_email_send_rate_limit" })).toBe(true);
    expect(isAuthRateLimit({ code: "over_request_rate_limit" })).toBe(true);
    expect(isAuthRateLimit({ message: "email rate limit exceeded" })).toBe(true);
  });
  it("does not swallow other errors", () => {
    expect(isAuthRateLimit(null)).toBe(false);
    expect(isAuthRateLimit({ status: 500, message: "boom" })).toBe(false);
    expect(isAuthRateLimit({ status: 400, code: "weak_password", message: "Password is too short" })).toBe(false);
  });
});
