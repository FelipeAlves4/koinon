import { test, expect } from "@playwright/test";

test.describe("central de acesso na raiz", () => {
  test("mostra os três caminhos e os destinos existentes", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Como você quer entrar?" })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Caminhos de acesso" });
    await expect(nav.getByRole("link")).toHaveCount(3);
    await expect(nav.getByRole("link", { name: /Acessar minha comunidade/ })).toHaveAttribute("href", "/login?next=%2Fcomunidade");
    await expect(nav.getByRole("link", { name: /Acessar minha igreja/ })).toHaveAttribute("href", "/login");
    await expect(nav.getByRole("link", { name: /Conhecer o Salmo23/ })).toHaveAttribute("href", "/igrejas");
  });

  test("os dois acessos levam ao login existente e a comunidade pede só o destino", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /Acessar minha comunidade/ }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Fcomunidade/);
    await expect(page.getByRole("heading", { name: "Bem-vindo ao Salmo23" })).toBeVisible();
    await page.goto("/");
    await page.getByRole("link", { name: /Acessar minha igreja/ }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("conhecer o Salmo23 abre a landing comercial em /igrejas", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /Conhecer o Salmo23/ }).click();
    await expect(page).toHaveURL(/\/igrejas$/);
    await expect(page.getByRole("heading", { name: /cuidar de pessoas/ })).toBeVisible();
  });

  test("tráfego de campanha na raiz segue para /igrejas com todos os parâmetros", async ({ page }) => {
    await page.goto("/?utm_source=instagram&utm_campaign=natal&fbclid=abc");
    await expect(page).toHaveURL(/\/igrejas\?utm_source=instagram&utm_campaign=natal&fbclid=abc$/);
  });

  test("a landing mantém título, descrição e canonical", async ({ page }) => {
    await page.goto("/igrejas");
    await expect(page).toHaveTitle("Salmo23 — Tecnologia que conecta vidas");
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /conectar pessoas, organizar sua comunidade/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/igrejas$/);
  });

  test("os botões de contato da landing abrem o WhatsApp comercial", async ({ page }) => {
    await page.goto("/igrejas");
    for (const name of [/Agendar uma apresentação/, /Quero conhecer o Salmo23/]) {
      await expect(page.getByRole("link", { name })).toHaveAttribute("href", /^https:\/\/wa\.me\/5514998598589\?text=/);
    }
  });

  for (const width of [360, 390, 768, 1024, 1440]) {
    test(`sem rolagem lateral, fontes carregadas e alvos de 44 px a ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: width >= 1024 ? 900 : 844 });
      await page.goto("/");
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const loaded = await page.evaluate(() => [...document.fonts].filter(font => font.status === "loaded").map(font => font.family));
      expect(loaded.join(" ")).toMatch(/Fraunces/);
      expect(loaded.join(" ")).toMatch(/Geist/);
      for (const link of await page.locator(".hub-path").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    });
  }
});
