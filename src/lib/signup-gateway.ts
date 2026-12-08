import "server-only";
import { createHmac } from "node:crypto";
import { parsePublicLink, type PublicSignupLink } from "@/domain/signup-link";

export const SIGNUP_SLUG = /^[A-Za-z0-9_-]{22}$/;

function gateway() {
  const token = process.env.KOINON_FORMS_INGRESS_TOKEN;
  const base = process.env.BACKEND_API_BASE_URL;
  if (process.env.KOINON_PUBLIC_FORMS_ENABLED !== "true" || !token || token.length < 32 || !base) return null;
  return { token, base };
}
const request = (config: { token: string; base: string }, slug: string, init?: { body: string }) =>
  fetch(new URL(`/api/v1/public/signup/${slug}`, config.base), {
    method: init ? "POST" : "GET", body: init?.body, cache: "no-store", signal: AbortSignal.timeout(8_000),
    headers: { "X-Koinon-Forms-Token": config.token, ...(init ? { "Content-Type": "application/json" } : {}) },
  });

/** `null` covers unknown, unpublished, disabled and unreachable: one safe state. */
export async function getPublicSignupLink(slug: string): Promise<PublicSignupLink | null> {
  const config = gateway();
  if (!config || !SIGNUP_SLUG.test(slug)) return null;
  try {
    const response = await request(config, slug);
    return response.ok ? parsePublicLink(await response.json()) : null;
  } catch { return null; }
}

export async function submitSignup(slug: string, address: string | null,
  body: { version: number; mode: string; idempotencyKey: string; data: Record<string, unknown> }): Promise<number> {
  const config = gateway();
  if (!config || !SIGNUP_SLUG.test(slug)) return 404;
  // The address itself never leaves this process and is never stored.
  const clientHash = address ? createHmac("sha256", config.token).update(address).digest("hex") : null;
  try { return (await request(config, slug, { body: JSON.stringify({ ...body, clientHash }) })).status; }
  catch { return 503; }
}
