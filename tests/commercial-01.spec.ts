import { expect, test } from "@playwright/test";
import { newInviteToken } from "../src/lib/platform/commercial";

// COMMERCIAL LAUNCH 01 · páginas públicas do cadastro e do convite (sem depender de sessão).
test.describe("cadastro autônomo e convite", () => {
  test("cadastro: validações no servidor, sem criar conta nem revelar nada", async ({ page }) => {
    await page.goto("/cadastro");
    await expect(page.getByRole("heading", { level: 1, name: "Criar conta no Salmo23" })).toBeVisible();
    await page.getByRole("textbox", { name: "E-mail" }).fill("novo-visitante@koinon.invalid");
    await page.getByLabel("Senha (mínimo de 10 caracteres)").fill("senha-bem-longa-1");
    await page.getByLabel("Repita a senha").fill("senha-diferente-2");
    await page.getByRole("button", { name: "Criar conta" }).click();
    await expect(page.locator(".field-error")).toContainText("As senhas não conferem");
    await expect(page).toHaveURL(/\/cadastro\?error=mismatch/);
  });

  test("convite: token malformado é recusado sem detalhes; token bem formado pede entrar ou criar conta", async ({ page }) => {
    await page.goto("/convite/curto");
    await expect(page.locator(".field-error")).toContainText("não é válido para esta conta");
    const { token } = newInviteToken();
    await page.goto(`/convite/${token}`);
    await expect(page.getByRole("link", { name: "Entrar" })).toHaveAttribute("href", new RegExp(`/login\\?next=%2Fconvite%2F${token}`));
    await expect(page.getByRole("link", { name: "Criar conta" })).toHaveAttribute("href", new RegExp(`/cadastro\\?next=%2Fconvite%2F${token}`));
    // O segredo do convite não vaza por Referer nem é indexado.
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute("content", "no-referrer");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("a página de convite não aceita nada sem sessão (sem efeito por GET)", async ({ request }) => {
    const { token } = newInviteToken();
    const response = await request.get(`/convite/${token}`);
    expect(response.status()).toBe(200);
    expect(await response.text()).not.toContain("Convite aceito");
  });
});
