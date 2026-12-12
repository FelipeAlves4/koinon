// Controlled environment: Flask, Supabase and cookies are mocks; tokens are unsigned fixtures.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(), options: new Map<string, unknown>(),
  rpc: vi.fn(), accessToken: vi.fn(), getUser: vi.fn(), signOut: vi.fn(),
  request: {} as object, signInWithPassword: vi.fn(), administrator: false,
}));
vi.mock("server-only", () => ({}));
vi.mock("next/server", async original => ({ ...await original<object>(), connection: async () => undefined }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));
vi.mock("next/headers", () => ({ headers: async () => mocks.request, cookies: async () => ({
  get: (name: string) => mocks.jar.has(name) ? { name, value: mocks.jar.get(name) } : undefined,
  getAll: () => [...mocks.jar].map(([name, value]) => ({ name, value })),
  set: (name: string, value: string, options: { maxAge?: number }) => {
    if (options.maxAge === 0) mocks.jar.delete(name); else mocks.jar.set(name, value);
    mocks.options.set(name, options);
  },
}) }));
vi.mock("@supabase/supabase-js", () => ({ createClient: (_url: string, _key: string, options: { accessToken: () => Promise<string | null> }) => {
  mocks.accessToken.mockImplementation(options.accessToken);
  return { rpc: mocks.rpc };
} }));
vi.mock("@supabase/ssr", () => ({ createServerClient: () => ({
  auth: { getUser: mocks.getUser, signOut: mocks.signOut, getSession: vi.fn(), signInWithPassword: mocks.signInWithPassword },
  from: () => {
    const query = { eq: () => query, limit: async () => ({ data: [], error: null }), maybeSingle: async () => ({ data: mocks.administrator ? { user_id: "u" } : null }) };
    return { select: () => query };
  },
  rpc: async () => ({ data: [], error: null }),
}) }));

import { DELETE, POST } from "@/app/api/auth/firebase/session/route";
import { signIn, signOut, signOutEverywhere } from "@/app/login/actions";
import { exchangeSession, safeNextPath } from "@/lib/firebase/session-exchange";
import { createClient } from "@/lib/supabase/server";
import { updateSession } from "@/lib/supabase/proxy";
import { FIREBASE_COOKIE, SIGNED_OUT_COOKIE } from "./firebase-session";
import { clientAddress } from "./request-guard";
import { getSessionUser } from "./session";

const canonical = "b3000000-0000-4000-8000-000000000001";
const token = (seconds: number) => `x.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + seconds, email: "a@example.invalid" })).toString("base64url")}.y`;
let flask: Record<string, { status: number; body: object }>;
let calls: string[];

function request(body: unknown, headers: Record<string, string> = {}, method = "POST") {
  return new Request("http://app.test/api/auth/firebase/session", {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { origin: "http://app.test", host: "app.test", "content-type": "application/json", ...headers },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.jar.clear(); mocks.options.clear(); calls = []; mocks.request = {}; mocks.administrator = false;
  mocks.signOut.mockResolvedValue({ error: null });
  vi.stubEnv("FIREBASE_AUTH_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_FIREBASE_AUTH_ENABLED", "true");
  vi.stubEnv("BACKEND_API_BASE_URL", "http://flask.test");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "synthetic");
  flask = { "/api/v1/identity/firebase/session": { status: 200, body: { status: "active" } } };
  mocks.rpc.mockResolvedValue({ data: canonical, error: null });
  mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
  vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
    calls.push(url.pathname);
    const reply = flask[url.pathname] ?? { status: 503, body: {} };
    return Response.json(reply.body, { status: reply.status });
  }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("session route", () => {
  it("sets an HttpOnly cookie only after verification and drops the Supabase session", async () => {
    const response = await POST(request({ idToken: token(3600) }));
    expect(await response.json()).toEqual({ status: "active" });
    expect(mocks.jar.has(FIREBASE_COOKIE)).toBe(true);
    expect(mocks.options.get(FIREBASE_COOKIE)).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    await POST(request({ idToken: token(3500) }));
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
  });

  it.each<[string, Record<string, string>]>([
    ["foreign origin", { origin: "https://evil.example" }],
    ["missing origin", { origin: "" }],
    ["cross-site fetch", { "sec-fetch-site": "cross-site" }],
  ])("rejects CSRF: %s", async (_name, headers) => {
    const response = await POST(request({ idToken: token(3600) }, headers));
    expect(response.status).toBe(403);
    expect(calls).toEqual([]);
    expect(mocks.jar.size).toBe(0);
  });

  it("refuses expired, revoked, disabled and unresolved sessions without a cookie", async () => {
    expect((await POST(request({ idToken: token(-1) }))).status).toBe(400);
    for (const [status, error] of [[401, "session_revoked"], [403, "identity_inactive"]] as const) {
      flask["/api/v1/identity/firebase/session"] = { status, body: { error } };
      const response = await POST(request({ idToken: token(3600) }));
      expect([response.status, await response.json()]).toEqual([status, { error }]);
    }
    flask["/api/v1/identity/firebase/session"] = { status: 200, body: { status: "active" } };
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    expect((await POST(request({ idToken: token(3600) }))).status).toBe(403);
    expect(mocks.jar.size).toBe(0);
  });

  it("provisions on first access and asks for a refreshed token", async () => {
    flask["/api/v1/identity/firebase/session"] = { status: 200, body: { status: "provision_required" } };
    flask["/api/v1/identity/firebase/provision"] = { status: 200, body: { status: "provisioned" } };
    const response = await POST(request({ idToken: token(3600) }));
    expect(await response.json()).toEqual({ status: "refresh_required" });
    expect(mocks.jar.size).toBe(0);
  });

  it("does not let a stale tab replace a newer Supabase login", async () => {
    mocks.jar.set("sb-local-auth-token", "synthetic");
    const response = await POST(request({ idToken: token(3600), renew: true }));
    expect(response.status).toBe(409);
    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.jar.has(FIREBASE_COOKIE)).toBe(false);
  });

  it("is absent with the flag off and clears the cookie on delete", async () => {
    mocks.jar.set(FIREBASE_COOKIE, token(3600));
    expect((await DELETE(request(undefined, {}, "DELETE"))).status).toBe(200);
    expect(mocks.jar.size).toBe(0);
    vi.stubEnv("FIREBASE_AUTH_ENABLED", "false");
    expect((await POST(request({ idToken: token(3600) }))).status).toBe(404);
  });
});

