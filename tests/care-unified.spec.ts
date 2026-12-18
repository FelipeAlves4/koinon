import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const evidenceDir = join("docs", "evidence", "care-unification");
test.beforeAll(() => mkdirSync(evidenceDir, { recursive: true }));

const indicators = (page: import("@playwright/test").Page) => page.getByRole("region", { name: "Indicadores de cuidado" });
const people = (page: import("@playwright/test").Page) => indicators(page).locator("article").filter({ hasText: "Pessoas em acompanhamento" });

test("só legado: abre no quadro legado e conta cada pessoa uma vez", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=legado");
  await expect(page.getByRole("heading", { level: 2, name: "Cuidado pastoral" })).toHaveCount(1);
  await expect(people(page)).toContainText("2");
  await expect(page.getByRole("region", { name: "Kanban de integração das etapas de integração" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Etapas de integração" })).toHaveAttribute("aria-pressed", "true");
});

test("só personalizadas: abre nas jornadas e o legado fica à escolha", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=personalizado");
  await expect(people(page)).toContainText("2");
  await expect(page.getByRole("region", { name: "Jornadas personalizadas" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Kanban de integração das etapas de integração" })).toHaveCount(0);
  await page.getByRole("button", { name: "Etapas de integração" }).click();
  await expect(page.getByText("Nenhum acompanhamento em etapas de integração no momento.")).toBeVisible();
});

test("ambos: soma pessoas únicas e detalha a origem", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=ambos");
  await expect(people(page)).toContainText("3");
  await expect(people(page)).toContainText("2 em jornadas personalizadas · 1 nas etapas de integração · 0 nos dois");
});

test("mesma pessoa nos dois acompanhamentos conta uma vez", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=mesma-pessoa");
  await expect(people(page)).toContainText("1 nos dois");
  await expect(people(page).locator("strong")).toHaveText("1");
});

test("nenhuma jornada: orienta o próximo passo", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=nenhum");
  await expect(people(page).locator("strong")).toHaveText("0");
  await expect(page.getByText("Publique uma jornada", { exact: false }).first()).toBeVisible();
});

test("consulta indisponível mostra traço, nunca zero", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=indisponivel");
  await expect(people(page).locator("strong")).toHaveText("—");
});

