// Auth UX regression in the isolated Supabase/Firebase fixture. This does not
// authenticate against a real Google or Firebase project.
import { expect, test } from "@playwright/test";

test("commercial login has one form, a configured Google option, and one error", async ({ page }) => {
  await page.goto("/login");

  await expect(page.getByRole("heading", { name: "Bem-vindo ao Salmo23" })).toBeVisible();
  await expect(page.locator("form")).toHaveCount(1);
  await expect(page.getByLabel("E-mail")).toHaveCount(1);
  await expect(page.getByLabel("Senha", { exact: true })).toHaveCount(1);
  const signIn = page.getByRole("button", { name: "Entrar com segurança", exact: true });
  await expect(signIn).toBeVisible();
  await expect(signIn).toHaveText("Entrar");
  await expect(page.getByRole("button", { name: "Continuar com Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuar com Facebook" })).toHaveCount(0);
  await expect(page.getByText(/piloto/i)).toHaveCount(0);

  const password = page.getByLabel("Senha", { exact: true });
  await page.getByRole("button", { name: "Mostrar" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ocultar" }).click();
  await expect(password).toHaveAttribute("type", "password");

  await page.getByLabel("E-mail").fill("gestor@example.invalid");
  await password.fill("wrong-password");
  await signIn.click();
  await expect(page).toHaveURL(/error=credentials/);
  await expect(page.locator(".auth-card [role=alert]")).toHaveCount(1);
  await expect(page.locator(".auth-card [role=alert]")).toContainText("E-mail ou senha inválidos");
});

test("password recovery uses the same Supabase account flow", async ({ page }) => {
  await page.goto("/recuperar-senha");
  await page.getByLabel("E-mail").fill("gestor@example.invalid");
  await page.getByRole("button", { name: "Enviar link de recuperação" }).click();
  await expect(page).toHaveURL(/sent=1/);
  await expect(page.getByRole("status")).toContainText("enviamos as instruções");
});

test("expired-session and logout warnings render one alert", async ({ page }) => {
  await page.goto("/login?error=expired&warning=global");
  await expect(page.locator(".auth-card [role=alert]")).toHaveCount(1);
  await expect(page.locator(".auth-card [role=alert]")).toContainText("não foi possível encerrar as outras sessões");
});
