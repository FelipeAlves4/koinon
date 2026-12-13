import { expect, test, type Page } from "@playwright/test";

// Synthetic data only. The Mock provider is the only provider: no real WhatsApp, no real send.
const alpha = "11111111-1111-4111-8111-111111111111";
const authorized = "e3000000-0000-4000-8000-000000000001";
const withoutConsent = "e3000000-0000-4000-8000-000000000002";
const password = process.env.E2E_PASSWORD;
const apiUrl = process.env.API_URL;
const anonKey = process.env.ANON_KEY;
const origin = process.env.E2E_ORIGIN ?? "http://localhost:3000";
const base = `/api/v1/communication/organizations/${alpha}/channels`;

test.describe("Central de Comunicação (Fase 02) com Mock persistente e dados sintéticos", () => {
  test.skip(!password || !apiUrl || !anonKey || process.env.KOINON_WHATSAPP_CENTER_UI_ENABLED !== "true",
    "Pilha Supabase descartável ou Central não configurada");
  test.describe.configure({ mode: "serial" });

  async function login(page: Page, email: string) {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "E-mail" }).fill(email);
    await page.getByLabel("Senha").fill(password!);
    await page.getByRole("button", { name: "Entrar com segurança" }).click();
    await expect(page).toHaveURL(/\/area/);
  }

  test("jornada completa: criar, parear, enviar, receber recibo, recarregar, desconectar e isolar", async ({ page, browser }, info) => {
    // 1-2. Manager A signs in and reaches the Central from the Comunicação area.
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/comunicacao?org=${alpha}`);
    await page.getByRole("link", { name: "Abrir a Central" }).click();
    await expect(page.getByRole("tablist", { name: "Seções da Central de Comunicação" })).toBeVisible();
    await expect(page.getByText("Nenhuma conexão ainda")).toBeVisible();

    // 3. Create the Mock connection.
    await page.getByRole("tab", { name: "Conexões" }).click();
    await page.getByRole("button", { name: "Criar conexão simulada" }).click();
    await expect(page.getByText("Aguardando pareamento").first()).toBeVisible();
    await expect(page.getByText("Conexão de demonstração: não usa um número real.")).toBeVisible();

    // 4. Request pairing: the QR is clearly a simulated demonstration.
    await page.getByRole("button", { name: "Parear" }).click();
    const dialog = page.getByRole("dialog", { name: "Parear conexão" });
    await expect(dialog.getByText("QR SIMULADO — demonstração.")).toBeVisible();
    await expect(dialog.getByRole("img", { name: "Código de pareamento de demonstração" })).toBeVisible();

    // 5. Complete the simulated pairing.
    await dialog.getByRole("button", { name: "Concluir pareamento simulado" }).click();
    await expect(dialog.getByText(/nenhum WhatsApp real foi conectado/)).toBeVisible();
    await dialog.getByRole("button", { name: "Concluir", exact: true }).click();
    await expect(page.locator(".cc-badge", { hasText: "Conectado" }).first()).toBeVisible();

    // 6-9. Only authorized people are offered; write, review and confirm (double click sends once).
    await page.getByRole("tab", { name: "Mensagens" }).click();
    const recipient = page.getByLabel("Destinatário autorizado");
    await expect(recipient.locator("option", { hasText: "Pessoa Central Sintética" })).toHaveCount(1);
    await expect(recipient.locator("option", { hasText: "Sem Consentimento Central" })).toHaveCount(0);
    await recipient.selectOption({ label: "Pessoa Central Sintética" });
    await page.getByLabel("Mensagem", { exact: true }).fill("Mensagem sintética de teste");
    await expect(page.getByText("Pré-visualização para Pessoa Central Sintética")).toBeVisible();
    await page.getByRole("button", { name: "Revisar envio" }).click();
    await page.getByRole("button", { name: "Confirmar envio simulado" }).dblclick();
    await expect(page.getByText("Envio simulado registrado. Nenhuma mensagem real foi enviada.")).toBeVisible();

    // 10. The persisted record: one message, accepted, no text stored.
    const rows = page.locator(".cc-messages li");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Aceita");
    await expect(rows.first()).toContainText("Texto não armazenado");
    const listed = await (await page.request.get(`${base}`)).json() as { items: { id: string }[] };
    const channelId = listed.items[0].id;
    const stored = await page.request.get(`${base}/${channelId}/messages`);
    expect(await stored.text()).not.toContain("Mensagem sintética de teste");

    // 11-12. Simulate the delivery receipt and see the new state.
    await rows.first().getByRole("button", { name: "Entregue" }).click();
    await expect(rows.first()).toContainText("Entregue");
    await page.screenshot({ path: info.outputPath("whatsapp-center-desktop.png"), fullPage: true });

    // 13-14. Reload: connection and history persist (state lives in PostgreSQL, not in memory).
    await page.reload();
    await page.getByRole("tab", { name: "Conexões" }).click();
    await expect(page.locator(".cc-badge", { hasText: "Conectado" }).first()).toBeVisible();
    await page.getByRole("tab", { name: "Mensagens" }).click();
    await expect(page.locator(".cc-messages li").first()).toContainText("Entregue");
    await page.getByRole("tab", { name: "Atividade" }).click();
    await expect(page.locator(".cc-timeline").getByText("Mensagem entregue")).toBeVisible();
    await page.getByRole("tab", { name: "Visão geral" }).click();
    await expect(page.getByText("Entregues", { exact: true })).toBeVisible();

    // Extra: key reuse with other content conflicts; a person without consent is refused.
    const headers = { origin, "content-type": "application/json", "idempotency-key": "e2e-key-0000001" };
    const first = await page.request.post(`${base}/${channelId}/messages`, { headers, data: { personId: authorized, text: "um", purpose: "comunicados" } });
    expect(first.status()).toBe(202);
    const conflict = await page.request.post(`${base}/${channelId}/messages`, { headers, data: { personId: authorized, text: "dois", purpose: "comunicados" } });
    expect(conflict.status()).toBe(409);
    expect(await conflict.json()).toEqual({ error: "idempotency_conflict" });
    const refused = await page.request.post(`${base}/${channelId}/messages`, {
      headers: { ...headers, "idempotency-key": "e2e-key-0000002" },
      data: { personId: withoutConsent, text: "oi", purpose: "comunicados" },
    });
    expect(refused.status()).toBe(422);
    expect(await refused.json()).toEqual({ error: "recipient_not_authorized" });
    const crossSite = await page.request.post(`${base}/${channelId}/disconnect`, { headers: { origin: "https://evil.example" } });
    expect(crossSite.status()).toBe(403);

    // Mobile layout of the Central.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("tab", { name: "Conexões" }).click();
    await expect(page.getByRole("button", { name: "Desconectar" })).toBeVisible();
    await page.screenshot({ path: info.outputPath("whatsapp-center-mobile.png"), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 720 });

    // 15-16. Disconnect with confirmation.
    await page.getByRole("button", { name: "Desconectar" }).click();
    await expect(page.getByText("Desconectar esta conexão?")).toBeVisible();
    await page.getByRole("button", { name: "Sim, desconectar" }).click();
    await expect(page.locator(".cc-badge", { hasText: "Desconectado" }).first()).toBeVisible();

    // 17-18. Manager B (another church) is denied everything of organization A.
    const other = await browser.newContext({ baseURL: origin });
    const second = await other.newPage();
    await login(second, "manager-beta@koinon.invalid");
    for (const path of [base, `${base}/${channelId}`, `${base}/${channelId}/messages`, `${base}/${channelId}/events`, `${base}/${channelId}/summary`]) {
      expect((await second.request.get(path)).status(), path).toBe(403);
    }
    const attack = await second.request.post(`${base}/${channelId}/messages`, {
      headers: { origin, "content-type": "application/json", "idempotency-key": "e2e-key-cross-01" },
      data: { personId: authorized, text: "invasão", purpose: "comunicados" },
    });
    expect(attack.status()).toBe(403);
    await other.close();
  });
});
