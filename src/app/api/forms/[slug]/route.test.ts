import { beforeEach, describe, expect, it, vi } from "vitest";

const submitSignup = vi.fn(async () => 200);
vi.mock("server-only", () => ({}));
vi.mock("@/lib/signup-gateway", () => ({ submitSignup }));

const { POST } = await import("./route");
const origin = "http://localhost:3000";
const body = (extra: object = {}) => JSON.stringify({ version: 1, mode: "quick", idempotencyKey: "10000000-0000-4000-8000-000000000001", data: { name: "Pessoa Sintética", whatsapp: "(11) 90000-0001" }, ...extra });
const send = (payload: string, headers: Record<string, string> = {}) => POST(
  new Request(`${origin}/api/forms/x`, { method: "POST", body: payload, headers: { origin, host: "localhost:3000", "content-type": "application/json", ...headers } }),
  { params: Promise.resolve({ slug: "A".repeat(22) }) });

describe("public signup route", () => {
  beforeEach(() => submitSignup.mockClear());
  it("normalizes the phone and answers neutrally", async () => {
    const response = await send(body());
    expect(await response.json()).toEqual({ ok: true });
    expect(submitSignup).toHaveBeenCalledWith("A".repeat(22), null, expect.objectContaining({ data: { name: "Pessoa Sintética", whatsapp: "+5511900000001" } }));
  });
  it("swallows honeypot submissions without reaching the database", async () => {
    expect((await send(body({ website: "http://spam.invalid" }))).status).toBe(200);
    expect(submitSignup).not.toHaveBeenCalled();
  });
  it("rejects other origins, large, malformed and tampered requests", async () => {
    expect((await send(body(), { origin: "https://evil.invalid" })).status).toBe(403);
    expect((await send("x".repeat(5000))).status).toBe(413);
    expect((await send("{")).status).toBe(400);
    expect((await send(body({ organization_id: "x" }))).status).toBe(400);
    expect(submitSignup).not.toHaveBeenCalled();
  });
  it("maps rate limiting and outages to safe messages", async () => {
    for (const status of [404, 409, 429, 503]) {
      submitSignup.mockResolvedValueOnce(status);
      expect((await send(body())).status).toBe(status);
    }
  });
});
