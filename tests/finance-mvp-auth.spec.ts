import { expect, test, type Page } from "@playwright/test";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const orgA = "11111111-1111-4111-8111-111111111111";
const orgB = "22222222-2222-4222-8222-222222222222";
const password = process.env.E2E_PASSWORD;
async function login(page: Page, email: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await page.getByLabel("Senha").fill(password!);
  await page.getByRole("button", { name: "Entrar com segurança" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(new URL(next, "http://localhost").pathname);
}

async function capture(page: Page, info: { outputPath: (name: string) => string }, directory: string,
  name: string, fullPage = false) {
  const screenshotPath = info.outputPath(name);
  await page.screenshot({ path: screenshotPath, fullPage });
  await copyFile(screenshotPath, join(directory, name));
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    offenders: [...document.querySelectorAll<HTMLElement>("body *")]
      .map(element => ({ element, rect: element.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1))
      .slice(-8)
      .map(({ element, rect }) => ({
        name: `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}.${String(element.className).replaceAll(" ", ".")}`,
        left: Math.round(rect.left), right: Math.round(rect.right), scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      })),
  }));
  expect(layout.document, `${label}: ${JSON.stringify(layout)}`).toBeLessThanOrEqual(layout.viewport);
  return layout;
}

async function assertFixedBarDoesNotCoverLastContent(page: Page, navSelector: string, contentSelector: string, label: string) {
  const measurement = await page.evaluate(({ nav, content }) => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
    const navElement = document.querySelector(nav), last = document.querySelector(content);
    if (!navElement || !last) return null;
    return { navTop: navElement.getBoundingClientRect().top, contentBottom: last.getBoundingClientRect().bottom };
  }, { nav: navSelector, content: contentSelector });
  expect(measurement, `${label}: bottom navigation and content must exist`).not.toBeNull();
  expect(measurement!.contentBottom, `${label}: ${JSON.stringify(measurement)}`).toBeLessThanOrEqual(measurement!.navTop + 1);
}

