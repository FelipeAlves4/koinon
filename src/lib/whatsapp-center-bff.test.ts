// Controlled environment: the session and Flask are mocks; only synthetic ids are used.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ token: "t0k3n" as string | null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({
  getSessionUser: async () => session.token === null ? null : { accessToken: async () => session.token },
}));

import { allowed, handleCenter, simulationEnabled } from "./whatsapp-center-bff";

const ORG = "11111111-1111-4111-8111-111111111111";
const CH = "22222222-2222-4222-8222-222222222222";
let upstream: { status: number; body: unknown };
let fetched: { url: string; init: RequestInit }[];

function call(method: string, path: string[], init: { body?: unknown; headers?: Record<string, string> } = {}, query = "") {
  const request = new Request(`http://app.test/api/v1/communication/organizations/${ORG}/channels${path.length ? "/" + path.join("/") : ""}${query}`, {
    method, body: init.body === undefined ? undefined : JSON.stringify(init.body),
    headers: { origin: "http://app.test", host: "app.test", "content-type": "application/json", ...init.headers },
  });
  return handleCenter(request, { params: Promise.resolve({ organizationId: ORG, path }) });
}

beforeEach(() => {
  session.token = "t0k3n";
  upstream = { status: 200, body: { items: [] } };
  fetched = [];
  process.env.KOINON_WHATSAPP_CENTER_UI_ENABLED = "true";
  process.env.KOINON_WHATSAPP_SIMULATION_ENABLED = "true";
  process.env.KOINON_ENV = "test";
  process.env.KOINON_EVOLUTION_ENABLED = "false";
  process.env.KOINON_EVOLUTION_COMMERCIAL_ENABLED = "false";
  process.env.BACKEND_API_BASE_URL = "http://flask.test";
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    fetched.push({ url: url.toString(), init });
    return new Response(JSON.stringify(upstream.body), { status: upstream.status });
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("allowlist", () => {
  it("only exposes the documented routes", () => {
    expect(allowed("GET", [], true)).toBe(true);
    expect(allowed("GET", ["providers"], true)).toBe(true);
    expect(allowed("POST", ["providers"], true)).toBe(false);
    expect(allowed("POST", [CH, "pairing"], true)).toBe(true);
    expect(allowed("GET", [CH, "events"], true)).toBe(true);
    expect(allowed("DELETE", [CH], true)).toBe(false);
    expect(allowed("POST", [CH, "secrets"], true)).toBe(false);
    expect(allowed("GET", ["not-a-uuid"], true)).toBe(false);
    expect(allowed("GET", [CH, "events", "x"], true)).toBe(false);
  });
  it("validates the selected provider before forwarding channel creation", async () => {
    const invalid = await call("POST", [], { body: { provider: "unknown", externalInstanceId: "foreign" } });
    expect(invalid.status).toBe(400);
    expect(fetched).toHaveLength(0);
    const accepted = await call("POST", [], { body: { provider: "evolution" } });
    expect(accepted.status).toBe(200);
    expect(fetched[0].init.body).toBe(JSON.stringify({ provider: "evolution" }));
  });
  it("exposes the approved-template routes and nothing wider", () => {
    expect(allowed("GET", ["templates"], false)).toBe(true);
    expect(allowed("POST", ["templates"], false)).toBe(false);
    expect(allowed("POST", [CH, "template-messages"], false)).toBe(true);
    expect(allowed("GET", [CH, "template-messages"], false)).toBe(false);
    expect(allowed("POST", [CH, "template-messages", "x"], false)).toBe(false);
  });
  it("hides simulation unless its flag is on and a real Evolution provider is off", () => {
    expect(allowed("POST", [CH, "simulate"], false)).toBe(false);
    expect(allowed("POST", [CH, "simulate"], true)).toBe(true);
    process.env.KOINON_EVOLUTION_ENABLED = "true";
    expect(simulationEnabled()).toBe(false);
    expect(allowed("POST", [CH, "simulate"], simulationEnabled())).toBe(false);
    expect(allowed("POST", [CH, "pause"], false)).toBe(true);
  });
});

describe("handler", () => {
  it("is a plain 404 when the module is disabled", async () => {
    process.env.KOINON_WHATSAPP_CENTER_UI_ENABLED = "false";
    expect((await call("GET", [])).status).toBe(404);
    expect(fetched).toHaveLength(0);
  });
  it("requires a session", async () => {
    session.token = null;
    const response = await call("GET", []);
    expect(response.status).toBe(401);
    expect(fetched).toHaveLength(0);
  });
  it("forwards the token server-side and answers no-store", async () => {
    const response = await call("GET", [], {}, "?limit=5&evil=1");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fetched[0].url).toContain("limit=5");
    expect(fetched[0].url).not.toContain("evil");
    expect((fetched[0].init.headers as Record<string, string>).Authorization).toBe("Bearer t0k3n");
  });
  it("rejects cross-origin writes before any upstream call", async () => {
    const response = await call("POST", [], { headers: { origin: "https://evil.example" } });
    expect(response.status).toBe(403);
    expect(fetched).toHaveLength(0);
  });
  it("requires a well-formed idempotency key for sends and forwards it", async () => {
    const body = { personId: CH, text: "oi" };
    expect((await call("POST", [CH, "messages"], { body })).status).toBe(400);
    expect((await call("POST", [CH, "messages"], { body, headers: { "idempotency-key": "short" } })).status).toBe(400);
    upstream = { status: 202, body: { id: "m", state: "accepted", created: true } };
    const ok = await call("POST", [CH, "messages"], { body, headers: { "idempotency-key": "send-key-0001" } });
    expect(ok.status).toBe(202);
    expect((fetched[0].init.headers as Record<string, string>)["Idempotency-Key"]).toBe("send-key-0001");
  });
  it("template sends need the idempotency key, forward the body and never carry a token to the browser", async () => {
    const body = { personId: CH, templateId: CH, texts: { "1": "Culto" } };
    expect((await call("POST", [CH, "template-messages"], { body })).status).toBe(400);
    upstream = { status: 202, body: { id: "m", state: "accepted", created: true } };
    const ok = await call("POST", [CH, "template-messages"], { body, headers: { "idempotency-key": "tpl-key-0001" } });
    expect(ok.status).toBe(202);
    expect(fetched[0].url).toContain("/channels/" + CH + "/template-messages");
    expect(JSON.parse(String(fetched[0].init.body))).toEqual(body);
    expect(JSON.stringify(await ok.json())).not.toContain("t0k3n");
  });
  it("maps undocumented upstream statuses and non-JSON to a safe 503", async () => {
    upstream = { status: 500, body: { detail: "stack trace apikey=abc" } };
    const response = await call("GET", []);
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain("apikey");
  });
  it("keeps upstream conflicts so the UI can react", async () => {
    upstream = { status: 409, body: { error: "idempotency_conflict" } };
    const response = await call("POST", [CH, "messages"], { body: { personId: CH, text: "x" }, headers: { "idempotency-key": "send-key-0002" } });
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "idempotency_conflict" });
  });
});
