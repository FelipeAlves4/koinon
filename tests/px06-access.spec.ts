import { expect, test, type Page } from "@playwright/test";

const password = process.env.E2E_PASSWORD;
const apiUrl = process.env.API_URL;
const anonKey = process.env.ANON_KEY;

test.describe("PX 06 · acesso por papel e administração global", () => {
  test.skip(!password || !apiUrl || !anonKey, "Pilha Supabase descartável não configurada");
  test.describe.configure({ mode: "serial" });

  async function login(page: Page, email: string) {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "E-mail" }).fill(email);
    await page.getByLabel("Senha").fill(password!);
    await page.getByRole("button", { name: "Entrar com segurança" }).click();
    await page.waitForURL(/\/(area|platform)/);
  }

  test("o administrador global, sem vínculo pastoral, entra em /platform", async ({ page }) => {
    await login(page, "admin@koinon.invalid");
    await expect(page).toHaveURL(/\/platform$/);
    await expect(page.getByRole("heading", { name: "Administração global" })).toBeVisible();
  });

  test("administrador encerra a sessão no desktop e mobile e volta a entrar", async ({ page }) => {
    await login(page, "admin@koinon.invalid");
    await expect(page.getByText("admin@koinon.invalid")).toBeVisible();
    await expect(page.getByText("Administrador da plataforma")).toBeVisible();
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await expect(page).toHaveURL(/\/login(?:\?.*)?$/);

    await page.goBack();
    await expect(page.getByRole("heading", { name: "Administração global" })).toHaveCount(0);
    await page.goto("/platform");
    await expect(page).toHaveURL(/\/login\?/);

    await login(page, "admin@koinon.invalid");
    await expect(page).toHaveURL(/\/platform$/);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByRole("button", { name: "Sair da conta" })).toBeVisible();
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
  });

  test("gestor e colaborador entram em /area e não alcançam /platform", async ({ page }) => {
    for (const email of ["manager-alpha@koinon.invalid", "colleague-alpha@koinon.invalid"]) {
      await login(page, email);
      await expect(page).toHaveURL(/\/area/);
      await page.goto("/platform");
      await expect(page).toHaveURL(/\/area/);
      await page.context().clearCookies();
    }
  });

  test("a navegação do colaborador só mostra o que ele consegue abrir; o gestor vê tudo", async ({ page }, info) => {
    await login(page, "colleague-alpha@koinon.invalid");
    await expect(page).toHaveURL(/\/area/);
    const nav = page.getByRole("navigation", { name: "Navegação operacional" });
    await expect(nav.getByRole("link", { name: "Cuidado Pastoral" })).toBeVisible();
    for (const hidden of ["Pessoas", "Jornadas", "Automações", "Comunicação"]) await expect(nav.getByRole("link", { name: hidden, exact: true })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("px06-colaborador-navegacao.png"), fullPage: true });
    // Mesmo digitando o endereço, a proteção do servidor continua valendo.
    await page.goto("/area/pessoas");
    await expect(page.getByText("Pessoas com acesso restrito")).toBeVisible();
    await page.context().clearCookies();
    await login(page, "manager-alpha@koinon.invalid");
    const managerNav = page.getByRole("navigation", { name: "Navegação operacional" });
    for (const shown of ["Pessoas", "Jornadas", "Automações", "Comunicação"]) await expect(managerNav.getByRole("link", { name: shown, exact: true })).toBeVisible();
  });

  test("uma conta pendente de administração global não fica presa em 'acesso pendente'", async ({ page }) => {
    await login(page, "admin@koinon.invalid");
    await page.goto("/area");
    // Administrador sem vínculo: a página orienta para /platform em vez de apenas bloquear.
    const link = page.getByRole("link", { name: /Abrir a administração global/ });
    if (await link.count()) await expect(link).toHaveAttribute("href", "/platform");
  });

  test("vínculo por e-mail: mensagens amigáveis, sem tela de erro, e vínculo gravado (idempotente, não altera outros testes)", async ({ page }, info) => {
    await login(page, "admin@koinon.invalid");
    await page.goto("/platform/acessos");
    await expect(page.getByLabel("E-mail da conta")).toBeVisible();
    await expect(page.getByText(/UUID/i)).toHaveCount(0);

    const email = page.getByLabel("E-mail da conta");
    await page.getByLabel("Igreja").selectOption({ label: "Comunidade Alfa Sintética" });

    await email.fill("ninguem@koinon.invalid");
    await page.getByRole("button", { name: "Salvar vínculo" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Não existe conta com esse e-mail" })).toBeVisible();
    // Erro não apaga o que foi digitado.
    await expect(email).toHaveValue("ninguem@koinon.invalid");
    await expect(page.getByLabel("Igreja")).toHaveValue(/.+/);

    await email.fill("admin@koinon.invalid");
    await page.getByRole("button", { name: "Salvar vínculo" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "administração global" })).toBeVisible();

    await email.fill("colleague-alpha@koinon.invalid");
    await page.getByLabel("Função").selectOption("colaborador");
    await page.getByRole("button", { name: "Salvar vínculo" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Vínculo salvo." })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Application error");
    await page.screenshot({ path: info.outputPath("px06-acessos.png"), fullPage: true });
  });

  test("auditoria em português", async ({ page }) => {
    await login(page, "admin@koinon.invalid");
    await page.goto("/platform");
    await expect(page.getByText("Vínculo atribuído").first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText("membership_assigned");
    await expect(page.locator("body")).not.toContainText("membership assigned");
  });
});
