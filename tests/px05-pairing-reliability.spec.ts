import { expect, test, type Page } from "@playwright/test";

// PX 05 · confiabilidade do pareamento (simulado). Determinístico: relógio controlado pelo Playwright e falhas injetadas
// pela API em memória da rota de desenvolvimento /visual-test/central. Sem rede, sem backend, sem WhatsApp real.
type Cfg = Partial<{ failPairing: number; failGet: number; ttlMs: number; getDelayMs: number; pairingDelayMs: number; connectOnGet: number }>;
type Calls = { pairing: number; get: number; inflight: number; maxInflight: number };

async function start(page: Page, cfg: Cfg = {}) {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.addInitScript((c) => {
    (window as unknown as { __cc: unknown }).__cc = { calls: { pairing: 0, get: 0, inflight: 0, maxInflight: 0 }, failPairing: 0, failGet: 0, ttlMs: 120_000, getDelayMs: 0, pairingDelayMs: 0, connectOnGet: 0, ...c };
  }, cfg);
  await page.clock.install({ time: new Date("2026-12-10T12:00:00Z") });
  await page.goto("/visual-test/central");
  // Antes da hidratação (servidor de desenvolvimento sob carga) o clique é ignorado: repete até surtir efeito.
  await expect(async () => { await page.getByRole("tab", { name: "Conexões" }).click(); await expect(page.getByRole("button", { name: "Criar conexão" })).toBeVisible({ timeout: 1500 }); }).toPass({ timeout: 20000 });
  await page.getByRole("button", { name: "Criar conexão" }).click();
  await expect(page.getByRole("button", { name: "Parear" })).toBeVisible();
  return errors;
}
const calls = (page: Page) => page.evaluate(() => (window as unknown as { __cc: { calls: Calls } }).__cc.calls);
const set = (page: Page, patch: Cfg) => page.evaluate(p => Object.assign((window as unknown as { __cc: object }).__cc, p), patch);
const dialog = (page: Page) => page.getByRole("dialog", { name: "Parear conexão" });
async function open(page: Page, ready = true) {
  await page.getByRole("button", { name: "Parear" }).click();
  await expect(dialog(page)).toBeVisible();
  if (ready) await expect(dialog(page).getByRole("img", { name: "QR Code de demonstração" })).toBeVisible();
}
const tick = async (page: Page, ms: number) => { await page.clock.runFor(ms); await page.evaluate(() => new Promise<void>(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); })); };

