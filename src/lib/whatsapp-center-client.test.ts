import { describe, expect, it } from "vitest";
import { createCenterApi, isTransportFailure, messageFor } from "./whatsapp-center-client";

const ORG = "11111111-1111-4111-8111-111111111111";
const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

describe("center client", () => {
  it("targets the BFF with no-store and sends the idempotency key as a header", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const api = createCenterApi(ORG, (async (url: string, init: RequestInit) => { seen.push({ url, init }); return new Response("{}", { status: 202 }); }) as unknown as typeof fetch);
    await api.send("c1", "key-0001-abcd", { personId: "p", text: "oi", purpose: "comunicados" });
    expect(seen[0].url).toBe(`/api/v1/communication/organizations/${ORG}/channels/c1/messages`);
    expect((seen[0].init.headers as Record<string, string>)["Idempotency-Key"]).toBe("key-0001-abcd");
    expect(seen[0].init.cache).toBe("no-store");
  });
  it("keeps the server error code and never leaks other fields", async () => {
    const api = createCenterApi(ORG, reply(409, { error: "idempotency_conflict", detail: "secret" }) as unknown as typeof fetch);
    const result = await api.create("evolution");
    expect(result).toEqual({ ok: false, status: 409, error: "idempotency_conflict" });
  });
  it("sends only the selected provider when creating a channel", async () => {
    const seen: { url: string; init: RequestInit }[] = [];
    const api = createCenterApi(ORG, (async (url: string, init: RequestInit) => {
      seen.push({ url, init }); return new Response("{}", { status: 201 });
    }) as unknown as typeof fetch);
    await api.create("evolution");
    expect(seen[0].url).toBe(`/api/v1/communication/organizations/${ORG}/channels`);
    expect(seen[0].init.body).toBe(JSON.stringify({ provider: "evolution" }));
  });
  it("reports network failures and aborts distinctly", async () => {
    const down = createCenterApi(ORG, (async () => { throw new TypeError("offline"); }) as unknown as typeof fetch);
    expect(await down.list()).toEqual({ ok: false, status: 0, error: "network" });
    const aborted = createCenterApi(ORG, (async () => { throw new DOMException("x", "AbortError"); }) as unknown as typeof fetch);
    expect(await aborted.list()).toEqual({ ok: false, status: 0, error: "aborted" });
  });
  it("builds paginated queries without empty values", async () => {
    const urls: string[] = [];
    const api = createCenterApi(ORG, (async (url: string) => { urls.push(url); return new Response("{}"); }) as unknown as typeof fetch);
    await api.events("c1", "2026-12-09T12:00:00+00:00|abc", null, 5);
    expect(urls[0]).toContain("limit=5");
    expect(urls[0]).toContain("cursor=");
    expect(urls[0]).not.toContain("type=");
  });
  it("only treats uncertain transport outcomes as retry-with-same-key", () => {
    expect(isTransportFailure(0, "network")).toBe(true);
    expect(isTransportFailure(504, "timeout")).toBe(true);
    expect(isTransportFailure(503, "dependency_unavailable")).toBe(true);
    expect(isTransportFailure(422, "recipient_not_authorized")).toBe(false);
    expect(isTransportFailure(409, "idempotency_conflict")).toBe(false);
  });
  it("has a plain-language message for every documented error and a safe fallback", () => {
    expect(messageFor("recipient_not_authorized")).toMatch(/consentimento/);
    expect(messageFor("something_new")).toMatch(/Tente novamente/);
  });
});