test("financial MVP keeps internal records private and publishes only contribution guidance", async ({ browser }, info) => {
  test.setTimeout(180000);
  if (!password) throw new Error("Pilha Auth descartável necessária");
  const manager = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const member = await browser.newPage({ viewport: { width: 390, height: 900 } });
  await login(manager, "manager-alpha@koinon.invalid", "/area");
  await login(member, "member-alpha@koinon.invalid", "/comunidade");
  await member.goto(`/comunidade?org=${orgA}`);
  await member.getByRole("link", { name: "Contribuições" }).click();
  await expect(member.getByRole("heading", { name: "Orientações em breve" })).toBeVisible();
  await manager.goto(`/area/financeiro?org=${orgA}`);
  await manager.getByRole("button", { name: "Ativar financeiro" }).click();
  await expect(manager.getByRole("heading", { name: "Visão financeira" })).toBeVisible();
  await manager.goto(`/area/financeiro/lancamentos?org=${orgA}`);
  await manager.getByRole("textbox", { name: "Valor em reais" }).fill("123,45");
  await manager.getByRole("combobox", { name: "Categoria" }).first().selectOption({ label: "Receita · Dízimos" });
  await manager.getByRole("textbox", { name: "Descrição opcional" }).fill("Lançamento sintético de teste");
  await manager.getByRole("button", { name: "Registrar lançamento" }).click();
  await expect(manager.getByRole("table").first()).toContainText("R$ 123,45");
  await manager.getByRole("combobox", { name: "Tipo" }).first().selectOption("despesa");
  await manager.getByRole("textbox", { name: "Valor em reais" }).fill("2.345,67");
  await manager.getByRole("combobox", { name: "Categoria" }).first().selectOption({ label: "Despesa · Administrativa" });
  await manager.getByRole("textbox", { name: "Descrição opcional" }).fill("Manutenção predial sintética");
  await manager.getByRole("button", { name: "Registrar lançamento" }).click();
  await expect(manager.getByRole("table").first()).toContainText("R$ 2.345,67");
  await manager.getByRole("textbox", { name: "Finalidade da exportação" }).fill("Prestação de contas sintética");
  const [download] = await Promise.all([
    manager.waitForEvent("download"), manager.getByRole("button", { name: "Baixar CSV" }).click(),
  ]);
  const csv = await readFile(await download.path(), "utf8");
  expect(csv).toContain("Lançamento sintético de teste");
  expect(csv).toContain("R$ 123,45");
  expect(csv).not.toContain("Contribuinte");
  await manager.goto(`/area/financeiro?org=${orgA}`);
  await expect(manager.getByText("R$ 123,45").first()).toBeVisible();
  await manager.goto(`/area/financeiro/configuracoes?org=${orgA}`);
  await manager.getByRole("textbox", { name: "Chave Pix" }).fill("igreja-financeira@example.invalid");
  await manager.getByRole("textbox", { name: "Instruções opcionais" }).fill("Contribuição sintética; confirme os dados no banco.");
  await manager.getByRole("checkbox", { name: "Publicar para os membros" }).check();
  await manager.getByRole("button", { name: "Salvar informações" }).click();
  await expect(manager.getByRole("status")).toContainText("Alteração salva e registrada.");
  await expect(manager.getByRole("textbox", { name: "Chave Pix" })).toHaveValue("igreja-financeira@example.invalid");
  await expect(manager.getByRole("checkbox", { name: "Publicar para os membros" })).toBeChecked();
  await member.reload();
  await expect(member.getByText("igreja-financeira@example.invalid")).toBeVisible();
  await expect(member.getByText("Contribuição sintética; confirme os dados no banco.")).toBeVisible();
  await expect(member.getByText("R$ 123,45")).toHaveCount(0);
  await member.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await member.getByRole("button", { name: "Copiar chave Pix" }).click();
  await expect(member.getByRole("status")).toContainText("Chave Pix copiada.");
  expect(await member.evaluate(() => navigator.clipboard.readText())).toBe("igreja-financeira@example.invalid");
  for (const width of [320, 390, 768, 1280]) {
    await member.setViewportSize({ width, height: 900 });
    await manager.setViewportSize({ width, height: 900 });
    expect(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await manager.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  const visualRoutes = [
    ["dashboard", `/area/financeiro?org=${orgA}`, "Visão financeira"],
    ["entries", `/area/financeiro/lancamentos?org=${orgA}`, "Lançamentos"],
    ["categories", `/area/financeiro/categorias?org=${orgA}`, "Categorias financeiras"],
    ["pix", `/area/financeiro/configuracoes?org=${orgA}`, "Contribuições e Pix"],
    ["access", `/area/financeiro/acessos?org=${orgA}`, "Acessos financeiros"],
  ] as const;
  const financeCaptureDir = join(process.cwd(), "px-audit", "finance");
  await mkdir(financeCaptureDir, { recursive: true });
  for (const width of [390, 1280]) {
    await manager.setViewportSize({ width, height: 844 });
    for (const [name, path, title] of visualRoutes) {
      await manager.goto(path);
      await manager.waitForLoadState("networkidle");
      await expect(manager.getByRole("heading", { name: title })).toBeVisible();
      await assertNoHorizontalOverflow(manager, `Gestor ${name} ${width}px`);
      if (width === 390) {
        const nav = manager.getByRole("navigation", { name: "Seções financeiras" });
        expect(await nav.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
        const finalTab = await nav.evaluate(element => {
          element.scrollLeft = element.scrollWidth;
          const container = element.getBoundingClientRect();
          const tab = element.lastElementChild!.getBoundingClientRect();
          return { scrollLeft: element.scrollLeft, containerLeft: container.left, containerRight: container.right,
            tabLeft: tab.left, tabRight: tab.right };
        });
        expect(finalTab.scrollLeft).toBeGreaterThan(0);
        expect(finalTab.tabRight).toBeGreaterThan(finalTab.containerLeft);
        expect(finalTab.tabLeft).toBeLessThan(finalTab.containerRight);
        await nav.evaluate(element => { element.scrollLeft = 0; });
        const clippedControls = await manager.locator(".finance-page button:visible, .finance-page input:visible, .finance-page select:visible, .finance-page textarea:visible")
          .evaluateAll(elements => elements.map(element => ({
            name: (element as HTMLElement).outerHTML.slice(0, 100),
            right: Math.round(element.getBoundingClientRect().right),
            left: Math.round(element.getBoundingClientRect().left),
          })).filter(item => item.left < -1 || item.right > innerWidth + 1));
        expect(clippedControls, `${name} controls outside viewport`).toEqual([]);
        const tableLabel = name === "dashboard" ? "Resumo anual de 2026"
          : name === "entries" ? "Histórico de lançamentos"
            : name === "categories" ? "Categorias da igreja" : null;
        if (tableLabel) {
          await expect(manager.getByText("Deslize horizontalmente para ver todas as colunas.")).toBeVisible();
          const region = manager.getByRole("region", { name: tableLabel });
          const table = await region.evaluate(element => ({ scrollWidth: element.scrollWidth,
            clientWidth: element.clientWidth, tabIndex: (element as HTMLElement).tabIndex }));
          expect(table.scrollWidth, `${tableLabel} must scroll horizontally without losing columns`).toBeGreaterThan(table.clientWidth);
          expect(table.tabIndex).toBe(0);
          await region.scrollIntoViewIfNeeded();
          const finalColumn = await region.evaluate(element => {
            element.scrollLeft = element.scrollWidth;
            const regionBounds = element.getBoundingClientRect();
            const columnBounds = element.querySelector("thead th:last-child")!.getBoundingClientRect();
            return { scrollLeft: element.scrollLeft, maxScrollLeft: element.scrollWidth - element.clientWidth,
              regionLeft: regionBounds.left, regionRight: regionBounds.right,
              columnLeft: columnBounds.left, columnRight: columnBounds.right };
          });
          expect(finalColumn.scrollLeft, `${tableLabel}: ${JSON.stringify(finalColumn)}`).toBeGreaterThan(0);
          expect(finalColumn.columnRight, `${tableLabel}: ${JSON.stringify(finalColumn)}`).toBeGreaterThan(finalColumn.regionLeft);
          expect(finalColumn.columnLeft, `${tableLabel}: ${JSON.stringify(finalColumn)}`).toBeLessThan(finalColumn.regionRight);
          await region.evaluate(element => { element.scrollLeft = 0; });
        }
      }
      await manager.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await capture(manager, info, financeCaptureDir, `finance-${name}-${width}-viewport.png`);
      await capture(manager, info, financeCaptureDir, `finance-${name}-${width}-fullpage.png`, true);
      if (width === 390) {
        await assertFixedBarDoesNotCoverLastContent(manager, ".area-mobile-nav", ".finance-page > :last-child", `Gestor ${name}`);
        await capture(manager, info, financeCaptureDir, `finance-${name}-390-bottom.png`);
      }
    }
    await member.setViewportSize({ width, height: 844 });
    await member.goto(`/comunidade/contribuicoes?org=${orgA}`);
    await member.waitForLoadState("networkidle");
    await expect(member.getByRole("heading", { name: "Contribuições" })).toBeVisible();
    await assertNoHorizontalOverflow(member, `Membro contribuições ${width}px`);
    if (width === 390) {
      const publishedKey = member.getByText("igreja-financeira@example.invalid");
      const keyBox = await publishedKey.boundingBox();
      expect(keyBox?.x).toBeGreaterThanOrEqual(0);
      expect(keyBox ? keyBox.x + keyBox.width : Infinity).toBeLessThanOrEqual(width);
    }
    await capture(member, info, financeCaptureDir, `finance-contributions-${width}-viewport.png`);
    await capture(member, info, financeCaptureDir, `finance-contributions-${width}-fullpage.png`, true);
    if (width === 390) {
      await assertFixedBarDoesNotCoverLastContent(member, ".community-nav-mobile", ".contribution-page > :last-child", "Membro contribuições");
      await capture(member, info, financeCaptureDir, "finance-contributions-390-bottom.png");
    }
  }
  await member.goto(`/comunidade/contribuicoes?org=${orgB}`);
  await expect(member.getByText("igreja-financeira@example.invalid")).toHaveCount(0);
  await member.goto(`/area/financeiro/lancamentos?org=${orgA}`);
  await expect(member.getByText("Lançamento sintético de teste")).toHaveCount(0);
  await member.goto("/platform/finance-recovery", { waitUntil: "domcontentloaded" }).catch(() => undefined);
  // O membro barrado passa por /area e termina em /comunidade; o destino depende do momento da leitura.
  await expect.poll(() => new URL(member.url()).pathname).toMatch(/^\/(area|comunidade)$/);
  await manager.goto(`/area/financeiro/configuracoes?org=${orgA}`);
  await manager.getByRole("checkbox", { name: "Publicar para os membros" }).uncheck();
  await manager.getByRole("button", { name: "Salvar informações" }).click();
  await expect(manager.getByRole("status")).toContainText("Alteração salva e registrada.");
  await expect(manager.getByRole("checkbox", { name: "Publicar para os membros" })).not.toBeChecked();
  await member.goto(`/comunidade/contribuicoes?org=${orgA}`, { waitUntil: "networkidle" });
  await member.reload({ waitUntil: "networkidle" });
  await expect(member.getByRole("heading", { name: "Orientações em breve" })).toBeVisible();
  await manager.close(); await member.close();
});
