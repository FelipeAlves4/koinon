import type { Page } from "@playwright/test";
import { COOKIES_0_1_0 } from "../src/legal/documents/cookies";

/** Mesmo cookie de escolha que playwright.config.ts entrega ao contexto (opcionais recusados, política vigente). */
const consentCookie = () => ({
  name: "s23_consent",
  value: encodeURIComponent(JSON.stringify({ v: COOKIES_0_1_0.version, p: 0, t: "2026-12-11T00:00:00.000Z" })),
  domain: "localhost", path: "/", expires: Math.floor(Date.now() / 1000) + 30 * 86400, httpOnly: false, secure: false, sameSite: "Lax" as const,
});

/** Encerra a sessão de teste (cookies de login) mas mantém a escolha de cookies; só legal-01.spec.ts testa o banner. */
export async function clearSession(page: Page) {
  const context = page.context();
  await context.clearCookies();
  await context.addCookies([consentCookie()]);
}
