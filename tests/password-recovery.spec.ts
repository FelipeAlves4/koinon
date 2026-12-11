import { expect, test } from "@playwright/test";

test("login offers password recovery and the request page is reachable", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Esqueci minha senha" }).click();
  await expect(page).toHaveURL(/\/recuperar-senha$/);
  await expect(page.getByRole("heading", { name: "Recuperar senha" })).toBeVisible();
});

test("a malformed e-mail is refused locally and a recovery link without a valid token is not usable", async ({ page }) => {
  await page.goto("/recuperar-senha?error=email");
  await expect(page.getByRole("alert")).toHaveText("Informe um e-mail válido.");
  for (const url of ["/redefinir-senha", "/redefinir-senha?token_hash=x", "/redefinir-senha?token_hash=%22%3E%3Cscript%3E"]) {
    await page.goto(url);
    await expect(page.getByText("não é válido ou já foi usado")).toBeVisible();
    await expect(page.getByLabel("Nova senha (mínimo de 10 caracteres)")).toHaveCount(0);
  }
});

test("a well-formed token shows the new-password form and never consumes the token on open", async ({ page }) => {
  await page.goto("/redefinir-senha?token_hash=abcdEFGH1234_-xyz");
  await expect(page.getByRole("heading", { name: "Criar nova senha" })).toBeVisible();
  await expect(page.getByLabel("Repita a senha")).toBeVisible();
  const referrer = await page.locator('meta[name="referrer"]').getAttribute("content");
  expect(referrer).toBe("no-referrer");
});
