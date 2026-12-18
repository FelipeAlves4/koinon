import { expect, test, type Page } from "@playwright/test";
import { clearSession } from "./support-consent";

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
    await expect(page).toHaveURL(expectWorkspace ? /\/area/ : /\/(area|platform)/);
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

    await page.getByRole("button", { name: "Mais" }).click();
    await page.getByRole("button", { name: "Sair deste dispositivo" }).click();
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

    await clearSession(page);
    await login(page, "colleague-alpha@koinon.invalid");
    await page.goto(`/area?org=${alpha}`);
    await expect(page.getByText("Dados operacionais restritos")).toBeVisible();
    await expect(page.getByText("Acompanhamento sintético Alfa")).toHaveCount(0);
    await expect(page.locator(".work-metric")).toHaveCount(0);
  });

  test("Pessoas usa filtros, ordenação e paginação no servidor", async ({ page }, info) => {
    const hydrationWarnings: string[] = [];
    page.on("console", message => { if (message.type() === "error" && message.text().includes("hydrated")) hydrationWarnings.push(message.text()); });
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/pessoas?org=${beta}&sort=name-asc`);
    await expect(page.getByRole("heading", { name: "Lista de pessoas" })).toBeVisible();
    await expect(page.getByText("Mostrando 1–10 de 13 registros.")).toBeVisible();
    await expect(page.locator(".people-v2-table tbody tr")).toHaveCount(10);
    await page.getByRole("link", { name: "Próxima" }).click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page.locator(".people-v2-table tbody tr")).toHaveCount(3);
    await expect(page.getByText("Mostrando 11–13 de 13 registros.")).toBeVisible();
    await page.getByRole("searchbox", { name: "Buscar por nome" }).fill("Membro Beta 11");
    await page.getByRole("combobox", { name: "Situação" }).selectOption("membro");
    await page.getByRole("combobox", { name: "Congregação" }).selectOption("32222222-2222-4222-8222-222222222222");
    await page.getByRole("button", { name: "Aplicar" }).click();
    await expect(page.locator(".people-v2-table tbody tr")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Membro Beta 11" })).toBeVisible();
    await expect(page).toHaveURL(/q=Membro\+Beta\+11/);
    await page.screenshot({ path: info.outputPath("people-filtered.png"), caret: "initial" });
    await page.getByRole("searchbox", { name: "Buscar por nome" }).fill("Pessoa inexistente");
    await page.getByRole("button", { name: "Aplicar" }).click();
    await expect(page.getByRole("heading", { name: "Ninguém encontrado" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("people-empty.png"), caret: "initial" });
    await page.getByRole("link", { name: "Limpar filtros" }).first().click();
    await expect(page.locator(".people-v2-table tbody tr")).toHaveCount(10);
    await expect(page.getByRole("combobox", { name: "Situação" })).toHaveValue("all");
    await expect(page.getByRole("combobox", { name: "Ordenar" })).toHaveValue("recent");
    for (const viewport of [
      { name: "desktop", width: 1920, height: 1080 }, { name: "notebook", width: 1366, height: 768 },
      { name: "tablet", width: 768, height: 1024 }, { name: "mobile", width: 390, height: 844 },
      { name: "reflow", width: 320, height: 700 },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: info.outputPath(`people-list-${viewport.name}.png`), caret: "initial" });
      if (viewport.name === "desktop") await page.screenshot({ path: info.outputPath("people-list-full.png"), fullPage: true, caret: "initial" });
    }
    expect(hydrationWarnings).toEqual([]);
  });

  test("Pessoas cadastra, edita, integra Cuidado e controla consentimento e arquivo", async ({ page }, info) => {
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/pessoas?org=${beta}`);
    await page.getByRole("button", { name: "Nova pessoa" }).click();
    const form = page.getByRole("dialog", { name: "Cadastrar pessoa" });
    await expect(form).toBeVisible();
    await expect.poll(() => page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(form).toBeHidden();
    await expect(page.getByRole("button", { name: "Nova pessoa" })).toBeFocused();
    await page.getByRole("button", { name: "Nova pessoa" }).click();
    await page.screenshot({ path: info.outputPath("people-create.png"), caret: "initial" });
    await form.getByRole("textbox", { name: /Nome/ }).fill("Pessoa Sintética Beta 14");
    await form.getByRole("textbox", { name: "E-mail opcional" }).fill("pessoa.beta14@koinon.invalid");
    await form.getByRole("button", { name: "Cadastrar pessoa" }).click();
    await expect(page.locator(".people-v2-confirmation")).toContainText("Pessoa cadastrada com sucesso.");
    await expect(page.getByRole("heading", { name: "Pessoa Sintética Beta 14" })).toBeVisible();
    await page.getByRole("button", { name: "Editar cadastro" }).click();
    const edit = page.getByRole("dialog", { name: "Editar cadastro" });
    await edit.getByRole("textbox", { name: /Nome/ }).fill("Pessoa Sintética Beta Editada");
    await edit.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByRole("heading", { name: "Pessoa Sintética Beta Editada" })).toBeVisible();
    await page.getByRole("button", { name: "Criar próxima ação" }).click();
    const task = page.getByRole("dialog", { name: "Criar próxima ação" });
    await task.getByRole("textbox", { name: "Próxima ação" }).fill("Ligar para pessoa sintética");
    await task.getByRole("button", { name: "Criar ação" }).click();
    await expect(page.getByRole("heading", { name: "Tarefas" }).locator("..")).toContainText("Ligar para pessoa sintética");
    await page.locator("#consentimentos").getByRole("button", { name: "Autorizar" }).first().click();
    await expect(page.locator("#consentimentos")).toContainText("Autorizado");
    for (const viewport of [
      { name: "desktop", width: 1920, height: 1080 }, { name: "notebook", width: 1366, height: 768 },
      { name: "tablet", width: 768, height: 1024 }, { name: "mobile", width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: info.outputPath(`people-profile-${viewport.name}.png`), caret: "initial" });
      if (viewport.name === "desktop") await page.screenshot({ path: info.outputPath("people-profile-full.png"), fullPage: true, caret: "initial" });
    }
    await page.getByRole("button", { name: "Arquivar", exact: true }).click();
    await page.getByRole("dialog", { name: "Arquivar pessoa" }).getByRole("button", { name: "Confirmar arquivamento" }).click();
    await expect(page.getByText("Arquivada").first()).toBeVisible();
    await page.getByRole("button", { name: "Reativar", exact: true }).click();
    await page.getByRole("dialog", { name: "Reativar pessoa" }).getByRole("button", { name: "Confirmar reativação" }).click();
    await expect(page.getByText("Visitante").first()).toBeVisible();
    await page.goto(`/area/pessoas?org=${beta}`);
    await page.getByRole("button", { name: "Nova pessoa" }).click();
    const duplicate = page.getByRole("dialog", { name: "Cadastrar pessoa" });
    await duplicate.getByRole("textbox", { name: /Nome/ }).fill("Outra Pessoa Sintética");
    await duplicate.getByRole("textbox", { name: "E-mail opcional" }).fill("pessoa.beta14@koinon.invalid");
    await duplicate.getByRole("button", { name: "Cadastrar pessoa" }).click();
    await expect(duplicate.getByText("Possível cadastro existente")).toBeVisible();
  });

  test("Pessoas bloqueia enumeração e perfil entre organizações", async ({ page }, info) => {
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/pessoas?org=${alpha}&q=Visitante`);
    await expect(page.locator(".area-header-context strong")).toHaveText("Comunidade Beta Sintética");
    await expect(page.getByText("Visitante Alfa Um")).toHaveCount(0);
    await page.goto(`/area/pessoas/41111111-1111-4111-8111-111111111111?org=${beta}`);
    await expect(page.locator(".people-v2-profile")).toHaveCount(0);
    await expect(page.getByText("Visitante Alfa Um")).toHaveCount(0);
    await expect(page.locator('meta[name="robots"][content="noindex"]').first()).toBeAttached();
    await clearSession(page);
    await login(page, "colleague-alpha@koinon.invalid");
    await page.goto(`/area/pessoas?org=${alpha}`);
    await expect(page.getByText("Pessoas com acesso restrito")).toBeVisible();
    await page.screenshot({ path: info.outputPath("people-restricted.png"), caret: "initial" });
    await page.goto(`/area/pessoas/41111111-1111-4111-8111-111111111111?org=${alpha}`);
    await expect(page.getByText("Perfil com acesso restrito")).toBeVisible();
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

  test("Jornadas: modelo, publicação, entrada, Cuidado, Dashboard e isolamento", async ({ page }, info) => {
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/jornadas?org=${beta}`);
    await page.getByRole("link", { name: "Revisar modelo Novos visitantes" }).click();
    await expect(page.getByRole("heading", { name: "Nova jornada" })).toBeVisible();
    await page.getByRole("textbox", { name: "Nome da jornada" }).fill("Acolhimento Beta");
    await page.getByRole("button", { name: "Salvar rascunho" }).click();
    await expect(page.getByText("Rascunho salvo.")).toBeVisible();
    await page.getByRole("button", { name: "Publicar" }).click();
    await page.getByRole("button", { name: "Confirmar publicação" }).click();
    await expect(page.getByText("Versão 1 publicada.").first()).toBeVisible();
    await page.screenshot({ path: info.outputPath("journeys-editor.png"), fullPage: true });
    const editorUrl = new URL(page.url());
    const definitionId = editorUrl.searchParams.get("id");
    expect(definitionId).toBeTruthy();

    await page.goto(`/area/cuidado?org=${beta}`);
    const section = page.getByRole("region", { name: "Jornadas personalizadas" });
    // Só no celular o formulário fica atrás deste botão; no desktop ele já está aberto.
    await expect(section.getByRole("button", { name: "Inserir na jornada" }).or(section.getByRole("button", { name: "Inserir pessoa" })).first()).toBeVisible();
    if (await section.getByRole("button", { name: "Inserir pessoa" }).isVisible()) await section.getByRole("button", { name: "Inserir pessoa" }).click();
    await section.getByRole("combobox", { name: "Pessoa" }).selectOption("42222222-2222-4222-8222-222222222222");
    await section.getByRole("combobox", { name: "Jornada", exact: true }).selectOption({ label: "Acolhimento Beta (v1)" });
    await section.getByRole("button", { name: "Inserir na jornada" }).click();
    await expect(section.getByText("Etapa 1 de 4: Agradecer a visita")).toBeVisible();
    await section.getByRole("button", { name: "Concluir etapa de Visitante Beta Um" }).click();
    await expect(section.getByText("Etapa 2 de 4: Convidar para o próximo encontro")).toBeVisible();
    await page.screenshot({ path: info.outputPath("journeys-care.png"), fullPage: true });

    await page.goto(`/area?org=${beta}`);
    await expect(page.getByText("Acolhimento Beta: Convidar para o próximo encontro", { exact: false })).toBeVisible();
    await page.goto(`/area/pessoas/42222222-2222-4222-8222-222222222222?org=${beta}`);
    await expect(page.locator("#jornadas")).toContainText("Etapa 2 de 4");
    await expect(page.locator("#acompanhamento")).toContainText("Contato pendente");
    await page.screenshot({ path: info.outputPath("journeys-profile.png"), fullPage: true });

    await clearSession(page);
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/jornadas/editor?org=${alpha}&id=${definitionId}`);
    await expect(page.getByText("Jornada não encontrada")).toBeVisible();
    await clearSession(page);
    await login(page, "colleague-alpha@koinon.invalid");
    await page.goto(`/area/jornadas?org=${beta}`);
    await expect(page.getByText("Jornadas com acesso restrito")).toBeVisible();
    await expect(page.getByText("Acolhimento Beta")).toHaveCount(0);
  });

  test("Cuidado: o responsável é escolhido pelo nome e fica gravado", async ({ page }) => {
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/cuidado?org=${beta}`);
    // Custom journeys are the main view now; the legacy board is one explicit choice away.
    await page.getByRole("button", { name: "Etapas de integração" }).click();
    const board = page.getByRole("region", { name: "Kanban de integração" });
    const card = board.getByRole("article").filter({ hasText: "Visitante Beta Um" });
    const owner = card.getByRole("combobox", { name: "Responsável por Visitante Beta Um" });
    await owner.selectOption({ label: "manager-alpha@koinon.invalid" });
    await card.getByRole("button", { name: "Atribuir" }).click();
    await expect(card.locator("dd").first()).toHaveText("manager-alpha@koinon.invalid");
    await page.reload();
    await expect(card.locator("dd").first()).toHaveText("manager-alpha@koinon.invalid");
    // Only members of the active organization are offered.
    await expect(owner.getByRole("option")).toHaveText(["Escolha o responsável", "manager-alpha@koinon.invalid", "manager-beta@koinon.invalid"]);
    await expect(page.getByText("UUID")).toHaveCount(0);
  });

  // Runs after the journeys test, which publishes "Acolhimento Beta".
  test("Links de cadastro: publicação, envio público, Pessoas e Care", async ({ page }, info) => {
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/pessoas?org=${beta}`);
    await page.getByRole("button", { name: "Links de cadastro" }).click();
    const dialog = page.getByRole("dialog", { name: "Links de cadastro" });
    await dialog.getByRole("button", { name: "Novo link" }).click();
    const editor = page.getByRole("dialog", { name: "Novo link" });
    await editor.getByRole("textbox", { name: "Título", exact: true }).fill("Visitantes Beta");
    await editor.getByRole("combobox", { name: "Vínculo com jornada" }).selectOption("auto");
    await editor.getByRole("combobox", { name: "Jornada publicada" }).selectOption({ label: "Acolhimento Beta" });
    await editor.getByRole("button", { name: "Salvar e publicar" }).click();
    await expect(dialog.getByText("Link publicado.")).toBeVisible();
    const address = (await dialog.locator(".signup-url").first().innerText()).trim();
    expect(address).toMatch(/\/f\/[A-Za-z0-9_-]{22}$/);
    await page.screenshot({ path: info.outputPath("signup-panel.png") });

    await clearSession(page);
    await page.goto(address);
    await expect(page.getByRole("heading", { level: 1, name: "Visitantes Beta" })).toBeVisible();
    await page.getByRole("textbox", { name: "Nome completo" }).fill("Cadastro Publico Sintetico");
    await page.getByRole("textbox", { name: "WhatsApp com DDD" }).fill("(11) 90000-0042");
    await page.getByRole("button", { name: "Enviar" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Recebemos seu cadastro" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("signup-public.png"), fullPage: true });

    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/cuidado?org=${beta}`);
    await expect(page.getByRole("region", { name: "Jornadas personalizadas" })).toContainText("Cadastro Publico Sintetico");
    await page.goto(`/area/pessoas?org=${beta}&q=Cadastro+Publico`);
    await expect(page.getByRole("link", { name: /Cadastro Publico Sintetico/ }).first()).toBeVisible();
    await page.getByRole("button", { name: "Links de cadastro" }).click();
    await expect(dialog.getByText("1 envio aceito")).toBeVisible();
    await dialog.getByRole("button", { name: "Desativar: Visitantes Beta" }).click();
    await expect(dialog.getByText("Link desativado.")).toBeVisible();
    await clearSession(page);
    await page.goto(address);
    await expect(page.getByRole("heading", { name: "Formulário indisponível" })).toBeVisible();
  });

  // Runs last: the public signup above left a person on step 1 of "Acolhimento Beta".
  test("Quadro da jornada: persiste, recusa etapa repetida e isola organizações", async ({ page, context, request }, info) => {
    await login(page, "manager-beta@koinon.invalid");
    const open = async (target: Page) => {
      await target.goto(`/area/cuidado?org=${beta}`);
      const section = target.getByRole("region", { name: "Jornadas personalizadas" });
      await section.getByRole("button", { name: "Quadro" }).click();
      await section.getByRole("combobox", { name: "Jornada exibida" }).selectOption({ label: "Acolhimento Beta · versão 1" });
      return section.locator(".journey-column");
    };
    const columns = await open(page);
    await expect(columns).toHaveCount(4);
    const person = "Cadastro Publico Sintetico";
    await expect(columns.nth(0)).toContainText(person);

    const staleTab = await context.newPage();
    const staleColumns = await open(staleTab);
    const complete = (target: Page) => target.getByRole("button", { name: `Concluir etapa de ${person}` }).click();
    await complete(page);
    await expect(columns.nth(1)).toContainText(person);
    await complete(staleTab);
    await expect(staleTab.getByRole("alert").filter({ hasText: "já tinha sido concluída" })).toBeVisible();
    await expect(staleColumns.nth(1)).toContainText(person);
    await staleTab.close();

    const reloaded = await open(page);
    await expect(reloaded.nth(1)).toContainText(person);
    await expect(reloaded.nth(2)).not.toContainText(person);
    await page.screenshot({ path: info.outputPath("journeys-board.png"), fullPage: true });

    // The database refuses a repeated or foreign step, and anyone outside the organization.
    const manager = await token("manager-beta@koinon.invalid");
    const rows = await request.get(`${apiUrl}/rest/v1/journeys?organization_id=eq.${beta}&definition_version_id=not.is.null&completed_at=is.null&cancelled_at=is.null&select=id,current_step_id`, { headers: { apikey: anonKey!, Authorization: `Bearer ${manager}` } });
    const [journey] = await rows.json() as { id: string; current_step_id: string }[];
    const attempt = async (email: string, organization: string, step: string) => {
      const response = await request.post(`${apiUrl}/rest/v1/rpc/complete_care_journey_step`, { headers: { apikey: anonKey!, Authorization: `Bearer ${await token(email)}` }, data: { p_organization_id: organization, p_journey_id: journey.id, p_step_id: step } });
      expect(response.ok()).toBe(false);
      return (await response.json() as { message: string }).message;
    };
    expect(await attempt("manager-beta@koinon.invalid", beta, "99999999-9999-4999-8999-999999999999")).toContain("journey step changed");
    expect(await attempt("manager-beta@koinon.invalid", alpha, journey.current_step_id)).toContain("manager required");
    expect(await attempt("colleague-alpha@koinon.invalid", beta, journey.current_step_id)).toContain("manager required");
  });

  // Runs after the journeys, signup and board tests: Beta now has custom journeys, legacy follow-ups and tasks.
  test("Cuidado unificado: indicadores sem duplicidade, visões e abas", async ({ page }, info) => {
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/cuidado?org=${beta}`);
    const people = page.getByRole("region", { name: "Indicadores de cuidado" }).locator("article").filter({ hasText: "Pessoas em acompanhamento" });
    const total = Number(await people.locator("strong").innerText());
    const [, custom, legacy, both] = (await people.innerText()).match(/(\d+) em jornadas personalizadas · (\d+) nas etapas de integração · (\d+) nos dois/)!.map(Number);
    // "Visitante Beta Um" is in both engines and must count once.
    expect(both).toBeGreaterThanOrEqual(1);
    expect(custom).toBeGreaterThanOrEqual(2);
    expect(total).toBe(custom + legacy - both);
    const overdue = page.getByRole("region", { name: "Indicadores de cuidado" }).locator("article").filter({ hasText: "Tarefas atrasadas" });
    expect(Number(await overdue.locator("strong").innerText())).toBeGreaterThanOrEqual(1);

    await expect(page.getByRole("region", { name: "Jornadas personalizadas" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Kanban de integração" })).toHaveCount(0);
    await page.getByRole("button", { name: "Etapas de integração" }).click();
    const board = page.getByRole("region", { name: "Kanban de integração" });
    await expect(board.getByRole("article").filter({ hasText: "Visitante Beta Um" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Jornadas personalizadas" })).toHaveCount(0);
    await expect(page.getByText("Taxa de integração das etapas de integração")).toBeVisible();
    await page.getByRole("button", { name: "Jornadas personalizadas", exact: true }).click();
    await expect(page.getByText("Taxa de integração das etapas de integração")).toHaveCount(0);

    await page.getByRole("tab", { name: "Tarefas" }).click();
    await expect(page.getByRole("region", { name: "Tarefas de cuidado" })).toContainText("Acompanhamento sintético Beta");
    await expect(page.getByText("Acompanhamento sintético Alfa")).toHaveCount(0);
    await page.getByRole("tab", { name: "Histórico" }).click();
    await expect(page.getByRole("region", { name: "Jornadas encerradas" })).toContainText("não significa integração");
    await page.screenshot({ path: info.outputPath("care-unified-beta.png"), fullPage: true });
  });

  test("Cuidado: tarefa vinculada à jornada personalizada, concluída e cancelada", async ({ page, request }) => {
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/cuidado?org=${beta}`);
    const create = async (title: string) => {
      await page.getByRole("button", { name: "Nova tarefa" }).click();
      const dialog = page.getByRole("dialog", { name: "Criar tarefa" });
      const journey = dialog.getByRole("combobox", { name: "Jornada (opcional)" });
      await expect(journey).toBeDisabled();
      await dialog.getByRole("combobox", { name: "Pessoa" }).selectOption({ label: "Visitante Beta Um" });
      await expect(journey).toBeEnabled();
      const labels = await journey.locator("option").allInnerTexts();
      expect(labels.some(label => /Visitante Beta Um — Integração/.test(label))).toBe(true);
      await journey.selectOption({ label: labels.find(label => /Visitante Beta Um — Acolhimento Beta · etapa/.test(label))! });
      await dialog.getByRole("textbox", { name: "Título" }).fill(title);
      await dialog.getByRole("button", { name: "Criar tarefa" }).click();
      await expect(dialog).toBeHidden();
    };
    await create("Tarefa vinculada Beta");
    await create("Tarefa cancelável Beta");
    await page.getByRole("tab", { name: "Tarefas" }).click();
    const tasks = page.getByRole("region", { name: "Tarefas de cuidado" });
    await expect(tasks.getByRole("listitem").filter({ hasText: "Tarefa vinculada Beta" })).toContainText("Jornada: Visitante Beta Um — Acolhimento Beta");

    // The link is stored on the task, pointing at the person's custom journey.
    const manager = await token("manager-beta@koinon.invalid");
    const headers = { apikey: anonKey!, Authorization: `Bearer ${manager}` };
    const journeys = await (await request.get(`${apiUrl}/rest/v1/journeys?organization_id=eq.${beta}&person_id=eq.42222222-2222-4222-8222-222222222222&definition_version_id=not.is.null&select=id`, { headers })).json() as { id: string }[];
    const linked = await (await request.get(`${apiUrl}/rest/v1/care_tasks?organization_id=eq.${beta}&title=eq.Tarefa vinculada Beta&select=journey_id,person_id`, { headers })).json() as { journey_id: string; person_id: string }[];
    expect(journeys).toHaveLength(1);
    expect(linked).toEqual([{ journey_id: journeys[0].id, person_id: "42222222-2222-4222-8222-222222222222" }]);

    await tasks.getByRole("button", { name: "Concluir tarefa: Tarefa vinculada Beta" }).click();
    await expect(tasks.getByText("Tarefa vinculada Beta")).toHaveCount(0);
    await tasks.getByRole("button", { name: "Cancelar tarefa: Tarefa cancelável Beta" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Cancelar tarefa" }).click();
    await expect(tasks.getByText("Tarefa cancelável Beta")).toHaveCount(0);
    await page.getByRole("tab", { name: "Histórico" }).click();
    const finished = page.getByRole("region", { name: "Tarefas encerradas" });
    await expect(finished.getByRole("listitem").filter({ hasText: "Tarefa vinculada Beta" })).toContainText("Concluída");
    await expect(finished.getByRole("listitem").filter({ hasText: "Tarefa cancelável Beta" })).toContainText("Cancelada");
  });

  test("Cuidado: permissões das abas e isolamento entre organizações", async ({ page, request }) => {
    // A collaborator never gets the custom journeys, the view switch or the tasks.
    await login(page, "colleague-alpha@koinon.invalid", false);
    await page.goto(`/area/cuidado?org=${alpha}`);
    await expect(page.getByRole("region", { name: "Jornadas personalizadas" })).toHaveCount(0);
    await expect(page.getByRole("group", { name: "Visualização" })).toHaveCount(0);
    await expect(page.getByText("Acompanhamento sintético Alfa")).toHaveCount(0);
    await expect(page.getByText("Acolhimento Beta")).toHaveCount(0);

    // Alfa has only a legacy follow-up: one person, no custom journeys, none of Beta's data.
    await clearSession(page);
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/cuidado?org=${alpha}`);
    await expect(page.locator(".area-header-context strong")).toHaveText("Comunidade Alfa Sintética");
    const people = page.getByRole("region", { name: "Indicadores de cuidado" }).locator("article").filter({ hasText: "Pessoas em acompanhamento" });
    await expect(people.locator("strong")).toHaveText("1");
    await expect(people).toContainText("0 em jornadas personalizadas · 1 nas etapas de integração · 0 nos dois");
    await expect(page.getByRole("region", { name: "Kanban de integração" }).getByRole("article").filter({ hasText: "Visitante Alfa Um" })).toBeVisible();
    await page.getByRole("tab", { name: "Tarefas" }).click();
    await expect(page.getByRole("region", { name: "Tarefas de cuidado" })).toContainText("Acompanhamento sintético Alfa");
    for (const foreign of ["Visitante Beta Um", "Acolhimento Beta", "Tarefa vinculada Beta", "Acompanhamento sintético Beta"]) await expect(page.getByText(foreign)).toHaveCount(0);

    // The database agrees: Beta's manager reads nothing of Alfa, and Alfa's collaborator nothing of Beta.
    const read = async (email: string, table: string, organization: string) => {
      const response = await request.get(`${apiUrl}/rest/v1/${table}?organization_id=eq.${organization}&select=id`, { headers: { apikey: anonKey!, Authorization: `Bearer ${await token(email)}` } });
      expect(response.ok()).toBe(true);
      return await response.json() as unknown[];
    };
    for (const table of ["journeys", "care_tasks"]) {
      expect(await read("manager-beta@koinon.invalid", table, alpha)).toEqual([]);
      expect(await read("colleague-alpha@koinon.invalid", table, beta)).toEqual([]);
    }

    // A task cannot point at another person's journey, nor be created in a foreign organization.
    const manager = await token("manager-beta@koinon.invalid");
    const headers = { apikey: anonKey!, Authorization: `Bearer ${manager}` };
    const journeys = await (await request.get(`${apiUrl}/rest/v1/journeys?organization_id=eq.${beta}&definition_version_id=not.is.null&select=id,person_id`, { headers })).json() as { id: string; person_id: string }[];
    const other = journeys.find(item => item.person_id !== "42222222-2222-4222-8222-222222222222")!;
    const save = (organization: string, journey: string) => request.post(`${apiUrl}/rest/v1/rpc/save_care_task`, { headers, data: { p_task_id: null, p_organization_id: organization, p_person_id: "42222222-2222-4222-8222-222222222222", p_journey_id: journey, p_title: "Recusada" } });
    const mismatch = await save(beta, other.id);
    expect(mismatch.ok()).toBe(false);
    expect((await mismatch.json() as { message: string }).message).toContain("journey does not match person");
    expect((await save(alpha, other.id)).ok()).toBe(false);
  });
});
