import "server-only";

const MAX_BODY = 16_384;

/** CSRF boundary for cookie-setting and cookie-using route handlers. */
export function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const configured = process.env.KOINON_APP_ORIGIN?.replace(/\/$/, "");
  if (configured) return origin === configured;
  // Without a configured origin, require the Origin host to equal the Host header.
  try { return new URL(origin).host === request.headers.get("host"); }
  catch { return false; }
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return null;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return null;
    const body: unknown = JSON.parse(text);
    return body && typeof body === "object" && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch { return null; }
}

/**
 * Client address as seen by the last N trusted proxies in front of Next.js.
 * With no trusted proxy the header is client-controlled and is ignored.
 */
export function clientAddress(request: Request) {
  const trusted = Number(process.env.KOINON_TRUSTED_PROXY_COUNT ?? "0");
  if (!Number.isInteger(trusted) || trusted < 1) return null;
  const hops = (request.headers.get("x-forwarded-for") ?? "").split(",").map(v => v.trim()).filter(Boolean);
  const address = hops[hops.length - trusted];
  return address && /^[0-9a-fA-F:.]{3,45}$/.test(address) ? address : null;
}

export function noStore(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
