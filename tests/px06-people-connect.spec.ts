import { expect, test, type Page } from "@playwright/test";

const alpha = "11111111-1111-4111-8111-111111111111";
const visitorAlpha = "41111111-1111-4111-8111-111111111111";
const password = process.env.E2E_PASSWORD;
const apiUrl = process.env.API_URL;
const anonKey = process.env.ANON_KEY;

test.describe("PX 06 · telefone, Connect e aptidão para mensagens", () => {
  test.skip(!password || !apiUrl || !anonKey, "Pilha Supabase descartável não configurada");
  test.describe.configure({ mode: "serial" });

  async function login(page: Page, email: string) {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "E-mail" }).fill(email);
    await page.getByLabel("Senha").fill(password!);
    await page.getByRole("button", { name: "Entrar com segurança" }).click();
    await expect(page).toHaveURL(/\/area/);
  }

  test("Connect conversa por etapas, oferece 'Sem telefone' e avisa; cancelar não cria ninguém", async ({ page }, info) => {
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/conectividade?org=${alpha}`);
    const input = page.getByPlaceholder("Cadastre Maria Silva como visitante");
    await expect(input).toBeEnabled();
    await input.fill("Registre Ana Provisória como visitante");
    await page.getByRole("button", { name: "Enviar", exact: true }).click();
    // Com mais de uma congregação (homologação), o Connect pergunta a congregação por opções antes do telefone.
    const options = page.getByRole("group", { name: "Opções de resposta" });
    await expect(options).toBeVisible();
    const centro = options.getByRole("button", { name: "Alfa Centro" });
    if (await centro.count()) await centro.click();
    const semTelefone = page.getByRole("group", { name: "Opções de resposta" }).getByRole("button", { name: "Sem telefone" });
    await expect(semTelefone).toBeVisible();
    await expect(page.locator(".connect-turn.assistant .connect-who").last()).toHaveText("Secretária virtual");
    await expect(page.locator(".connect-turn.user .connect-who").last()).toHaveText("Você");
    await semTelefone.click();
    await expect(page.locator("div.connect-confirm")).toContainText("Sem telefone: esta pessoa não receberá mensagens");
    await expect(page.locator("div.connect-confirm")).not.toContainText(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    await page.screenshot({ path: info.outputPath("px06-connect-sem-telefone.png"), fullPage: true });
    await page.locator("div.connect-confirm").getByRole("button", { name: "Cancelar" }).click();
    await expect(page.locator(".connect-bubble.assistant").last()).toContainText("cancelado");
    await page.goto(`/area/pessoas?org=${alpha}&q=Ana+Provis%C3%B3ria`);
    await expect(page.getByText("Ana Provisória")).toHaveCount(0);
  });

  test("Connect arquiva a conversa depois de confirmar", async ({ page }) => {
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/conectividade?org=${alpha}`);
    await expect(page.getByRole("button", { name: "Enviar", exact: true })).toBeEnabled();
    await page.getByRole("button", { name: "Arquivar conversa" }).click();
    await page.getByRole("button", { name: "Sim, arquivar" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Conversa arquivada" })).toBeVisible();
  });

  test("ficha explica por que a pessoa não está apta e a edição do telefone persiste e libera", async ({ page }, info) => {
    await login(page, "manager-alpha@koinon.invalid");
    const url = `/area/pessoas/${visitorAlpha}?org=${alpha}`;
    await page.goto(url);
    await expect(page.getByText("Não apta para receber mensagens de WhatsApp")).toBeVisible();
    await expect(page.getByText("Sem telefone cadastrado").first()).toBeVisible();
    await page.screenshot({ path: info.outputPath("px06-ficha-sem-telefone.png"), fullPage: true });

    // Telefone digitado como a pessoa digita: o servidor normaliza e grava.
    await page.getByRole("button", { name: /Editar cadastro/ }).first().click();
    const phone = page.getByRole("textbox", { name: "Telefone opcional" });
    await phone.fill("(11) 95555-4444");
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByText("Cadastro atualizado com sucesso.")).toBeVisible();
    await expect(page.getByText("+5511955554444")).toBeVisible();
    await expect(page.getByText("Sem telefone cadastrado")).toHaveCount(0);
    await expect(page.getByText("Sem consentimento para esta finalidade.").first()).toBeVisible();

    // Telefone inválido: mensagem no formulário, sem tela de erro.
    await page.getByRole("button", { name: /Editar cadastro/ }).first().click();
    await page.getByRole("textbox", { name: "Telefone opcional" }).fill("12345");
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Telefone inválido" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Application error");

    // Restaura o seed (telefone é opcional): limpar também é válido.
    await page.getByRole("textbox", { name: "Telefone opcional" }).fill("");
    await page.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(page.getByText("Cadastro atualizado com sucesso.")).toBeVisible();
    await expect(page.getByText("Sem telefone cadastrado").first()).toBeVisible();
  });
});
