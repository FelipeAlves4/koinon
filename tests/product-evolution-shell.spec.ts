import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { decide, serializeConsent, CONSENT_COOKIE } from "../src/lib/consent/consent";
import { COOKIES_0_1_0 } from "../src/legal/documents/cookies";

const evidenceDir = join(process.cwd(), "docs", "evidence", "product-evolution-02");
const viewports = [
  { name: "desktop", width: 1920, height: 1080 },
  { name: "notebook", width: 1366, height: 768 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 },
];

test("shell visual com dados fictícios, foco, colapso e drawer", async ({ page }) => {
  mkdirSync(evidenceDir, { recursive: true });
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/visual-test/area");
    await expect(page.getByRole("heading", { name: "Visão geral", level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: "Administração Salmo23" })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: join(evidenceDir, `workspace-${viewport.name}.png`) });
  }
  await page.getByRole("button", { name: "Mais" }).click();
  await expect(page.getByRole("dialog", { name: "Navegação" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Comunicação" }).last()).toBeVisible();
  await page.screenshot({ path: join(evidenceDir, "workspace-mobile-drawer.png") });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Navegação" })).toBeHidden();
  await expect(page.getByRole("button", { name: "Mais" })).toBeFocused();
  await expect.poll(() => page.getByRole("button", { name: "Mais" }).evaluate(element => getComputedStyle(element).outlineWidth)).not.toBe("0px");
  await page.setViewportSize({ width: 1366, height: 768 });
  // LEGAL 01: sem autorização de preferências o menu recolhe nesta visita, mas nada é gravado.
  const storedPreference = () => page.evaluate(() => window.localStorage.getItem("koinon:workspace:sidebar-collapsed:v1"));
  await page.getByRole("button", { name: "Recolher barra lateral" }).click();
  await expect(page.locator(".area-shell")).toHaveAttribute("data-collapsed", "true");
  expect(await storedPreference()).toBeNull();
  await page.reload();
  await expect(page.locator(".area-shell")).toHaveAttribute("data-collapsed", "false");
  // Com a autorização, a escolha persiste após recarregar.
  await page.context().addCookies([{ name: CONSENT_COOKIE, value: serializeConsent(decide(true, COOKIES_0_1_0.version)), domain: "localhost", path: "/" }]);
  await page.reload();
  // Antes da hidratação o clique é ignorado: repete até surtir efeito.
  await expect(async () => {
    const collapse = page.getByRole("button", { name: "Recolher barra lateral" });
    if (await collapse.isVisible()) await collapse.click();
    await expect(page.locator(".area-shell")).toHaveAttribute("data-collapsed", "true", { timeout: 1000 });
  }).toPass();
  expect(await storedPreference()).toBe("true");
  await page.reload();
  await expect(page.locator(".area-shell")).toHaveAttribute("data-collapsed", "true");
  await page.screenshot({ path: join(evidenceDir, "workspace-collapsed.png") });
  await page.getByRole("button", { name: "Expandir barra lateral" }).click();
  await expect(page.locator(".area-shell")).toHaveAttribute("data-collapsed", "false");
});

test("login visível sem credenciais", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Bem-vindo ao Salmo23" })).toBeVisible();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: join(evidenceDir, "login-mobile.png") });
});
