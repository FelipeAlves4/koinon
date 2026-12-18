import { expect, test } from "@playwright/test";
import { runAxe } from "./support/axe";

const routes = ["dashboard", "pessoas", "cuidado", "jornadas", "automacoes", "comunicacao"] as const;

test.describe("Gestor · regressão transversal (fixtures sintéticas)", () => {
  for (const width of [390, 1440]) {
    for (const route of routes) {
      test(`${route} · ${width}px · reflow, movimento reduzido e axe`, async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto(`/visual-test/${route}`);
        await expect(page.locator(".area-shell")).toBeVisible();
        if (route === "comunicacao") await expect(page.getByRole("heading", { name: "Conexão de WhatsApp" })).toBeVisible();
        await page.evaluate(() => document.fonts.ready);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        expect(await runAxe(page)).toEqual([]);
        const longAnimations = await page.evaluate(() => document.getAnimations().filter(animation =>
          animation.playState === "running" && Number(animation.effect?.getComputedTiming().activeDuration) > 1000
        ).length);
        expect(longAnimations).toBe(0);
        expect(errors).toEqual([]);
      });
    }
  }

  test("A navegação mantém a conta acessível em janela baixa", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 480 });
    await page.goto("/visual-test/pessoas");
    const sidebar = page.getByRole("complementary", { name: "Barra lateral" });
    const account = sidebar.locator(".area-user-menu summary");
    await expect(account).toBeInViewport();
    await account.click();
    await expect(sidebar.getByRole("button", { name: "Reiniciar tutorial" })).toBeVisible();
  });

  test("Pessoas: cadastro por teclado e estados distintos (sem submissão)", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto("/visual-test/pessoas");
    const opener = page.getByRole("button", { name: "Nova pessoa" });
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(opener).toBeFocused();
    await page.goto("/visual-test/pessoas?state=empty");
    await expect(page.getByRole("heading", { name: "Sua comunidade começa aqui" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cadastrar a primeira pessoa" })).toBeVisible();
    await page.goto("/visual-test/pessoas?state=unavailable");
    await expect(page.getByText("Indisponível", { exact: true })).toHaveCount(4);
  });
});
