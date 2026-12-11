import { expect, test } from "@playwright/test";

test("opening the confirmation link only shows a button: the token is not consumed by a scanner", async ({ page }) => {
  await page.goto("/auth/confirm?token_hash=abcdEFGH1234_-xyz&type=signup");
  await expect(page.getByRole("heading", { name: "Confirmar e-mail" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmar e-mail" })).toBeVisible();
  expect(await page.locator('meta[name="referrer"]').getAttribute("content")).toBe("no-referrer");
});

test("a link without a valid token, with a wrong type or after a failed attempt is not usable", async ({ page }) => {
  for (const url of ["/auth/confirm", "/auth/confirm?token_hash=abcdEFGH1234_-xyz", "/auth/confirm?token_hash=abcdEFGH1234_-xyz&type=recovery",
    "/auth/confirm?token_hash=%22%3E%3Cscript%3E&type=signup", "/auth/confirm?token_hash=abcdEFGH1234_-xyz&type=signup&error=link&next=https://evil.example"]) {
    await page.goto(url);
    await expect(page.getByText("não é mais válido")).toBeVisible();
    await expect(page.getByRole("button", { name: "Confirmar e-mail" })).toHaveCount(0);
  }
});
