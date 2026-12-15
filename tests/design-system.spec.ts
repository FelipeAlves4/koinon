import { expect, test, type Page } from "@playwright/test";

// PX 02: shared components on routes that need no backend (dev-only fixtures and the local demo).
const fixture = "/visual-test/central";
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const width of [320, 390]) {
  test.describe(`abas compartilhadas a ${width} px`, () => {
    test.use({ viewport: { width, height: 800 }, hasTouch: true });

    test("todas as abas ficam alcançáveis, sem rolagem lateral da página", async ({ page }) => {
      await page.goto(fixture);
      const tablist = page.getByRole("tablist", { name: "Seções da Central de Comunicação" });
      await expect(tablist).toBeVisible();
      for (const name of ["Visão geral", "Conexões", "Mensagens", "Atividade"]) {
        const tab = page.getByRole("tab", { name });
        // Under load the dev server can deliver the page before React hydrates: repeat the click until it takes effect.
        await expect(async () => { await tab.click(); await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 1500 }); }).toPass({ timeout: 15000 });
        // The selected tab is scrolled fully inside the tab list.
        await expect.poll(async () => {
          const [t, l] = await Promise.all([tab.boundingBox(), tablist.boundingBox()]);
          return !!t && !!l && t.x >= l.x - 1 && t.x + t.width <= l.x + l.width + 1;
        }).toBe(true);
        expect((await tab.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(await overflow(page)).toBeLessThanOrEqual(1);
      }
    });

    test("a lista indica conteúdo escondido e some o aviso no fim", async ({ page }) => {
      await page.goto(fixture);
      const wrap = page.locator(".ds-tabs-wrap").first();
      const hidden = await page.evaluate(() => { const l = document.querySelector(".ds-tabs")!; return l.scrollWidth > l.clientWidth; });
      if (width === 320) {
        expect(hidden).toBe(true);
        await expect(wrap).toHaveAttribute("data-more-end", "true");
        await page.getByRole("tab", { name: "Atividade" }).click();
        await expect(wrap).toHaveAttribute("data-more-end", "false");
        await expect(wrap).toHaveAttribute("data-more-start", "true");
      } else {
        await expect(wrap).toHaveAttribute("data-more-start", "false");
      }
    });
  });
}

test.describe("teclado nas abas", () => {
  test.use({ viewport: { width: 390, height: 800 } });
  test("setas, Home e End movem seleção e foco; só a aba ativa entra na ordem de Tab", async ({ page }) => {
    await page.goto(fixture);
    const names = ["Visão geral", "Campanhas", "Mensagens", "Modelos", "Conexões", "Atividade"];
    await page.getByRole("tab", { name: names[0] }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: names[1] })).toBeFocused();
    await expect(page.getByRole("tab", { name: names[1] })).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("End");
    await expect(page.getByRole("tab", { name: names[names.length - 1] })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: names[0] })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("tab", { name: names[names.length - 1] })).toBeFocused();
    await page.keyboard.press("Home");
    await expect(page.getByRole("tab", { name: names[0] })).toBeFocused();
    const tabIndexes = await page.getByRole("tab").evaluateAll(nodes => nodes.map(n => (n as HTMLElement).tabIndex));
    expect(tabIndexes).toEqual([0, -1, -1, -1, -1, -1]);
    await expect(page.getByRole("tab", { name: names[0] })).toHaveCSS("outline-style", "solid"); // visible focus ring
  });
});

test.describe("diálogo", () => {
  test.use({ viewport: { width: 390, height: 700 }, hasTouch: true });
  test("devolve o foco ao botão que abriu o pareamento e cabe na tela", async ({ page }) => {
    await page.goto(fixture);
    await page.getByRole("tab", { name: "Conexões" }).click();
    await page.getByRole("button", { name: "Criar conexão simulada" }).click();
    const open = page.getByRole("button", { name: "Parear" });
    await open.click();
    const dialog = page.getByRole("dialog", { name: "Parear conexão" });
    await expect(dialog).toBeVisible();
    const box = (await dialog.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(700);
    for (const button of await dialog.getByRole("button").all()) {
      expect((await button.boundingBox())!.height, await button.innerText()).toBeGreaterThanOrEqual(44);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
  });
});

test.describe("campos e botões por tipo de tela", () => {
  const open = async (page: Page) => {
    await page.goto("/demo/gestor/visitantes");
    await page.locator("main").getByRole("button", { name: /novo visitante/i }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  };
  test.describe("celular", () => {
    test.use({ viewport: { width: 390, height: 800 }, hasTouch: true });
    test("campos do formulário têm 16 px e pelo menos 44 px de altura", async ({ page }) => {
      await open(page);
      const sizes = await page.getByRole("dialog").locator("input:not([type=hidden]),select,textarea")
        .evaluateAll(nodes => nodes.map(n => ({ fs: parseFloat(getComputedStyle(n).fontSize), h: n.getBoundingClientRect().height })));
      expect(sizes.length).toBeGreaterThan(3);
      for (const s of sizes) { expect(s.fs).toBeGreaterThanOrEqual(16); expect(s.h).toBeGreaterThanOrEqual(44); }
      for (const button of await page.getByRole("dialog").getByRole("button").all()) {
        expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    });
    test("erro de validação é anunciado em texto e liga o campo à mensagem", async ({ page }) => {
      await open(page);
      await page.getByRole("dialog").getByRole("button", { name: /salvar/i }).click();
      await expect(page.getByRole("dialog").getByText("Informe o nome.")).toBeVisible();
      await expect(page.getByRole("dialog").locator("input[aria-invalid=true]").first()).toBeFocused();
    });
  });
  test.describe("desktop", () => {
    test.use({ viewport: { width: 1440, height: 900 } });
    test("mantém controles compactos de 40 px", async ({ page }) => {
      await open(page);
      const h = await page.getByRole("dialog").locator("input:not([type=hidden]),select").first().evaluate(n => n.getBoundingClientRect().height);
      expect(h).toBeGreaterThanOrEqual(40); expect(h).toBeLessThanOrEqual(42);
    });
  });
});

test.describe("sem rolagem lateral nas rotas sem login", () => {
  const routes = ["/", "/login", "/demo/gestor", "/demo/gestor/pessoas", "/demo/gestor/cuidado", "/demo/gestor/comunicacao", "/demo/admin", "/visual-test/central", "/visual-test/whatsapp", "/visual-test/cuidado", "/visual-test/jornadas"];
  for (const width of [320, 390, 430]) {
    test(`a ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const wide: string[] = [];
      for (const route of routes) {
        await page.goto(route, { waitUntil: "networkidle" });
        if ((await overflow(page)) > 1) wide.push(route);
      }
      expect(wide).toEqual([]);
    });
  }
});

test.describe("linhas de checkbox e radio", () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true });
  test("a área clicável do rótulo tem pelo menos 44 px", async ({ page }) => {
    await page.goto("/visual-test/whatsapp");
    await page.getByRole("radio", { name: /escolher pessoas/i }).check();
    const rows = await page.locator("label:has(> input[type=checkbox]), label:has(> input[type=radio])").evaluateAll(nodes =>
      nodes.map(n => ({ text: (n as HTMLElement).innerText.slice(0, 24), h: n.getBoundingClientRect().height })));
    expect(rows.length).toBeGreaterThan(1);
    for (const row of rows) expect(row.h, row.text).toBeGreaterThanOrEqual(44);
  });
});