describe("server reads", () => {
  it("resolves the canonical identity and sends the user's own token", async () => {
    const value = token(3600);
    mocks.jar.set(FIREBASE_COOKIE, value);
    await createClient();
    expect(await mocks.accessToken()).toBe(value);
    expect(await getSessionUser()).toMatchObject({ id: canonical, provider: "firebase" });
  });

  it("goes anonymous when revoked and never falls back to another account", async () => {
    mocks.jar.set(FIREBASE_COOKIE, token(3600));
    mocks.getUser.mockResolvedValue({ data: { user: { id: "other" } }, error: null });
    flask["/api/v1/identity/firebase/session"] = { status: 401, body: { error: "session_revoked" } };
    await createClient();
    expect(await mocks.accessToken()).toBeNull();
    expect(await getSessionUser()).toBeNull();
  });

  it("keeps the Supabase session untouched and ignores the cookie with the flag off", async () => {
    vi.stubEnv("FIREBASE_AUTH_ENABLED", "false");
    mocks.jar.set(FIREBASE_COOKIE, token(3600));
    mocks.getUser.mockResolvedValue({ data: { user: { id: "supabase-user", email: "s@example.invalid" } }, error: null });
    expect(await getSessionUser()).toMatchObject({ id: "supabase-user", provider: "supabase" });
    expect(calls).toEqual([]);
  });
});

describe("verification cost", () => {
  it("verifies once per request and again on the next one", async () => {
    mocks.jar.set(FIREBASE_COOKIE, token(3600));
    await createClient(); await getSessionUser(); await createClient();
    expect(calls).toHaveLength(1);
    mocks.request = {};
    await getSessionUser();
    expect(calls).toHaveLength(2);
  });

  it("checks the account once while establishing a session", async () => {
    await POST(request({ idToken: token(3600) }));
    expect(calls).toEqual(["/api/v1/identity/firebase/session"]);
  });
});

