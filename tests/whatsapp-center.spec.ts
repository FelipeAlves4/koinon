// Synthetic fixture only: layout, keyboard, preview, confirmation and cancel.
// Authorization and states against a database are in supabase/tests/whatsapp_messaging.sql.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const evidenceDir = join(process.cwd(), "docs", "evidence", "launch-sprint-03");
const noOverflow = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
const shot = (page: Page, name: string) => page.screenshot({ path: join(evidenceDir, `${name}.png`), fullPage: true, caret: "initial" });

test.beforeAll(() => mkdirSync(evidenceDir, { recursive: true }));

test("central de disparos: responsivo, prévia, confirmação e cancelamento", async ({ page }) => {
  for (const viewport of [{ name: "desktop", width: 1366, height: 900 }, { name: "mobile", width: 390, height: 844 }, { name: "reflow-320", width: 320, height: 700 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/visual-test/whatsapp");
    await expect(page.getByRole("heading", { name: "Conexão: Conectado" })).toBeVisible();
    await noOverflow(page);
    await shot(page, `central-${viewport.name}`);
  }
  await page.setViewportSize({ width: 1366, height: 900 });
  const check = page.getByRole("button", { name: "Conferir destinatários" });
  // Retry until hydration has attached the handlers.
  await expect(async () => {
    await page.getByRole("radio", { name: "Por perfil e congregação" }).check();
    await page.getByRole("radio", { name: "Escolher pessoas (uma ou várias)" }).check();
    await expect(page.getByRole("searchbox", { name: "Buscar pessoa" })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole("textbox", { name: "Nome do disparo" }).fill("Convite sintético");
  await page.getByRole("combobox", { name: "Modelo", exact: true }).selectOption({ label: "convite_culto (pt_BR)" });
  await page.getByRole("textbox", { name: "Texto do campo {{3}}" }).fill("domingo");
  await page.getByRole("checkbox", { name: /Pessoa Sintética Um/ }).check();
  await check.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Sem autorização para esta finalidade: 3")).toBeVisible();
  await shot(page, "central-previa");
  await page.getByRole("button", { name: "Confirmar disparo para 2" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Disparo confirmado" })).toBeVisible();
  await page.getByRole("button", { name: "Cancelar não processados: Convite sintético" }).click();
  await expect(page.getByText("Cancelada", { exact: true })).toBeVisible();
  await shot(page, "central-historico");
  await page.getByRole("button", { name: "Desconectar", exact: true }).click();
  await expect(page.getByRole("group", { name: "Confirmar desconexão" })).toBeVisible();
});
