import { expect, test, type Page } from "@playwright/test";

// PX 05 · teclado e Perfil por seção (:target/:has) com dados descartáveis. Seções ocultas não recebem foco, Voltar funciona,
// trocar de seção não descarta o que foi digitado (as seções ficam no HTML), a barra continua sendo navegação (links), sem role=tab.
const alpha = "11111111-1111-4111-8111-111111111111";
const password = process.env.E2E_PASSWORD;

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await page.getByLabel("Senha").fill(password!);
  await page.getByRole("button", { name: "Entrar com segurança" }).click();
  await expect(page).toHaveURL(/\/area/);
}

test.describe("PX 05 · teclado autenticado", () => {
  test.skip(!password, "Pilha Supabase descartável não configurada");

  test("Perfil mobile: foco só na seção ativa, Voltar, link profundo e semântica de navegação", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/pessoas?org=${alpha}`);
    const profile = new URL((await page.locator('a[href^="/area/pessoas/"]').first().getAttribute("href"))!, "http://localhost:3000").pathname;
    await page.goto(`${profile}?org=${alpha}`);
    const nav = page.getByRole("navigation", { name: "Seções do perfil" });
    await expect(nav.getByRole("tab")).toHaveCount(0); // âncoras, não abas
    // Percorre o teclado: nenhum elemento focado está dentro de seção oculta.
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const bad = await page.evaluate(() => { const a = document.activeElement; const s = a?.closest(".people-v2-section"); return !!s && getComputedStyle(s).display === "none"; });
      expect(bad).toBe(false);
    }
    // Enter na âncora troca de seção; Voltar retorna à anterior.
    const tarefas = nav.getByRole("link", { name: "Tarefas" });
    await tarefas.focus(); await page.keyboard.press("Enter");
    await expect(page.locator("#tarefas")).toBeVisible();
    await expect(tarefas).toHaveAttribute("aria-current", "location");
    await page.goBack();
    await expect(page.locator("#tarefas")).toBeHidden();
    await expect(page.locator("#visao")).toBeVisible();
    await expect(nav.getByRole("link", { name: "Visão geral" })).toHaveAttribute("aria-current", "location");
    // Texto digitado numa seção sobrevive à troca de seção.
    await page.goto(`${profile}?org=${alpha}#acompanhamento`);
    const field = page.locator("#acompanhamento").locator("textarea, input[type=text]").first();
    if (await field.count()) {
      await field.fill("anotação de teste");
      await nav.getByRole("link", { name: "Tarefas" }).click();
      await nav.getByRole("link", { name: "Acompanhamento" }).click();
      await expect(field).toHaveValue("anotação de teste");
    } else test.info().annotations.push({ type: "nota", description: "Seção Acompanhamento sem campo de texto neste estado" });
  });

  test("Nova pessoa: Enter abre, foco preso no diálogo, Escape fecha e devolve o foco", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/pessoas?org=${alpha}`);
    const opener = page.getByRole("button", { name: "Nova pessoa" });
    await opener.focus(); await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Cadastrar pessoa" });
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 25; i++) { await page.keyboard.press("Tab"); expect(await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true); }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });
});