describe("logout", () => {
  const revoke = "/api/v1/identity/firebase/session/revoke";

  it("local logout clears the cookie without revoking, and blocks renewal until a new sign-in", async () => {
    mocks.jar.set(FIREBASE_COOKIE, token(3600));
    await expect(signOut()).rejects.toThrow("redirect:/login?signedOut=firebase");
    expect(calls).toEqual([]);
    expect(mocks.jar.has(FIREBASE_COOKIE)).toBe(false);
    const stale = await POST(request({ idToken: token(3600), renew: true }));
    expect([stale.status, await stale.json()]).toEqual([409, { error: "session_ended" }]);
    expect(mocks.jar.has(FIREBASE_COOKIE)).toBe(false);
    expect((await POST(request({ idToken: token(3600) }))).status).toBe(200);
    expect(mocks.jar.has(SIGNED_OUT_COOKIE)).toBe(false);
  });

  it("global logout revokes, and warns when that fails while still leaving this device", async () => {
    flask[revoke] = { status: 200, body: { status: "revoked" } };
    mocks.jar.set(FIREBASE_COOKIE, token(3600));
    await expect(signOutEverywhere()).rejects.toThrow(/signedOut=firebase$/);
    expect(calls).toContain(revoke);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network"); }));
    mocks.jar.set(FIREBASE_COOKIE, token(3600));
    await expect(signOutEverywhere()).rejects.toThrow("warning=global");
    expect(mocks.jar.has(FIREBASE_COOKIE)).toBe(false);
  });

  it("uses the matching Supabase scope and falls back to local on a global failure", async () => {
    mocks.jar.set("sb-local-auth-token", "synthetic");
    await expect(signOut()).rejects.toThrow(/redirect:\/login$/);
    expect(mocks.signOut).toHaveBeenLastCalledWith({ scope: "local" });
    mocks.signOut.mockResolvedValueOnce({ error: new Error("network") });
    await expect(signOutEverywhere()).rejects.toThrow("warning=global");
    expect(mocks.signOut.mock.calls.slice(-2)).toEqual([[{ scope: "global" }], [{ scope: "local" }]]);
  });

  it("an unchanged renewal does not rewrite the cookie, so it cannot undo a concurrent logout", async () => {
    const current = token(3600);
    mocks.jar.set(FIREBASE_COOKIE, current);
    expect((await POST(request({ idToken: current, renew: true }))).status).toBe(200);
    expect(mocks.options.has(FIREBASE_COOKIE)).toBe(false);
  });

  it("a Supabase login drops the Firebase session and blocks its renewal", async () => {
    const auth = { signInWithPassword: vi.fn(async () => ({ data: { user: { id: "u" } }, error: null })) };
    mocks.jar.set(FIREBASE_COOKIE, token(3600));
    mocks.signInWithPassword.mockImplementation(auth.signInWithPassword);
    const form = new FormData();
    form.set("email", "a@example.invalid"); form.set("password", "synthetic");
    await expect(signIn(form)).rejects.toThrow("redirect:/area");
    expect(mocks.jar.has(FIREBASE_COOKIE)).toBe(false);
    expect((await POST(request({ idToken: token(3600), renew: true }))).status).toBe(409);
  });

  it("a global administrator lands on /platform after a Supabase login", async () => {
    const auth = { signInWithPassword: vi.fn(async () => ({ data: { user: { id: "u" } }, error: null })) };
    mocks.administrator = true;
    mocks.jar.set(FIREBASE_COOKIE, token(3600));
    mocks.signInWithPassword.mockImplementation(auth.signInWithPassword);
    const form = new FormData();
    form.set("email", "a@example.invalid"); form.set("password", "synthetic");
    await expect(signIn(form)).rejects.toThrow("redirect:/platform");
    expect(mocks.jar.has(FIREBASE_COOKIE)).toBe(false);
    expect((await POST(request({ idToken: token(3600), renew: true }))).status).toBe(409);
  });
});

describe("proxy triage", () => {
  const visit = (value?: string) => updateSession(new NextRequest("http://app.test/area/pessoas",
    { headers: value ? { cookie: `${FIREBASE_COOKIE}=${value}` } : {} }));

  it("passes an unexpired Firebase cookie and redirects an expired or absent one", async () => {
    expect((await visit(token(3600))).headers.get("location")).toBeNull();
    expect((await visit(token(-5))).headers.get("location")).toContain("/login?error=expired");
    expect((await visit()).headers.get("location")).toContain("/login?error=expired");
  });
});

describe("browser exchange", () => {
  it("forces one refresh after provisioning and reports failures", async () => {
    const getIdToken = vi.fn(async () => "t");
    const send = vi.fn()
      .mockResolvedValueOnce(Response.json({ status: "refresh_required" }))
      .mockResolvedValueOnce(Response.json({ status: "active" }));
    expect(await exchangeSession({ getIdToken }, send)).toEqual({ ok: true });
    expect(getIdToken).toHaveBeenLastCalledWith(true);
    send.mockResolvedValueOnce(Response.json({ error: "rate_limited" }, { status: 429 }));
    expect(await exchangeSession({ getIdToken }, send)).toEqual({ ok: false, error: "rate_limited" });
  });

  it("only follows internal destinations", () => {
    for (const value of ["//evil.example", "https://evil.example", "/areax", "/login", undefined]) {
      expect(safeNextPath(value)).toBe("/area");
    }
    expect(safeNextPath("/platform/igrejas")).toBe("/platform/igrejas");
  });

  it("trusts forwarded addresses only behind a configured proxy", () => {
    const forwarded = request({}, { "x-forwarded-for": "203.0.113.9, 198.51.100.7" });
    expect(clientAddress(forwarded)).toBeNull();
    vi.stubEnv("KOINON_TRUSTED_PROXY_COUNT", "1");
    expect(clientAddress(forwarded)).toBe("198.51.100.7");
  });
});
