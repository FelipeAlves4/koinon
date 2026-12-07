import { expect, test, type Page } from "@playwright/test";

const alpha = "11111111-1111-4111-8111-111111111111";
const beta = "22222222-2222-4222-8222-222222222222";
const password = process.env.E2E_PASSWORD;
const apiUrl = process.env.API_URL;
const anonKey = process.env.ANON_KEY;

test.describe("Fase 03B.3 autenticada com dados sintéticos", () => {
  test.skip(!password || !apiUrl || !anonKey, "Pilha Supabase descartável não configurada");
  test.describe.configure({ mode: "serial" });

  async function login(page: Page, email: string, expectWorkspace = true) {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "E-mail" }).fill(email);
    await page.getByLabel("Senha").fill(password!);
    await page.getByRole("button", { name: "Entrar com segurança" }).click();
    await expect(page).toHaveURL(/\/area/);
    if (expectWorkspace) await expect(page.locator(".area-user-copy small")).toHaveText(email);
  }

  async function token(email: string): Promise<string> {
    const response = await fetch(`${apiUrl}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: anonKey!, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    expect(response.ok).toBe(true);
    const payload = await response.json() as { access_token: string };
    return payload.access_token;
  }

  test("Connect usa as quatro ferramentas e recupera a conversa", async ({ page }, info) => {
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/conectividade?org=${alpha}`);
    await expect(page.getByRole("heading", { name: "Conectividade", level: 1 })).toBeVisible();
    await expect(page.locator(".area-header-context strong")).toHaveText("Comunidade Alfa Sintética");
    const input = page.getByPlaceholder("Cadastre Maria Silva como visitante");
    await expect(input).toBeEnabled();
    for (const [question, answer] of [
      ["Quantos visitantes recebemos neste mês?", "2 visitantes"],
      ["Quantos acompanhamentos estão pendentes?", "1 acompanhamento"],
      ["Quais são as tarefas atrasadas?", "1 tarefa"],
      ["Como estão os indicadores da igreja?", "2 pessoas"],
    ]) {
      await input.fill(question);
      await page.getByRole("button", { name: "Enviar" }).click();
      await expect(page.locator(".connect-bubble.assistant").last()).toContainText(answer);
    }
    await page.screenshot({ path: info.outputPath("connect-desktop.png"), fullPage: true });
    await page.reload();
    await expect(page.locator(".connect-bubble.user")).toHaveCount(4);
    await expect(page.locator(".connect-bubble.assistant").last()).toContainText("2 pessoas");
    await page.goto(`/area/conectividade?org=${beta}`);
    await expect(page.getByRole("heading", { name: "Conectividade", level: 1 })).toBeVisible();
    await expect(page.locator(".area-header-context strong")).toHaveText("Comunidade Beta Sintética");
    await expect(page.getByText("Recuperando conversa...")).toBeHidden();
    await expect(page.getByRole("button", { name: "Enviar" })).toBeEnabled();
    await expect(page.locator(".connect-bubble.user")).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: info.outputPath("connect-mobile.png"), fullPage: true });
    await expect.poll(() => page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("JWT inválido, outra organização e colaborador são recusados", async ({ request }) => {
    const path = `http://127.0.0.1:8000/api/v1/connect/organizations/${alpha}/ai`;
    const body = { message: "Quantos visitantes recebemos neste mês?", history: [] };
    const invalid = await request.post(path, {
      data: body, headers: { Authorization: "Bearer invalid-synthetic-token" },
    });
    expect(invalid.status()).toBe(401);
    const managerBeta = await token("manager-beta@koinon.invalid");
    const crossTenant = await request.post(path, {
      data: body, headers: { Authorization: `Bearer ${managerBeta}` },
    });
    expect(crossTenant.status()).toBe(403);
    const collaborator = await token("colleague-alpha@koinon.invalid");
    const forbidden = await request.post(path, {
      data: body, headers: { Authorization: `Bearer ${collaborator}` },
    });
    expect(forbidden.status()).toBe(403);
  });

  test("central mostra somente tarefas autorizadas e encerra a sessão", async ({ page }, info) => {
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area?org=${alpha}`);
    await expect(page.getByRole("heading", { name: "Visão geral", level: 1 })).toBeVisible();
    await expect(page.locator(".area-header-context strong")).toHaveText("Comunidade Alfa Sintética");
    await expect(page.getByRole("heading", { name: "Minhas prioridades" })).toBeVisible();
    await expect(page.locator(".work-panel-priorities")).toContainText("Acompanhamento sintético Alfa");
    await expect(page.locator(".work-metric", { hasText: "Tarefas atrasadas" })).toContainText("1");
    await expect(page.getByText("Acompanhamento sintético Beta")).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Ações rápidas" }).getByRole("link", { name: "Connect" })).toBeVisible();

    for (const viewport of [
      { name: "desktop", width: 1920, height: 1080 },
      { name: "notebook", width: 1366, height: 768 },
      { name: "tablet", width: 768, height: 1024 },
      { name: "mobile", width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(`operational-dashboard-${viewport.name}.png`) });
    }

    await page.goto(`/area?org=${beta}`);
    await expect(page.locator(".area-header-context strong")).toHaveText("Comunidade Beta Sintética");
    await expect(page.locator(".work-panel[aria-label='Fila de tarefas']")).toContainText("Acompanhamento sintético Beta");
    await expect(page.getByText("Acompanhamento sintético Alfa")).toHaveCount(0);
    await expect(page.getByText("Sem tarefas atribuídas")).toBeVisible();

    await page.getByRole("button", { name: "Abrir navegação" }).click();
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/area");
    await expect(page).toHaveURL(/\/login/);
  });

  test("gestor de outra organização e colaborador não veem tarefas da Alfa", async ({ page }) => {
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area?org=${alpha}`);
    await expect(page.locator(".area-header-context strong")).toHaveText("Comunidade Beta Sintética");
    await expect(page.getByText("Acompanhamento sintético Alfa")).toHaveCount(0);
    await expect(page.locator(".work-panel-priorities")).toContainText("Acompanhamento sintético Beta");

    await page.context().clearCookies();
    await login(page, "colleague-alpha@koinon.invalid");
    await page.goto(`/area?org=${alpha}`);
    await expect(page.getByText("Dados operacionais restritos")).toBeVisible();
    await expect(page.getByText("Acompanhamento sintético Alfa")).toHaveCount(0);
    await expect(page.locator(".work-metric")).toHaveCount(0);
  });

  test("Intelligence consulta telemetria persistida e filtros", async ({ page }, info) => {
    await login(page, "admin@koinon.invalid", false);
    await page.goto("/platform/intelligence");
    await expect(page.getByRole("heading", { name: "Uso de IA" })).toBeVisible();
    await expect(page.locator(".intelligence-kpis article").filter({
      hasText: "Requisições",
    })).toContainText("4");
    await expect(page.getByRole("row", { name: /Comunidade Alfa Sintética/ })).toBeVisible();
    await page.screenshot({ path: info.outputPath("intelligence-desktop.png"), fullPage: true });
    await page.locator('select[name="organization"]').selectOption(alpha);
    await page.getByLabel("Provedor").fill("mock");
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page.locator(".intelligence-kpis article").filter({
      hasText: "Requisições",
    })).toContainText("4");
    await page.getByLabel("Provedor").fill("inexistente");
    await page.getByRole("button", { name: "Aplicar filtros" }).click();
    await expect(page.getByText("Nenhum uso de IA registrado no período e filtros selecionados."))
      .toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: info.outputPath("intelligence-mobile.png"), fullPage: true });
    await expect.poll(() => page.evaluate(() =>
      document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
