import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { runAxe, axeTags, type AxeViolation } from "./support/axe";

// PX 05 · axe-core nas rotas autenticadas reais (pilha descartável, usuários sintéticos). Observação com portão em crítico/sério.
// Automação não prova conformidade WCAG: ela cobre só o que o axe consegue detectar.
const alpha = "11111111-1111-4111-8111-111111111111";
const beta = "22222222-2222-4222-8222-222222222222";
const password = process.env.E2E_PASSWORD;
const out = "px-audit";
type Row = { role: string; scenario: string; width: number; violations: AxeViolation[] };
const rows: Row[] = [];

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await page.getByLabel("Senha").fill(password!);
  await page.getByRole("button", { name: "Entrar com segurança" }).click();
  await expect(page).toHaveURL(/\/area|\/platform/);
}
async function scan(page: Page, role: string, scenario: string, width: number) {
  await page.waitForLoadState("networkidle").catch(() => {});
  rows.push({ role, scenario, width, violations: await runAxe(page) });
}

async function gotoAfterTransientAbort(page: Page, url: string) {
  let response;
  try {
    response = await page.goto(url);
  } catch (error) {
    const transientNavigation = error instanceof Error && (
      error.message.includes("net::ERR_ABORTED") ||
      /Navigation to ".+" is interrupted by another navigation to ".+"/.test(error.message)
    );
    if (!transientNavigation) throw error;
    // Next dev occasionally aborts a streamed response while the preceding axe scan settles,
    // or a pending client navigation races the next document navigation. Retry only once,
    // then require a successful document response and continue all assertions/scans.
    await page.waitForTimeout(300);
    response = await page.goto(url);
  }
  expect(response?.status(), `Navigation failed for ${url}`).toBe(200);
}

