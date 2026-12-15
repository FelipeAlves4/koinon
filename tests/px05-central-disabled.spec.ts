import { expect, test } from "@playwright/test";

// PX 05 · Central integrada desligada. A tela legada de modelos permanece disponível; ações WhatsApp ficam indisponíveis.
// Roda sem KOINON_WHATSAPP_CENTER_UI_ENABLED em servidor separado, com flags padrão intactas.
// Prova: fallback legado, sem ações operacionais da Central, chamadas de comunicação/simulação ou segredos na página.
const alpha = "11111111-1111-4111-8111-111111111111";
const password = process.env.E2E_PASSWORD;

test.describe("PX 05 · Central de Comunicação desligada", () => {
  test.skip(!password || process.env.KOINON_WHATSAPP_CENTER_UI_ENABLED === "true", "Precisa da pilha descartável e da flag desligada");

  test("rota direta mostra estado informativo e nenhuma ação operacional", async ({ page }) => {
    const communicationRequests: string[] = [];
    page.on("request", r => { if (/\/api\/v1\/communication\//.test(r.url())) communicationRequests.push(`${r.method()} ${r.url()}`); });
    await page.goto("/login");
    await page.getByRole("textbox", { name: "E-mail" }).fill("manager-alpha@koinon.invalid");
    await page.getByLabel("Senha").fill(password!);
    await page.getByRole("button", { name: "Entrar com segurança" }).click();
    await expect(page).toHaveURL(/\/area/);
    await page.goto(`/area/comunicacao/central?org=${alpha}`, { waitUntil: "networkidle" });
    // The canonical route intentionally preserves the internal template editor when the integrated Center is off.
    await expect(page.getByRole("heading", { name: "Mensagens com intenção, revisão humana." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Novo modelo" })).toBeVisible();
    for (const name of ["Criar conexão", "Parear", "Enviar mensagem", "Revisar envio", "Concluir pareamento simulado"]) await expect(page.getByRole("button", { name })).toHaveCount(0);
    await expect(page.getByRole("tablist")).toHaveCount(0);
    expect(communicationRequests).toEqual([]);
    const text = (await page.locator("body").innerText()) + (await page.content());
    expect(text).not.toMatch(/KOINON_[A-Z_]+=|SALMO23-SIMULATED|QR SIMULADO|idempotency|secret|token/i);
  });

  test("a API do BFF responde não encontrado, sem expor canais, e o link de entrada não aparece em Comunicação", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "E-mail" }).fill("manager-alpha@koinon.invalid");
    await page.getByLabel("Senha").fill(password!);
    await page.getByRole("button", { name: "Entrar com segurança" }).click();
    await expect(page).toHaveURL(/\/area/);
    const base = `/api/v1/communication/organizations/${alpha}/channels`;
    const list = await page.request.get(base);
    expect(list.status()).toBe(404);
    expect(await list.text()).not.toMatch(/"items"|provider/);
    const simulate = await page.request.post(`${base}/00000000-0000-4000-8000-000000000000/simulate`, { headers: { origin: "http://localhost:3000", "content-type": "application/json" }, data: { kind: "complete_pairing" } });
    expect(simulate.status()).toBe(404);
    await page.goto(`/area/comunicacao?org=${alpha}`);
    await expect(page.locator('a[href*="/comunicacao/central"]')).toHaveCount(0);
  });
});
