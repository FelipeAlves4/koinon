import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const evidenceDir = join("docs", "evidence", "care-journey-board");

test.beforeAll(() => mkdirSync(evidenceDir, { recursive: true }));

for (const width of [320, 375, 768, 1280, 1920]) {
  test(`quadro e lista sem rolagem de página em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
    for (const layout of ["lista", "quadro"]) {
      await page.goto(`/visual-test/jornadas?view=care&layout=${layout}`);
      const section = page.getByRole("region", { name: "Jornadas personalizadas" });
      await expect(section.getByRole("link", { name: "Pessoa Sintética Um" })).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      if (width === 375 || width === 1280) await section.screenshot({ path: join(evidenceDir, `${layout}-${width === 375 ? "mobile" : "desktop"}.png`) });
    }
  });
}

test("teclado, versões e filtros", async ({ page }) => {
  await page.goto("/visual-test/jornadas?view=care");
  const section = page.getByRole("region", { name: "Jornadas personalizadas" });
  const board = section.getByRole("button", { name: "Quadro" });
  await board.focus();
  await page.keyboard.press("Enter");
  await expect(board).toHaveAttribute("aria-pressed", "true");
  const columns = section.locator(".journey-column");
  await expect(columns).toHaveCount(4);
  await expect(columns.nth(1)).toHaveAccessibleName(/: 0 pessoas$/);

  const version = section.getByRole("combobox", { name: "Jornada exibida" });
  await version.selectOption({ label: "Novos visitantes · versão 1 (anterior)" });
  await expect(columns).toHaveCount(2);
  await expect(section.getByRole("link", { name: "Pessoa Sintética Quatro" })).toBeVisible();

  await section.getByRole("combobox", { name: "Prazo" }).selectOption("late");
  await expect(section.getByText("Nenhuma pessoa com esses filtros.", { exact: false })).toBeVisible();
  await section.getByRole("button", { name: "Limpar filtros" }).press("Enter");
  await expect(section.getByRole("link", { name: "Pessoa Sintética Quatro" })).toBeVisible();

  // Every card keeps its action reachable without a pointer.
  await section.getByRole("button", { name: "Concluir etapa de Pessoa Sintética Quatro" }).focus();
  await expect(section.getByRole("button", { name: "Concluir etapa de Pessoa Sintética Quatro" })).toBeFocused();
  await expect(page.locator("body")).not.toContainText(/UUID|migration|[0-9a-f]{8}-[0-9a-f]{4}/i);
});
