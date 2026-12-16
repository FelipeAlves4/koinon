import { expect, test } from "@playwright/test";

const alpha = "11111111-1111-4111-8111-111111111111";
const password = process.env.E2E_PASSWORD;

test.describe("Agendamento autenticado com piloto sintético", () => {
  test.skip(!password || process.env.KOINON_WHATSAPP_CENTER_UI_ENABLED !== "true"
    || process.env.KOINON_WHATSAPP_CAMPAIGN_DRAFTS_ENABLED !== "true"
    || process.env.KOINON_WHATSAPP_CAMPAIGN_AUTHORIZATION_ENABLED !== "true",
  "A autorização só é ativada neste ambiente descartável e sintético");

  test("revisa duas pessoas e agenda; sem worker iniciado durante a jornada", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "E-mail" }).fill("manager-alpha@koinon.invalid");
    await page.getByLabel("Senha").fill(password!);
    await page.getByRole("button", { name: "Entrar com segurança" }).click();
    await expect(page).toHaveURL(/\/area/, { timeout: 20_000 });
    await page.goto(`/area/comunicacao?org=${alpha}`, { waitUntil: "networkidle" });
    await page.getByRole("tab", { name: "Campanhas" }).click();
    await page.getByLabel("Nome da campanha").fill("Agenda sintética Evolution");
    await page.getByLabel("Conexão Evolution").selectOption({ label: "5511970000092 · conectado" });
    await page.getByLabel("Finalidade").selectOption("eventos");
    await page.getByLabel("Mensagem").fill("Convite sintético para {primeiro_nome}");
    await page.getByRole("button", { name: "Avançar" }).click();
    await page.getByRole("checkbox", { name: /Pessoa Central Sintética/ }).check();
    await page.getByRole("checkbox", { name: /Sem Consentimento Central/ }).check();
    await page.getByRole("button", { name: "Avançar" }).click();
    await page.getByRole("button", { name: "Agendar", exact: true }).click();
    const localTime = new Date(Date.now() + 8 * 60_000);
    const value = `${localTime.getFullYear()}-${String(localTime.getMonth()+1).padStart(2,"0")}-${String(localTime.getDate()).padStart(2,"0")}T${String(localTime.getHours()).padStart(2,"0")}:${String(localTime.getMinutes()).padStart(2,"0")}`;
    await page.getByLabel(/Data e horário/).fill(value);
    await page.getByRole("button", { name: "Salvar rascunho" }).click();
    await expect(page.getByText("Rascunho salvo. Nenhuma mensagem foi colocada na fila.")).toBeVisible();
    await page.getByRole("button", { name: "Revisar destinatários" }).click();
    await expect(page.getByRole("heading", { name: "Revise antes de autorizar" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Revisão da campanha" }).getByText("2", { exact: true })).toBeVisible();
    // Editar depois de revisar descarta a revisão; a etapa 4 salva e confere de novo.
    await page.getByRole("button", { name: "Mensagem", exact: true }).click();
    await page.getByLabel("Mensagem").fill("Convite sintético atualizado para {primeiro_nome}");
    await expect(page.getByRole("button", { name: "Confirmar agendamento" })).toHaveCount(0);
    await page.getByRole("button", { name: "Revisão", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Revise antes de autorizar" })).toBeVisible();
    await expect(page.locator(".cc-summary")).toContainText("Convite sintético atualizado");
    await page.getByRole("button", { name: "Confirmar agendamento" }).click();
    await expect(page.getByText(/Ao confirmar, os itens elegíveis poderão ser processados/)).toBeVisible();
    await page.getByRole("button", { name: "Confirmar operação" }).click();
    await expect(page.getByRole("status").getByText("Campanha autorizada e agendada.")).toBeVisible();
    await expect(page.getByText("Agendada", { exact: true })).toBeVisible();
  });
});