test.describe("PX 05 · axe nas rotas autenticadas", () => {
  test.skip(!password, "Pilha Supabase descartável não configurada");
  test.setTimeout(600_000);
  test.describe.configure({ mode: "serial" });

  test.afterAll(() => {
    fs.mkdirSync(out, { recursive: true });
    const all = rows.flatMap(r => r.violations.map(v => ({ ...v, role: r.role, scenario: r.scenario, width: r.width })));
    const bySeverity = (s: string[]) => all.filter(v => s.includes(String(v.impact)));
    fs.writeFileSync(`${out}/px-axe-auth.json`, JSON.stringify({ tags: axeTags, scans: rows.length, scenarios: [...new Set(rows.map(r => `${r.role}:${r.scenario}`))], violations: all, summary: { critical: bySeverity(["critical"]).length, serious: bySeverity(["serious"]).length, moderate: bySeverity(["moderate"]).length, minor: bySeverity(["minor"]).length } }, null, 1));
  });

  for (const width of [320, 390, 1440]) {
    test(`gestor a ${width} px: telas, estados, diálogos e perfil`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 1440 ? 900 : 800 });
      await login(page, "manager-alpha@koinon.invalid");
      const critical = [["visao-geral", `/area?org=${alpha}`], ["pessoas", `/area/pessoas?org=${alpha}`], ["cuidado", `/area/cuidado?org=${alpha}`], ["central", `/area/comunicacao/central?org=${alpha}`]];
      const others = [["jornadas", `/area/jornadas?org=${alpha}`], ["comunicacao", `/area/comunicacao?org=${alpha}`], ["conectividade", `/area/conectividade?org=${alpha}`], ["conta", `/area/conta?org=${alpha}`], ["relatorios", `/area/relatorios?org=${alpha}`]];
      for (const [name, url] of width === 320 ? critical : [...critical, ...others]) { await page.goto(url); await scan(page, "gestor", name, width); }
      // Estados: formulário aberto (cadastro rápido) e formulário completo.
      await page.goto(`/area/pessoas?org=${alpha}&novo=visitante`);
      await expect(page.getByRole("dialog", { name: "Novo visitante" })).toBeVisible();
      await scan(page, "gestor", "cadastro-rapido-aberto", width);
      await page.getByRole("dialog").getByText("Mais dados (opcional)").click();
      await scan(page, "gestor", "cadastro-rapido-mais-dados", width);
      await page.goto(`/area/pessoas?org=${alpha}`);
      await page.getByRole("button", { name: "Nova pessoa" }).click();
      await expect(page.getByRole("dialog", { name: "Cadastrar pessoa" })).toBeVisible();
      await scan(page, "gestor", "cadastro-completo-aberto", width);
      // Perfil: todas as seções (uma por vez no celular, âncoras).
      await page.goto(`/area/pessoas?org=${alpha}`);
      const href = await page.locator('a[href^="/area/pessoas/"]').first().getAttribute("href");
      const profile = new URL(href!, "http://localhost:3000").pathname;
      for (const id of width === 1440 ? ["visao"] : ["visao", "cadastro", "acompanhamento", "jornadas", "tarefas", "comunicacao", "consentimentos", "historico"]) {
        await page.goto(`${profile}?org=${alpha}#${id}`); await scan(page, "gestor", `perfil-${id}`, width);
      }
      if (width !== 1440) { // Menu Mais (folha inferior)
        await page.goto(`/area?org=${alpha}`);
        await page.getByRole("button", { name: "Mais", exact: true }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await scan(page, "gestor", "menu-mais-aberto", width);
      }
    });
  }

  test("gestor: Central (abas, pareamento) e Cuidado (jornadas personalizadas) a 390 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/comunicacao/central?org=${alpha}`);
    if (await page.getByRole("tab", { name: "Conexões" }).count()) {
      for (const tab of ["Visão geral", "Conexões", "Mensagens", "Atividade"]) { await page.getByRole("tab", { name: tab }).click(); await scan(page, "gestor", `central-${tab}`, 390); }
      await page.getByRole("tab", { name: "Conexões" }).click();
      const pair = page.getByRole("button", { name: "Parear" });
      if (await pair.count()) { await pair.first().click(); await expect(page.getByRole("dialog", { name: "Parear conexão" })).toBeVisible(); await scan(page, "gestor", "central-pareamento", 390); }
    }
    await gotoAfterTransientAbort(page, `/area/cuidado?org=${alpha}`);
    for (const label of ["Acompanhamento legado", "Jornadas personalizadas"]) { const b = page.getByRole("button", { name: label }); if (await b.count()) { await b.first().click(); await scan(page, "gestor", `cuidado-${label}`, 390); } }
  });

  test("colaborador e administrador da plataforma", async ({ page }) => {
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.context().clearCookies();
      await login(page, "colleague-alpha@koinon.invalid");
      for (const [name, url] of [["visao-geral", `/area?org=${alpha}`], ["pessoas", `/area/pessoas?org=${alpha}`], ["cuidado", `/area/cuidado?org=${alpha}`], ["jornadas-restrito", `/area/jornadas?org=${alpha}`]]) { await page.goto(url); await scan(page, "colaborador", name, width); }
      await page.context().clearCookies();
      await login(page, "admin@koinon.invalid");
      for (const [name, url] of [["plataforma", "/platform"], ["acessos", "/platform/acessos"], ["igrejas", "/platform/igrejas"], ["planos", "/platform/planos"]]) { await page.goto(url); await scan(page, "plataforma", name, width); }
    }
    // Estado de outra organização (dados distintos) como segundo estado preenchido.
    await page.setViewportSize({ width: 390, height: 800 });
    await page.context().clearCookies();
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/pessoas?org=${beta}`); await scan(page, "gestor-beta", "pessoas", 390);
  });

  test("portão: nenhuma violação crítica ou séria nos cenários avaliados", async () => {
    const blocking = rows.flatMap(r => r.violations.filter(v => v.impact === "critical" || v.impact === "serious").map(v => `${r.role}/${r.scenario}@${r.width}: ${v.id} (${v.nodes}) ${v.targets[0] ?? ""}`));
    test.skip(process.env.KOINON_AXE_GATE !== "true", "Portão desligado: modo observação");
    expect(blocking).toEqual([]);
  });
});
