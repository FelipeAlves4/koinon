// Synthetic fixture only: layout, keyboard and validation states of the builder.
// The authenticated flow against a disposable database is in phase03b3-auth.spec.ts.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const evidenceDir = join(process.cwd(), "docs", "evidence", "product-evolution-06b");
const noOverflow = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

test("lista, editor e Cuidado em desktop e mobile", async ({ page }) => {
  mkdirSync(evidenceDir, { recursive: true });
  for (const viewport of [{ name: "desktop", width: 1366, height: 900 }, { name: "mobile", width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    for (const view of ["lista", "editor", "care"]) {
      await page.goto(`/visual-test/jornadas?view=${view}`);
      await expect(page.getByRole("heading", { name: view === "lista" ? "Jornadas de acompanhamento" : view === "editor" ? "Nova jornada" : "Jornadas personalizadas" })).toBeVisible();
      await noOverflow(page);
      await page.screenshot({ path: join(evidenceDir, `${view}-${viewport.name}.png`), fullPage: true, caret: "initial" });
    }
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/visual-test/jornadas?view=editor");
  await noOverflow(page);
});

test("responsável e mensagens por etapa", async ({ page }) => {
  const dir = join(process.cwd(), "docs", "evidence", "ux-signup-modal-journeys");
  mkdirSync(dir, { recursive: true });
  for (const viewport of [{ name: "desktop", width: 1366, height: 900 }, { name: "mobile", width: 390, height: 844 }, { name: "reflow-320", width: 320, height: 700 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/visual-test/jornadas?view=editor");
    const second = page.getByRole("listitem", { name: "Etapa 2" });
    const owner = second.getByRole("combobox", { name: "Responsável padrão (opcional)" });
    const messages = second.getByRole("checkbox", { name: "Permitir mensagens nesta etapa" });
    await expect(messages).not.toBeChecked();
    // Retry until hydration has attached the handlers.
    await expect(async () => {
      await owner.selectOption("");
      await owner.selectOption({ label: "pastoral@exemplo.invalid" });
      await messages.setChecked(false);
      await messages.check();
      await expect(page.getByRole("complementary", { name: "Prévia da jornada" })).toContainText("pastoral@exemplo.invalid · permite mensagens", { timeout: 1000 });
    }).toPass();
    await noOverflow(page);
    await page.screenshot({ path: join(dir, `jornada-editor-${viewport.name}.png`), fullPage: true, caret: "initial" });
  }
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/visual-test/jornadas?view=care");
  await expect(page.getByText("Anotação da etapa: contato por mensagem sugerido. A jornada não envia nada.")).toBeVisible();
  await page.screenshot({ path: join(dir, "jornada-cuidado.png"), fullPage: true });
});

test("editor reordena e valida pelo teclado", async ({ page }) => {
  mkdirSync(evidenceDir, { recursive: true });
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/visual-test/jornadas?view=editor");
  const titles = page.getByRole("textbox", { name: "Título da etapa" });
  await expect(titles.first()).toHaveValue("Agradecer a visita");
  const down = page.getByRole("button", { name: "Mover etapa 1 para baixo" });
  // Retry until hydration has attached the handlers.
  await expect(async () => {
    await down.focus();
    await page.keyboard.press("Enter");
    await expect(titles.nth(1)).toHaveValue("Agradecer a visita", { timeout: 1000 });
  }).toPass();
  await expect(page.getByRole("button", { name: "Mover etapa 2 para baixo" })).toBeFocused();
  await expect(page.getByText("Etapa movida para a posição 2 de 4.")).toBeVisible();
  await page.getByRole("button", { name: "Adicionar etapa" }).click();
  await expect(titles.nth(4)).toBeFocused();
  await page.getByRole("textbox", { name: "Nome da jornada" }).fill("");
  await page.getByRole("button", { name: "Salvar rascunho" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Informe o nome da jornada." })).toBeVisible();
  await page.screenshot({ path: join(evidenceDir, "editor-validacao.png"), caret: "initial" });
  await page.getByRole("button", { name: "Publicar" }).click();
  await expect(page.getByRole("dialog", { name: "Publicar nova versão" })).toBeVisible();
  await page.screenshot({ path: join(evidenceDir, "editor-publicacao.png"), caret: "initial" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Publicar" })).toBeFocused();
});


test("a biblioteca mostra etapas reais e a prévia acompanha a edição no celular", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/visual-test/jornadas?view=lista");
  const templates = page.getByRole("region", { name: "Modelos para revisar" });
  await expect(templates.getByText("Conversa de boas-vindas", { exact: true })).toBeVisible();
  await expect(templates.getByText("Encontros de preparação", { exact: true })).toBeVisible();
  await expect(page.getByText("Defina a primeira etapa no editor.")).toBeVisible();
  await page.goto("/visual-test/jornadas?view=editor");
  const preview = page.getByRole("complementary", { name: "Prévia da jornada" });
  await expect(async () => {
    await page.getByRole("textbox", { name: "Título da etapa" }).first().fill("Acolher com atenção");
    await expect(preview.getByText("Acolher com atenção", { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.getByRole("link", { name: "Ver prévia" }).click();
  await expect(page).toHaveURL(/#journey-preview$/);
  await page.getByRole("link", { name: "Voltar às etapas" }).click();
  await expect(page).toHaveURL(/#journey-editor-steps$/);
  await expect(page.getByRole("textbox", { name: "Título da etapa" }).first()).toHaveValue("Acolher com atenção");
  await noOverflow(page);
});
