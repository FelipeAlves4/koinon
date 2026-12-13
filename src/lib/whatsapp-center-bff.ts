import "server-only";
import { backendBaseUrl } from "@/lib/backend-api";
import { getSessionUser } from "@/lib/auth/session";
import { isSameOrigin, readJsonBody } from "@/lib/auth/request-guard";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const idempotencyKey = /^[A-Za-z0-9._:-]{8,120}$/;
const ALLOWED_QUERY = new Set(["limit", "cursor", "type", "purpose", "q"]);
const ACTIONS = new Set(["refresh", "pairing", "disconnect", "pause", "simulate"]);
const BODY_PARTS = new Set(["messages", "template-messages", "simulate", "pause"]);
const HEADERS = { "Cache-Control": "no-store" } as const;

const fail = (error: string, status: number, requestId?: string) =>
  Response.json({ error }, { status, headers: requestId ? { ...HEADERS, "X-Request-ID": requestId } : HEADERS });

/** The only paths the browser may reach; anything else never leaves Next.js. */
export function allowed(method: string, path: string[], simulation: boolean): boolean {
  const [id, part, extra] = path;
  if (extra !== undefined || path.length > 2) return false;
  if (path.length === 0) return method === "GET" || method === "POST";
  if (id === "recipients" || id === "templates" || id === "providers") return path.length === 1 && method === "GET";
  if (!uuid.test(id)) return false;
  if (path.length === 1) return method === "GET";
  if (part === "simulate") return method === "POST" && simulation;
  if (ACTIONS.has(part)) return method === "POST";
  if (part === "template-messages") return method === "POST";
  if (part === "messages") return method === "GET" || method === "POST";
  return (part === "events" || part === "summary") && method === "GET";
}

export function centerEnabled() {
  return process.env.KOINON_WHATSAPP_CENTER_UI_ENABLED === "true";
}

export function simulationEnabled() {
  const environment = process.env.KOINON_ENV
    ?? (process.env.NODE_ENV === "production" ? "production" : "development");
  return process.env.KOINON_WHATSAPP_SIMULATION_ENABLED === "true"
    && ["development", "test"].includes(environment)
    && process.env.KOINON_EVOLUTION_ENABLED !== "true"
    && process.env.KOINON_EVOLUTION_COMMERCIAL_ENABLED !== "true";
}

export async function handleCenter(
  request: Request,
  context: { params: Promise<{ organizationId: string; path?: string[] }> },
): Promise<Response> {
  if (!centerEnabled()) return fail("not_found", 404);
  const { organizationId, path = [] } = await context.params;
  const method = request.method.toUpperCase();
  if (!uuid.test(organizationId) || !allowed(method, path, simulationEnabled())) {
    return fail("not_found", 404);
  }
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  if (method !== "GET" && !isSameOrigin(request)) return fail("forbidden", 403, requestId);
  const token = await (await getSessionUser())?.accessToken();
  if (!token) return fail("unauthenticated", 401, requestId);
  const base = backendBaseUrl();
  if (!base) return fail("dependency_unavailable", 503, requestId);

  const target = new URL(
    `/api/v1/communication/organizations/${organizationId}/channels${path.length ? `/${path.join("/")}` : ""}`,
    base,
  );
  for (const [key, value] of new URL(request.url).searchParams) {
    if (ALLOWED_QUERY.has(key) && value.length <= 200) target.searchParams.set(key, value);
  }
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, "X-Request-ID": requestId };
  let body: string | undefined;
  if (method === "POST") {
    const hasBody = path.length === 0 || BODY_PARTS.has(path[1]);
    if (hasBody) {
      const parsed = await readJsonBody(request);
      if (!parsed) return fail("invalid_request", 400, requestId);
      if (path.length === 0 && (!parsed || typeof parsed !== "object" || Array.isArray(parsed)
          || Object.keys(parsed).length !== 1
          || !["mock", "cloud", "evolution"].includes(String((parsed as { provider?: unknown }).provider)))) {
        return fail("invalid_request", 400, requestId);
      }
      body = JSON.stringify(parsed);
      headers["Content-Type"] = "application/json";
    }
    if (path[1] === "messages" || path[1] === "template-messages") {
      const key = request.headers.get("idempotency-key") ?? "";
      if (!idempotencyKey.test(key)) return fail("invalid_request", 400, requestId);
      headers["Idempotency-Key"] = key;
    }
  }
  try {
    const upstream = await fetch(target, {
      method, headers, body, cache: "no-store", signal: AbortSignal.timeout(path[1] === "messages" || path[1] === "template-messages" ? 20_000 : 40_000),
    });
    const payload: unknown = await upstream.json().catch(() => null);
    if (!payload || typeof payload !== "object") return fail("dependency_unavailable", 503, requestId);
    // Only documented statuses pass through; anything else is an upstream failure.
    const status = [200, 201, 202, 400, 401, 403, 404, 409, 422, 423, 429, 503].includes(upstream.status)
      ? upstream.status : 503;
    return Response.json(status === 503 && upstream.status !== 503 ? { error: "dependency_unavailable" } : payload,
      { status, headers: { ...HEADERS, "X-Request-ID": requestId } });
  } catch (error) {
    // A send that timed out may still have happened: the record stays 'delivery_unknown' server-side.
    const timeout = error instanceof Error && error.name === "TimeoutError";
    return fail(timeout ? "timeout" : "dependency_unavailable", timeout ? 504 : 503, requestId);
  }
}