test("equipe sem gestão vê só o legado e nenhuma jornada personalizada", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=legado&papel=equipe");
  await expect(page.getByRole("group", { name: "Visualização" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Jornadas personalizadas" })).toHaveCount(0);
  await page.getByRole("tab", { name: "Histórico" }).click();
  await expect(page.getByRole("region", { name: "Jornadas encerradas" })).toHaveCount(0);
});

test("abas por teclado e filtros de tarefas", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=ambos");
  const tabs = page.getByRole("tablist", { name: "Seções do cuidado" });
  await tabs.getByRole("tab", { name: "Acompanhamentos" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(tabs.getByRole("tab", { name: "Tarefas" })).toHaveAttribute("aria-selected", "true");
  const tasks = page.getByRole("region", { name: "Tarefas de cuidado" });
  await expect(tasks.getByText("Ligar para dar boas-vindas", { exact: true })).toBeVisible();
  await expect(tasks.getByText("Em atraso")).toBeVisible();
  await expect(tasks.getByText("Visita concluída")).toHaveCount(0);
  await tasks.getByRole("combobox", { name: "Situação" }).selectOption("concluida");
  await expect(tasks.getByText("Visita concluída")).toBeVisible();
  await page.keyboard.press("End");
  await tabs.getByRole("tab", { name: "Histórico" }).press("Home");
  await expect(tabs.getByRole("tab", { name: "Acompanhamentos" })).toHaveAttribute("aria-selected", "true");
});

test("histórico: concluir jornada não é integração", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=ambos&aba=historico");
  const section = page.getByRole("region", { name: "Jornadas encerradas" });
  await expect(section.getByText("Concluída")).toBeVisible();
  await expect(section.getByText("não significa integração", { exact: false })).toBeVisible();
});

test("nova tarefa só oferece jornadas da pessoa escolhida", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=ambos");
  await page.getByRole("button", { name: "Nova tarefa" }).click();
  const dialog = page.getByRole("dialog", { name: "Criar tarefa" });
  const journey = dialog.getByRole("combobox", { name: "Jornada (opcional)" });
  await expect(journey).toBeDisabled();
  await dialog.getByRole("combobox", { name: "Pessoa" }).selectOption({ label: "Pessoa Sintética Um" });
  await expect(journey.locator("option")).toHaveCount(2);
  await dialog.getByRole("combobox", { name: "Pessoa" }).selectOption({ label: "Pessoa Sintética Dois" });
  await expect(journey.locator("option")).toHaveCount(2);
  await dialog.getByRole("combobox", { name: "Pessoa" }).selectOption({ label: "Pessoa Sintética Três" });
  await expect(journey.locator("option")).toHaveCount(2);
});

for (const [width, name] of [[320, "320"], [375, "mobile"], [768, "768"], [1280, "desktop"], [1920, "1920"]] as const) {
  test(`sem rolagem de página em ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
    for (const aba of ["acompanhamentos", "tarefas", "historico"]) {
      await page.goto(`/visual-test/cuidado?cenario=ambos&aba=${aba}`);
      await expect(page.getByRole("heading", { level: 2, name: "Cuidado pastoral" })).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      if (width === 375 || width === 1280) await page.screenshot({ path: join(evidenceDir, `${aba}-${name}.png`), fullPage: true });
    }
    await page.goto("/visual-test/cuidado?cenario=ambos&visao=legado");
    await expect(page.getByRole("region", { name: "Kanban de integração das etapas de integração" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (width === 375 || width === 1280) {
      await page.screenshot({ path: join(evidenceDir, `legado-${name}.png`), fullPage: true });
    }
  });
}

test("filtros do legado no celular abrem e recolhem junto ao botão", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/visual-test/cuidado?cenario=ambos&visao=legado");
  const trigger = page.getByRole("button", { name: "Filtros", exact: true });
  const filters = page.locator(".care-filterbar");
  await expect(filters).toBeHidden();
  await trigger.click();
  await expect(filters).toBeVisible();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await trigger.click();
  await expect(filters).toBeHidden();
});

test("a visão e a aba escolhidas sobrevivem ao recarregamento", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=ambos");
  await page.getByRole("button", { name: "Etapas de integração" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Etapas de integração" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("tab", { name: "Tarefas" }).click();
  await page.reload();
  await expect(page.getByRole("tab", { name: "Tarefas" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Acompanhamentos" }).click();
  await expect(page).toHaveURL(/visao=legado/);
});

test("a escolha na URL resiste ao refresh que uma ação dispara", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=ambos&aba=tarefas");
  await page.getByRole("tab", { name: "Acompanhamentos" }).click();
  // The synthetic fixture has no backend, so the action is refused and the page refreshes itself.
  await page.getByRole("button", { name: "Concluir etapa de Pessoa Sintética Um" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/aba=acompanhamentos/);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Acompanhamentos" })).toHaveAttribute("aria-selected", "true");
});

test("a URL guarda a organização ativa e não abre o que a pessoa não pode ver", async ({ page }) => {
  await page.goto("/visual-test/cuidado?cenario=ambos&org=00000000-0000-4000-8000-000000000001");
  await page.getByRole("tab", { name: "Tarefas" }).click();
  await page.getByRole("tab", { name: "Acompanhamentos" }).click();
  await page.getByRole("button", { name: "Etapas de integração" }).click();
  const url = new URL(page.url());
  expect(url.searchParams.get("org")).toBe("00000000-0000-4000-8000-000000000001");
  expect(url.searchParams.get("cenario")).toBe("ambos");
  expect(url.searchParams.get("aba")).toBe("acompanhamentos");
  expect(url.searchParams.get("visao")).toBe("legado");
  // A link asking for the custom view does not give it to someone who cannot manage people.
  await page.goto("/visual-test/cuidado?cenario=ambos&papel=equipe&visao=personalizada");
  await expect(page.getByRole("region", { name: "Jornadas personalizadas" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Visualização" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Kanban de integração das etapas de integração" })).toBeVisible();
});
