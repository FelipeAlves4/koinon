import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const evidenceDir = join(process.cwd(), "docs", "evidence", "product-evolution-03");
const viewports = [
  { name: "desktop", width: 1920, height: 1080 },
  { name: "notebook", width: 1366, height: 768 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 },
];

function luminance(color: string) {
  const [r, g, b] = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(value => {
    const channel = value / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b;
}
function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}

test("dashboard sintético em quatro tamanhos e estados reais de interface", async ({ page }) => {
  mkdirSync(evidenceDir, { recursive: true });
  for (const viewport of viewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/visual-test/dashboard");
    await expect(page.getByRole("heading", { name: /^(Bom dia|Boa tarde|Boa noite)!$/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Quem precisa de você hoje" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Minhas prioridades" })).toBeVisible();
    await expect(page.getByText("Retornar contato de exemplo").first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Connect" })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: join(evidenceDir, `dashboard-${viewport.name}.png`) });
  }
  await page.goto("/visual-test/dashboard?state=empty");
  await expect(page.getByRole("heading", { name: "Tudo em paz por aqui" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Primeiros passos" })).toBeVisible();
  await expect(page.locator(".work-metric")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Minhas prioridades" })).toHaveCount(0);
  await page.screenshot({ path: join(evidenceDir, "dashboard-empty-mobile.png") });
  await page.goto("/visual-test/dashboard?state=error");
  await expect(page.getByRole("alert")).toContainText("Parte dos indicadores está indisponível");
  await page.screenshot({ path: join(evidenceDir, "dashboard-error-mobile.png") });
  await page.goto("/visual-test/dashboard?state=restricted");
  await expect(page.getByText("Dados operacionais restritos")).toBeVisible();
  await expect(page.getByText("Retornar contato de exemplo")).toHaveCount(0);
});

test("teclado, reflow a 320px, zoom CSS 200% e pares de contraste", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/visual-test/dashboard");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Ir para o conteúdo" })).toBeFocused();
  await expect.poll(() => page.getByRole("link", { name: "Ir para o conteúdo" }).evaluate(element => getComputedStyle(element).outlineWidth)).not.toBe("0px");
  await page.screenshot({ path: join(evidenceDir, "dashboard-320-focus.png") });

  const pairs = await page.evaluate(() => {
    const metric = document.querySelector(".work-metric-top > span:first-child")!;
    const card = document.querySelector(".work-metric")!;
    const badge = document.querySelector(".work-priority-alta")!;
    return [
      [getComputedStyle(metric).color, getComputedStyle(card).backgroundColor],
      [getComputedStyle(badge).color, getComputedStyle(badge).backgroundColor],
    ];
  });
  for (const [text, background] of pairs) expect(contrast(text, background)).toBeGreaterThanOrEqual(4.5);

  await page.setViewportSize({ width: 640, height: 800 });
  await page.evaluate(() => { document.documentElement.style.zoom = "200%"; });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: join(evidenceDir, "dashboard-zoom-200.png") });
});
