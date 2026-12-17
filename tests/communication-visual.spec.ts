import { expect, test } from "@playwright/test";

test.describe("Comunicação do gestor (fixture sintética)", () => {
  for (const width of [320, 390, 768, 1024, 1440, 1920]) {
    test(`abas, composição e biblioteca sem overflow em ${width}px`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await page.goto("/visual-test/comunicacao");
      const noOverflow = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(page.getByRole("heading", {name: "Conexão de WhatsApp"})).toBeVisible();
      await expect(page.getByText("Modo de demonstração.", {exact: true})).toBeVisible();
      await noOverflow();
      await page.getByRole("tab", {name: "Mensagens"}).click();
      await page.getByLabel("Destinatário autorizado").selectOption({label: "Maria Souza (sintética)"});
      await page.getByLabel("Mensagem", {exact: true}).fill("Olá, Maria! Nosso encontro será no domingo.");
      await expect(page.getByText("Rascunho · não enviada")).toBeVisible();
      await expect(page.getByText("Entrega incerta", {exact: true})).toBeVisible();
      await noOverflow();
      await page.getByRole("button", {name: "Revisar envio"}).click();
      await expect(page.getByRole("button", {name: "Confirmar envio simulado"})).toBeVisible();
      await page.getByRole("button", {name: "Voltar", exact: true}).click();
      await page.getByRole("tab", {name: "Modelos"}).click();
      await expect(page.getByText("2 ativos · 1 inativo")).toBeVisible();
      await noOverflow();
      const opener = page.getByRole("button", {name: "Novo modelo", exact: true});
      await opener.click();
      const dialog = page.getByRole("dialog", {name: "Novo modelo"});
      await expect(dialog).toBeVisible();
      await dialog.getByLabel("Mensagem", {exact: true}).fill("Olá, {primeiro_nome}, da {congregacao}. Até {hora}!");
      await expect(dialog.locator(".communication-message-paper")).toContainText("Olá, Mariana, da Sede. Até 10h!");
      await expect(dialog.getByText("Dados fictícios · não enviada")).toBeVisible();
      expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await page.keyboard.press("Escape");
      await expect(dialog).not.toBeVisible();
      await expect(opener).toBeFocused();
      await page.getByRole("tab", {name: "Campanhas"}).click();
      await expect(page.getByText("Modo de demonstração.", {exact: true})).toHaveCount(0);
      await page.getByLabel("Nome da campanha").fill("Encontro de domingo");
      await page.getByLabel("Mensagem", {exact: true}).fill("Olá, {primeiro_nome}! Nosso encontro está chegando.");
      await expect(page.getByText("Prévia do rascunho · variáveis ainda não preenchidas · não enviada")).toBeVisible();
      await noOverflow();
      await page.getByRole("button", {name: "Avançar", exact: true}).click();
      await page.getByRole("checkbox", {name: /Maria Souza/}).check();
      await expect(page.getByText(/1 selecionada/)).toBeVisible();
      await noOverflow();
      await page.getByRole("tab", {name: "Conexões"}).click();
      await expect(page.getByText("Conectado", {exact: true})).toBeVisible();
      await noOverflow();
    });
  }

  test("conexão pausada orienta a gerenciar, não enviar", async ({page}) => {
    await page.goto("/visual-test/comunicacao?state=paused");
    await expect(page.getByText("Envios pausados", {exact: true})).toBeVisible();
    await expect(page.getByText("Simulada", {exact: true})).toBeVisible();
    await expect(page.getByRole("button", {name: "Enviar uma mensagem"})).toHaveCount(0);
    await page.getByRole("button", {name: "Gerenciar conexão"}).click();
    await expect(page.getByRole("tab", {name: "Conexões"})).toHaveAttribute("aria-selected", "true");
  });

  test("sem conexão e biblioteca vazia: orientação sem promessa de envio", async ({page}) => {
    await page.goto("/visual-test/comunicacao?state=empty");
    await expect(page.getByRole("heading", {name: "Nenhuma conexão ainda"})).toBeVisible();
    await page.getByRole("tab", {name: "Visão geral"}).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", {name: "Campanhas"})).toBeFocused();
    await page.getByRole("tab", {name: "Modelos"}).click();
    await expect(page.getByRole("heading", {name: "Modelos iniciais personalizáveis"})).toBeVisible();
    await page.getByRole("button", {name: "Usar modelo"}).first().click();
    await expect(page.getByRole("dialog").locator(".communication-message-paper")).toContainText("Mariana");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", {name: "Usar modelo"}).first()).toBeFocused();
  });
});