test.describe("PX 05 · pareamento: expiração, recuperação e cancelamento do polling", () => {
  test("pede o código uma vez e consulta o estado a cada 6 s, uma consulta por vez", async ({ page }) => {
    const errors = await start(page);
    // clock.install deixa o tempo correr junto com o real; parado, só tick() avança e os limites de 6 s são exatos.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await open(page);
    expect((await calls(page)).pairing).toBe(1);
    await tick(page, 5900); expect((await calls(page)).get).toBe(0);
    await tick(page, 200); await expect.poll(async () => (await calls(page)).get).toBe(1);
    await tick(page, 6000); await expect.poll(async () => (await calls(page)).get).toBe(2);
    expect((await calls(page)).maxInflight).toBe(1);
    await expect(dialog(page).getByText(/ocultará o QR Code em \d+s/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("o QR expira, some, e Novo QR Code gera outro código", async ({ page }) => {
    await start(page, { ttlMs: 10_000 });
    await open(page);
    const qr = dialog(page).getByRole("img", { name: "QR Code de demonstração" });
    await tick(page, 11_000);
    await expect(dialog(page).getByText(/QR Code expirou nesta tela/)).toBeVisible();
    await expect(qr).toBeHidden();
    await dialog(page).getByRole("button", { name: "Novo QR Code" }).click();
    await expect(qr).toBeVisible();
    expect((await calls(page)).pairing).toBe(2);
    await expect(dialog(page).getByText(/ocultará o QR Code em \d+s/)).toBeVisible();
  });

  test("serviço indisponível no pedido do código: mensagem, e Novo QR Code recupera", async ({ page }) => {
    await start(page, { failPairing: 1 });
    await open(page, false);
    await expect(dialog(page).getByRole("alert")).toBeVisible();
    await expect(dialog(page).getByRole("img", { name: "QR Code de demonstração" })).toBeHidden();
    await dialog(page).getByRole("button", { name: "Novo QR Code" }).click();
    await expect(dialog(page).getByRole("img", { name: "QR Code de demonstração" })).toBeVisible();
    await expect(dialog(page).getByRole("alert")).toBeHidden();
  });

  test("falhas temporárias na consulta não encerram o polling: ele segue e se recupera", async ({ page }) => {
    const errors = await start(page, { failGet: 2 });
    await open(page);
    for (const n of [1, 2, 3]) { await tick(page, 6000); await expect.poll(async () => (await calls(page)).get).toBe(n); }
    await expect(dialog(page)).toBeVisible();
    await tick(page, 6000); await expect.poll(async () => (await calls(page)).get).toBe(4);
    expect(errors.filter(e => !/503|Failed to load resource/.test(e))).toEqual([]);
  });

  test("fechar cancela o polling, devolve o foco ao botão e uma resposta atrasada não reabre nada", async ({ page }) => {
    const errors = await start(page, { getDelayMs: 4000 });
    await open(page);
    await tick(page, 6000); await expect.poll(async () => (await calls(page)).inflight).toBe(1); // consulta em voo
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Parear" })).toBeFocused();
    await expect.poll(async () => (await calls(page)).inflight).toBe(0); // a consulta em voo foi abortada
    const after = (await calls(page)).get;
    await tick(page, 600_000);
    expect((await calls(page)).get).toBe(after); // nenhuma consulta nova depois de fechar
    await expect(dialog(page)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test("resposta do pedido de código que chega depois do fechamento é ignorada", async ({ page }) => {
    const errors = await start(page, { pairingDelayMs: 5000 });
    await open(page, false);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toBeHidden();
    await tick(page, 6000);
    await expect(dialog(page)).toBeHidden();
    expect(errors).toEqual([]);
    // Reabrir funciona normalmente.
    await set(page, { pairingDelayMs: 0 });
    await open(page);
  });

  test("estado terminal (conectado) para o polling", async ({ page }) => {
    await start(page, { connectOnGet: 2 });
    await open(page);
    await tick(page, 6000); await expect.poll(async () => (await calls(page)).get).toBe(1);
    await tick(page, 6000);
    await expect(dialog(page).getByText(/Conectado\./)).toBeVisible();
    const after = (await calls(page)).get;
    await tick(page, 120_000);
    expect((await calls(page)).get).toBe(after);
  });

  test("reabrir o diálogo reinicia um único polling, sem consultas concorrentes", async ({ page }) => {
    await start(page);
    await open(page);
    await tick(page, 6000); await expect.poll(async () => (await calls(page)).get).toBe(1);
    await page.keyboard.press("Escape"); await expect(dialog(page)).toBeHidden();
    await open(page);
    expect((await calls(page)).pairing).toBe(2);
    await tick(page, 6000); await expect.poll(async () => (await calls(page)).get).toBe(2);
    await tick(page, 6000); await expect.poll(async () => (await calls(page)).get).toBe(3);
    expect((await calls(page)).maxInflight).toBe(1);
  });

  test("consulta lenta não gera uma segunda consulta em paralelo", async ({ page }) => {
    await start(page, { getDelayMs: 4000 });
    await open(page);
    await tick(page, 6000); await expect.poll(async () => (await calls(page)).get).toBe(1);
    await tick(page, 3000); // a primeira ainda não terminou
    expect((await calls(page)).get).toBe(1);
    expect((await calls(page)).maxInflight).toBe(1);
  });

  test("o polling para sozinho depois de 5 minutos", async ({ page }) => {
    await start(page);
    await open(page);
    await tick(page, 5 * 60_000 + 6000);
    const after = (await calls(page)).get;
    expect(after).toBe(50);
    await tick(page, 120_000);
    expect((await calls(page)).get).toBe(after);
  });
});
