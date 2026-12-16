import { expect, test, type Page } from "@playwright/test";

const alpha = "11111111-1111-4111-8111-111111111111";
const password = process.env.E2E_PASSWORD;

test.describe("Campanhas no Communication Center (dados sintéticos)", () => {
  test.skip(!password || process.env.KOINON_WHATSAPP_CENTER_UI_ENABLED !== "true"
    || process.env.KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED !== "true",
  "Pilha autenticada ou criação de rascunhos não configurada");
  test.describe.configure({ mode: "serial" });

  async function login(page: Page, email: string) {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "E-mail" }).fill(email);
    await page.getByLabel("Senha").fill(password!);
    await page.getByRole("button", { name: "Entrar com segurança" }).click();
    await expect(page).toHaveURL(/\/area/);
  }

  test("acesso direto, rascunho editável sem conexão e interface móvel; autorização segue bloqueada", async ({ page }, info) => {
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/comunicacao?org=${alpha}`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Comunicação" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Campanhas" })).toBeVisible();
    await expect(page.getByText(/KOINON COMUNICAÇÃO/i)).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("campaign-center-desktop.png"), fullPage: true });

    await page.getByRole("tab", { name: "Campanhas" }).click();
    await expect(page.getByRole("heading", { name: "Nova campanha" })).toBeVisible();
    await expect(page.getByText("A autorização de disparos está desativada neste ambiente.")).toBeVisible();
    await page.screenshot({ path: info.outputPath("campaign-draft-desktop.png"), fullPage: true });
    await page.getByLabel("Nome da campanha").fill("Rascunho piloto sintético");
    await page.getByLabel("Mensagem").fill("Mensagem sintética para revisão {primeiro_nome}");
    await page.getByRole("checkbox", { name: /Pessoa Central Sintética/ }).check();
    await page.getByRole("checkbox", { name: /Sem Consentimento Central/ }).check();
    await expect(page.getByText("2 selecionada(s)")).toBeVisible();
    await page.getByRole("button", { name: "Salvar rascunho" }).click();
    await expect(page.getByRole("status").getByText("Rascunho salvo. Nenhuma mensagem foi colocada na fila.")).toBeVisible();
    const history = page.locator("section.cc-card").filter({
      has: page.getByRole("heading", { name: "Histórico e resultados" }),
    });
    await expect(history).toContainText("Campanhas autorizadas e resultados de entrega aparecerão aqui.");
    await expect(page.getByRole("button", { name: "Confirmar operação" })).toHaveCount(0);

    await expect(page.getByText("Rascunho piloto sintético", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    await page.getByLabel("Mensagem").fill("Texto editado; continua somente rascunho");
    await page.getByRole("button", { name: "Salvar rascunho" }).click();
    await expect(page.getByText("Rascunho salvo. Nenhuma mensagem foi colocada na fila.")).toBeVisible();

    // A revisão age sobre o rascunho salvo: com edição pendente, ela fica indisponível.
    const review = page.getByRole("button", { name: "Revisar destinatários" });
    await expect(review).toBeEnabled();
    await page.getByLabel("Mensagem").fill("Edição ainda não salva");
    await expect(review).toBeDisabled();
    await expect(page.getByText("Há alterações não salvas.")).toBeVisible();
    await page.getByLabel("Mensagem").fill("Texto editado; continua somente rascunho");
    await expect(review).toBeEnabled();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).resolves.toBe(true);
    await page.getByRole("tab", { name: "Visão geral" }).click();
    await page.screenshot({ path: info.outputPath("campaign-center-mobile.png"), fullPage: true });
    await page.getByRole("tab", { name: "Campanhas" }).click();
    await page.screenshot({ path: info.outputPath("campaign-draft-mobile.png"), fullPage: true });
  });

  test("organização diferente não abre rascunhos nem campanhas da organização piloto", async ({ page }) => {
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/comunicacao?org=${alpha}`);
    // getAreaContext safely falls back to this user's first authorized organization.
    // The caller can be a manager there, so verify the alpha-only draft never crosses tenants.
    await expect(page.getByRole("heading", { name: "Comunicação" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Campanhas" })).toBeVisible();
    await expect(page.getByText("Rascunho piloto sintético", { exact: true })).toHaveCount(0);
  });
});
