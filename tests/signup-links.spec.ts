// Synthetic fixture only: layout, keyboard, validation and send states.
// The flow against a disposable database is in phase03b3-auth.spec.ts.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const evidenceDir = join(process.cwd(), "docs", "evidence", "launch-sprint-02");
const modalDir = join(process.cwd(), "docs", "evidence", "ux-signup-modal-journeys");
const noOverflow = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
const shot = (page: Page, name: string) => page.screenshot({ path: join(evidenceDir, `${name}.png`), fullPage: true, caret: "initial" });

test.beforeAll(() => { mkdirSync(evidenceDir, { recursive: true }); mkdirSync(modalDir, { recursive: true }); });

test("formulário público: responsivo, validação, erro seguro e confirmação", async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  await page.route("**/api/forms/*", async route => {
    sent.push(route.request().postDataJSON());
    await route.fulfill(sent.length === 1 ? { status: 503, json: { ok: false, message: "Não foi possível enviar agora." } } : { json: { ok: true } });
  });
  for (const viewport of [{ name: "desktop", width: 1366, height: 900 }, { name: "mobile", width: 390, height: 844 }, { name: "reflow-320", width: 320, height: 700 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/visual-test/links?view=publico");
    await expect(page.getByRole("heading", { level: 1, name: "Visitantes de domingo" })).toBeVisible();
    await noOverflow(page);
    await shot(page, `publico-${viewport.name}`);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const send = page.getByRole("button", { name: "Enviar" });
  const name = page.getByRole("textbox", { name: "Nome completo" });
  // Retry until hydration has attached the handlers.
  await expect(async () => {
    await send.click();
    await expect(page.getByText("Informe seu nome completo.")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(name).toBeFocused();
  await shot(page, "publico-validacao");
  await name.fill("Pessoa Sintética");
  await page.getByRole("textbox", { name: "WhatsApp com DDD" }).fill("(11) 90000-0001");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Não foi possível enviar agora." })).toBeVisible();
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Recebemos seu cadastro" })).toBeVisible();
  await shot(page, "publico-confirmacao");
  expect(sent).toHaveLength(2);
  // A retry reuses the idempotency key and consent is never presumed.
  expect(sent[1].idempotencyKey).toBe(sent[0].idempotencyKey);
  expect(sent[1].data).toEqual({ name: "Pessoa Sintética", whatsapp: "(11) 90000-0001" });
});

test("painel de links: teclado, QR Code, editor e prévia", async ({ page }) => {
  for (const viewport of [{ name: "desktop", width: 1366, height: 900 }, { name: "mobile", width: 390, height: 844 }, { name: "reflow-320", width: 320, height: 700 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/visual-test/links?view=painel");
    const trigger = page.getByRole("button", { name: "Links de cadastro" });
    const dialog = page.getByRole("dialog", { name: "Links de cadastro" });
    await expect(async () => {
      await trigger.focus();
      await page.keyboard.press("Enter");
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect.poll(() => dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await shot(page, `painel-${viewport.name}`);
    await dialog.getByRole("button", { name: "QR Code: Visitantes de domingo" }).click();
    await expect(dialog.getByRole("img", { name: "QR Code do link Visitantes de domingo" })).toBeVisible();
    const download = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Baixar PNG" }).click();
    expect((await download).suggestedFilename()).toBe("qr-cadastro.png");
    if (viewport.name === "mobile") await shot(page, "painel-qr");
    // New link: centered modal over the list, with its own scroll and focus.
    const create = dialog.getByRole("button", { name: "Novo link" });
    await create.click();
    const modal = page.getByRole("dialog", { name: "Novo link" });
    const titleField = modal.getByRole("textbox", { name: "Título", exact: true });
    await expect(titleField).toBeFocused();
    const box = (await modal.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(10);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
    await expect(modal.getByRole("button", { name: "Salvar e publicar" })).toBeInViewport();
    await page.screenshot({ path: join(modalDir, `novo-link-${viewport.name}.png`) });
    await page.keyboard.press("Escape");
    await expect(modal).toBeHidden();
    await expect(create).toBeFocused();
    // Typed data is not dropped by Esc without confirmation.
    await create.click();
    await titleField.fill("Retiro sintético");
    await page.keyboard.press("Escape");
    await expect(modal.getByRole("button", { name: "Continuar editando" })).toBeFocused();
    if (viewport.name === "mobile") await page.screenshot({ path: join(modalDir, "novo-link-descartar.png") });
    await page.keyboard.press("Escape");
    await expect(titleField).toHaveValue("Retiro sintético");
    await modal.getByRole("button", { name: "Cancelar" }).click();
    await modal.getByRole("button", { name: "Descartar" }).click();
    await expect(modal).toBeHidden();
    await expect(dialog).toBeVisible();
    const edit = dialog.getByRole("button", { name: "Editar: Visitantes de domingo" });
    await edit.click();
    const editing = page.getByRole("dialog", { name: "Editar link" });
    await editing.getByText("Prévia pública").click();
    await expect(editing.getByRole("button", { name: "Enviar (prévia)" })).toBeDisabled();
    await expect.poll(() => editing.locator("form.signup-editor").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    if (viewport.name !== "reflow-320") await page.screenshot({ path: join(modalDir, `editor-${viewport.name}.png`) });
    await page.keyboard.press("Escape");
    await expect(edit).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
});
