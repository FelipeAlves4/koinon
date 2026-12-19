import { expect, test } from "@playwright/test";

test.describe("Automações do gestor (dados sintéticos)", () => {
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    test(`layout e editor sem extravasamento em ${width}px`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.goto("/visual-test/automacoes");
      await expect(page.getByRole("heading", {name: "Suas automações"})).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.getByRole("button", {name: "Nova automação", exact: true}).click();
      const dialog = page.getByRole("dialog", {name: "Nova automação"});
      await expect(dialog).toBeVisible();
      expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await expect(dialog.getByText("Dados fictícios · não enviada")).toBeVisible();
      await dialog.getByLabel("Modelo de mensagem").selectOption({label: "Lembrete de encontro"});
      await expect(dialog.locator(".flow-bubble")).toContainText("Nosso encontro");
      await page.keyboard.press("Escape");
      await expect(dialog).not.toBeVisible();
      await expect(page.getByRole("button", {name: "Nova automação", exact: true})).toBeFocused();
    });
  }

  test("seleção, agendamento e abas por teclado", async ({page}) => {
    await page.goto("/visual-test/automacoes");
    await page.getByRole("button", {name: /Lembrete de encontro Data/}).click();
    await expect(page.locator(".flow-inspector")).toContainText("Pausada");
    await expect(page.locator(".flow-inspector")).toContainText("Sem atraso adicional");
    await page.getByRole("button", {name: "Editar Lembrete de encontro"}).click();
    const dialog = page.getByRole("dialog", {name: "Editar automação"});
    await expect(dialog.getByLabel("Data e horário programados (Brasília)")).toHaveValue("2027-01-12T10:00");
    await page.keyboard.press("Escape");
    await page.getByRole("tab", {name: "Automações"}).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", {name: "Próximas mensagens"})).toBeFocused();
    await expect(page.getByRole("tabpanel")).toContainText("Agendada");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tabpanel")).toContainText("Bloqueada por consentimento");
    await expect(page.getByRole("tabpanel")).toContainText("Resultado incerto");
  });

  test("provedor externo não é rotulado como simulado e vazio não inventa prévia", async ({page}) => {
    await page.goto("/visual-test/automacoes?state=external");
    await expect(page.locator(".flow-inspector")).toContainText("Provedor configurado: WhatsApp Cloud");
    await page.getByRole("button", {name: "Editar automação", exact: true}).click();
    await expect(page.getByRole("dialog")).toContainText("Provedor configurado: WhatsApp Cloud");
    await page.goto("/visual-test/automacoes?state=empty");
    await expect(page.getByText("Nenhuma automação criada")).toBeVisible();
    await page.getByRole("button", {name: "Nova automação", exact: true}).click();
    await expect(page.getByRole("dialog")).toContainText("Selecione um modelo para visualizar");
    await expect(page.getByRole("button", {name: "Salvar automação"})).toBeDisabled();
  });

  test("rotina semanal informa Evolution e a simulação manual não se aplica a ela", async ({page}) => {
    await page.goto("/visual-test/automacoes?state=weekly");
    const notice = page.locator(".flow-safety");
    await expect(notice).toContainText("Rotina semanal:");
    await expect(notice).toContainText("apenas simulação");
    await expect(notice).toContainText("não consegue ver essa liberação");
    await expect(notice).toContainText("ainda não é entrega");
    await expect(page.locator(".flow-metrics")).toContainText("Aceitas pelo provedor (entrega não confirmada)");
    await page.goto("/visual-test/automacoes");
    await expect(page.locator(".flow-safety")).toContainText("nada será enviado");
    await page.goto("/visual-test/automacoes?state=weekly");
    await expect(page.locator(".flow-inspector")).toContainText("Provedor configurado: WhatsApp Evolution");
    await expect(page.getByRole("button", {name: "Executar simulação"})).toHaveCount(0);
    await page.locator(".flow-row-main", {hasText: "Acolhimento de visitantes"}).click();
    await expect(page.locator(".flow-inspector")).toContainText("Provedor configurado: Simulado (não envia)");
    await expect(page.getByRole("button", {name: "Executar simulação"})).toBeVisible();
    await page.getByRole("tab", {name: "Próximas mensagens"}).click();
    await expect(page.getByRole("tabpanel")).toContainText("Via WhatsApp Evolution; só sai com o envio liberado");
    await page.getByRole("tab", {name: "Histórico"}).click();
    const occurrences = page.getByRole("region", {name: "Ocorrências da rotina semanal"});
    await expect(occurrences).toContainText("Aguardando");
    await expect(occurrences).toContainText("o piloto Evolution da organização não está autorizado");
    await expect(occurrences).toContainText("Não enviada (perdida)");
    await expect(occurrences).toContainText("Esta ocorrência não será enviada depois; a rotina segue na próxima semana");
    await expect(occurrences).toContainText("1 mensagem(ns) entraram na fila");
    await page.setViewportSize({width: 390, height: 900});
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await expect(page.getByRole("tabpanel")).toContainText("Aceita pelo provedor (entrega não confirmada)");
    await expect(page.getByRole("tabpanel")).toContainText("Via WhatsApp Evolution");
  });
});
