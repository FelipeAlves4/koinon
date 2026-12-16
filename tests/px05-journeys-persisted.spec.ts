import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { runAxe } from "./support/axe";

// PX 05 · jornadas personalizadas no celular contra o PostgreSQL descartável: contrato e ações reais, sem fixture e sem atalhos de RLS.
const alpha = "11111111-1111-4111-8111-111111111111";
const beta = "22222222-2222-4222-8222-222222222222";
const password = process.env.E2E_PASSWORD;
const name = "Acolhimento PX05";

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await page.getByLabel("Senha").fill(password!);
  await page.getByRole("button", { name: "Entrar com segurança" }).click();
  await expect(page).toHaveURL(/\/area/);
}

test.describe("PX 05 · jornadas personalizadas persistidas", () => {
  test.skip(!password, "Pilha Supabase descartável não configurada");
  test.describe.configure({ mode: "serial" });
  test.setTimeout(180_000);

  test("publicar, inserir, escolher etapa, mudar de etapa e recarregar no celular", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/jornadas?org=${alpha}`);
    await page.getByRole("link", { name: "Revisar modelo Novos visitantes" }).click();
    await page.getByRole("textbox", { name: "Nome da jornada" }).fill(name);
    await page.getByRole("button", { name: "Salvar rascunho" }).click();
    await expect(page.getByText("Rascunho salvo.")).toBeVisible();
    await page.getByRole("button", { name: "Publicar" }).click();
    await page.getByRole("button", { name: "Confirmar publicação" }).click();
    await expect(page.getByText("Versão 1 publicada.").first()).toBeVisible();

    await page.goto(`/area/cuidado?org=${alpha}`);
    const toggle = page.getByRole("button", { name: "Jornadas personalizadas", exact: true });
    if (await toggle.count()) await toggle.first().click();
    const section = page.getByRole("region", { name: "Jornadas personalizadas" });
    // Só no celular o formulário fica atrás deste botão; no desktop ele já está aberto.
    await expect(section.getByRole("button", { name: "Inserir na jornada" }).or(section.getByRole("button", { name: "Inserir pessoa" })).first()).toBeVisible();
    if (await section.getByRole("button", { name: "Inserir pessoa" }).isVisible()) await section.getByRole("button", { name: "Inserir pessoa" }).click();
    await section.getByRole("combobox", { name: "Pessoa" }).selectOption({ label: "Visitante Alfa Um" });
    await section.getByRole("combobox", { name: "Jornada", exact: true }).selectOption({ label: `${name} (v1)` });
    await section.getByRole("button", { name: "Inserir na jornada" }).click();
    await expect(section.getByText("Pessoa inserida na jornada.")).toBeVisible();

    // Uma segunda solicitação para a mesma pessoa/definição não cria outra jornada.
    await section.getByRole("combobox", { name: "Pessoa" }).selectOption({ label: "Visitante Alfa Um" });
    await section.getByRole("combobox", { name: "Jornada", exact: true }).selectOption({ label: `${name} (v1)` });
    await section.getByRole("button", { name: "Inserir na jornada" }).click();
    await expect(section.getByRole("status")).toContainText("Esta pessoa já está nesta jornada. Nenhuma nova jornada foi criada.");
    await expect(section.getByRole("alert")).toHaveCount(0);
    await expect(section.getByRole("button", { name: "Concluir etapa de Visitante Alfa Um" })).toHaveCount(1);

    // Lista por etapa no celular.
    // No celular, o alternador Lista/Quadro fica dentro de "Filtros".
    await expect(section.getByRole("button", { name: "Quadro" }).or(section.getByRole("button", { name: "Filtros" })).first()).toBeVisible();
    if (await section.getByRole("button", { name: "Filtros" }).isVisible()) await section.getByRole("button", { name: "Filtros" }).click();
    await section.getByRole("button", { name: "Quadro" }).click();
    const chips = section.getByRole("group", { name: "Etapa da jornada" });
    await expect(chips).toBeVisible();
    await expect(chips.getByRole("button").first()).toContainText("1");
    await expect(section.locator(".journey-column:visible")).toHaveCount(1);
    await expect(section.getByText("Etapa 1 de 4")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    fs.mkdirSync("px-audit", { recursive: true });
    await page.screenshot({ path: "px-audit/px-journeys-persisted-390.jpg", type: "jpeg", quality: 60, fullPage: true });
    const axe = await runAxe(page);
    fs.writeFileSync("px-audit/px-axe-journeys-persisted.json", JSON.stringify(axe, null, 1));

    // Mudança de etapa pela ação real.
    await section.getByRole("button", { name: "Concluir etapa de Visitante Alfa Um" }).click();
    await expect(section.getByText("Etapa 2 de 4")).toBeVisible();

    // Persistência: depois de recarregar, a pessoa continua na etapa 2.
    await page.reload();
    const again = page.getByRole("button", { name: "Jornadas personalizadas", exact: true });
    if (await again.count()) await again.first().click();
    const sec2 = page.getByRole("region", { name: "Jornadas personalizadas" });
    await expect(sec2.getByText("Etapa 2 de 4").first()).toBeVisible();
    // No celular, o alternador Lista/Quadro fica dentro de "Filtros".
    await expect(sec2.getByRole("button", { name: "Quadro" }).or(sec2.getByRole("button", { name: "Filtros" })).first()).toBeVisible();
    if (await sec2.getByRole("button", { name: "Filtros" }).isVisible()) await sec2.getByRole("button", { name: "Filtros" }).click();
    const view = sec2.getByRole("button", { name: "Quadro" }); if (await view.count()) await view.click();
    const chips2 = sec2.getByRole("group", { name: "Etapa da jornada" });
    await chips2.getByRole("button").nth(1).click();
    await expect(chips2.getByRole("button").nth(1)).toHaveAttribute("aria-pressed", "true");
    await expect(sec2.getByRole("link", { name: "Visitante Alfa Um" })).toBeVisible();
  });

  test("desktop mantém o quadro por colunas com os mesmos dados", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/cuidado?org=${alpha}`);
    const toggle = page.getByRole("button", { name: "Jornadas personalizadas", exact: true });
    if (await toggle.count()) await toggle.first().click();
    const section = page.getByRole("region", { name: "Jornadas personalizadas" });
    const board = section.getByRole("button", { name: "Quadro" });
    await expect(board).toBeVisible();
    // Antes da hidratação o clique é ignorado: repete até o botão ficar pressionado.
    await expect(async () => { await board.click(); await expect(board).toHaveAttribute("aria-pressed", "true", { timeout: 1500 }); }).toPass({ timeout: 15000 });
    await expect(section.locator(".journey-column:visible")).toHaveCount(4);
    await expect(section.getByRole("group", { name: "Etapa da jornada" })).toBeHidden();
  });

  test("isolamento: outra organização não vê a jornada nem a pessoa", async ({ page }) => {
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/cuidado?org=${beta}`);
    await expect(page.getByText(name)).toHaveCount(0);
    await expect(page.getByText("Visitante Alfa Um")).toHaveCount(0);
    await page.goto(`/area/jornadas?org=${beta}`);
    await expect(page.getByText(name)).toHaveCount(0);
  });
});
