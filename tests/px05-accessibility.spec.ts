import { expect, test, type Page } from "@playwright/test";
import { uxProbe } from "./support/ux-probe";

// PX 05 · acessibilidade verificável sem backend (fixtures de desenvolvimento e demo): movimento reduzido, reflow, teclado.
// Limite documentado: o Playwright não reproduz o zoom do navegador. Usamos viewports equivalentes (1280×1024 a 200% = 640×512;
// 400% = 320×256) e espaçamento de texto da WCAG 1.4.12 injetado por CSS. Isso NÃO substitui teste manual de zoom nem de leitor de tela.
const pages = ["/visual-test/dashboard", "/visual-test/cuidado", "/visual-test/central", "/visual-test/jornadas", "/visual-test/area", "/demo/gestor"];
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test.describe("PX 05 · movimento reduzido", () => {
  test.use({ reducedMotion: "reduce" });
  for (const url of pages) test(`sem animações em execução: ${url}`, async ({ page }) => {
    await page.goto(url, { waitUntil: "networkidle" });
    const running = await page.evaluate(() => document.getAnimations().filter(a => a.playState === "running" && (a.effect?.getTiming().iterations === Infinity || Number(a.effect?.getComputedTiming().activeDuration) > 1000)).map(a => String((a.effect as KeyframeEffect | null)?.target && ((a.effect as KeyframeEffect).target as Element).className)));
    expect(running).toEqual([]);
  });
  test("diálogo abre sem transição perceptível", async ({ page }) => {
    await page.goto("/visual-test/central");
    await page.getByRole("tab", { name: "Conexões" }).click();
    await page.getByRole("button", { name: "Criar conexão" }).click();
    await page.getByRole("button", { name: "Parear" }).click();
    await expect(page.getByRole("dialog", { name: "Parear conexão" })).toBeVisible();
    const long = await page.evaluate(() => document.getAnimations().filter(a => Number(a.effect?.getComputedTiming().activeDuration) > 50).length);
    expect(long).toBe(0);
  });
});

test.describe("PX 05 · reflow e espaçamento de texto", () => {
  for (const [w, h, label] of [[640, 512, "200%"], [320, 256, "400% (equivalente a 320 CSS px)"]] as const) {
    test(`sem rolagem lateral a ${w}×${h} (zoom ${label})`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      for (const url of pages) { await page.goto(url, { waitUntil: "networkidle" }); expect(await overflow(page), url).toBeLessThanOrEqual(0); }
    });
  }
  test("espaçamento de texto da WCAG 1.4.12 não gera rolagem lateral a 390 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    for (const url of pages) {
      await page.goto(url, { waitUntil: "networkidle" });
      await page.addStyleTag({ content: "*{line-height:1.5 !important;letter-spacing:.12em !important;word-spacing:.16em !important} p{margin-bottom:2em !important}" });
      expect(await overflow(page), url).toBeLessThanOrEqual(0);
    }
  });
  test("diálogo de pareamento a 320×256 continua utilizável: rola por dentro e mantém o botão de fechar", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 256 });
    await page.goto("/visual-test/central");
    await page.getByRole("tab", { name: "Conexões" }).click();
    await page.getByRole("button", { name: "Criar conexão" }).click();
    await page.getByRole("button", { name: "Parear" }).click();
    const dialog = page.getByRole("dialog", { name: "Parear conexão" });
    await expect(dialog).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expect(dialog.getByRole("button", { name: "Fechar" }).first()).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box!.height).toBeLessThanOrEqual(256);
  });
});

test.describe("PX 05 · teclado e foco", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  test("etapas das jornadas: Tab chega ao botão, Espaço e Enter escolhem, foco visível", async ({ page }) => {
    await page.goto("/visual-test/cuidado");
    // No celular, o alternador Lista/Quadro fica dentro de "Filtros".
    await expect(page.getByRole("button", { name: "Quadro" }).or(page.getByRole("button", { name: "Filtros" })).first()).toBeVisible();
    if (await page.getByRole("button", { name: "Filtros" }).isVisible()) await page.getByRole("button", { name: "Filtros" }).click();
    await page.getByRole("button", { name: "Quadro" }).click();
    const chips = page.getByRole("group", { name: "Etapa da jornada" }).getByRole("button");
    await chips.nth(0).focus();
    await page.keyboard.press("Tab"); // chegada por teclado: :focus-visible
    await expect(chips.nth(1)).toBeFocused();
    const outline = await chips.nth(1).evaluate(el => { const s = getComputedStyle(el); return `${s.outlineStyle}|${parseFloat(s.outlineWidth)}`; });
    expect(outline).not.toMatch(/^none/);
    await page.keyboard.press("Space");
    await expect(chips.nth(1)).toHaveAttribute("aria-pressed", "true");
    await chips.nth(0).focus(); await page.keyboard.press("Enter");
    await expect(chips.nth(0)).toHaveAttribute("aria-pressed", "true");
    // Quadro rolável é alcançável por teclado (região focável com nome).
    await expect(page.getByRole("region", { name: /^Quadro:/ })).toHaveAttribute("tabindex", "0");
  });

  test("abas da Central respondem a setas, Home e End", async ({ page }) => {
    await page.goto("/visual-test/central");
    const tabs = page.getByRole("tablist").getByRole("tab");
    await tabs.first().focus();
    await page.keyboard.press("ArrowRight"); await expect(tabs.nth(1)).toBeFocused();
    await page.keyboard.press("End"); await expect(tabs.last()).toBeFocused();
    await page.keyboard.press("Home"); await expect(tabs.first()).toBeFocused();
  });

  test("pareamento: foco entra no diálogo, Tab não escapa, Escape devolve o foco", async ({ page }) => {
    await page.goto("/visual-test/central");
    await page.getByRole("tab", { name: "Conexões" }).click();
    await page.getByRole("button", { name: "Criar conexão" }).click();
    const opener = page.getByRole("button", { name: "Parear" });
    await opener.focus(); await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Parear conexão" });
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 12; i++) { await page.keyboard.press("Tab"); expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true); }
    for (let i = 0; i < 12; i++) { await page.keyboard.press("Shift+Tab"); expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true); }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("Menu Mais: abre com Enter, mantém o foco dentro e Escape devolve ao botão", async ({ page }) => {
    await page.goto("/visual-test/area");
    const more = page.getByRole("navigation", { name: "Navegação rápida" }).getByRole("button", { name: "Mais" });
    await more.focus(); await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 20; i++) { await page.keyboard.press("Tab"); expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true); }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(more).toBeFocused();
  });

  test("sonda: alvos, campos e overflow nas telas de fixture seguem dentro dos critérios", async ({ page }) => {
    for (const url of pages.filter(u => u !== "/demo/gestor")) {
      await page.goto(url, { waitUntil: "networkidle" });
      const p = await page.evaluate(uxProbe);
      expect(p.hOverflow, url).toBe(false);
      expect(p.fields.under16, url).toBe(0);
      expect(p.targets.pct44, `${url}: ${p.targets.failing.join("; ")}`).toBeGreaterThanOrEqual(95);
    }
  });
});
