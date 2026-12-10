import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// Homologação em CI (koinon-hml real): fluxos do gestor pela origem HTTPS simulada. Só dados sintéticos; WhatsApp somente Mock.
// Os fluxos de jornada (inserir, reinserir, mudar de etapa, recarregar) e da Central (pareamento Mock, envio simulado, isolamento)
// vêm dos testes existentes px05-journeys-persisted.spec.ts e communication-center.spec.ts, executados na mesma corrida.
const alpha = "11111111-1111-4111-8111-111111111111";
const beta = "22222222-2222-4222-8222-222222222222";
const password = process.env.E2E_PASSWORD;
const run = String(Date.now()).slice(-6);
const nameA = `Visitante HML ${run} A`;
const nameB = `Visitante HML ${run} B`;
const phone = `+5511970${run}`;
let personId = "";

function save(name: string, data: unknown) {
  fs.mkdirSync("test-results/hml-evidence", { recursive: true });
  fs.writeFileSync(`test-results/hml-evidence/${name}.json`, JSON.stringify(data, null, 1));
}

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await page.getByLabel("Senha").fill(password!);
  await page.getByRole("button", { name: "Entrar com segurança" }).click();
  await expect(page).toHaveURL(/\/area/);
}

test.describe("Homologação koinon-hml · fluxos do gestor", () => {
  test.skip(!password, "Senha sintética não definida");
  test.describe.configure({ mode: "serial" });

  test("borda HTTPS: /login, cabeçalhos e redirecionamento sem sessão", async ({ request }) => {
    const login = await request.get("/login");
    expect(login.status()).toBe(200);
    const headers = login.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    const area = await request.get("/area", { maxRedirects: 0 });
    expect([302, 303, 307, 308]).toContain(area.status());
    expect(area.headers()["location"] ?? "").toContain("/login");
    // Sem sessão, a API de comunicação (BFF → Flask) responde 401 e a de outra origem é recusada pelo CSRF.
    const channels = `/api/v1/communication/organizations/${alpha}/channels`;
    expect((await request.get(channels)).status()).toBe(401);
    const cross = await request.post(`${channels}/00000000-0000-4000-8000-000000000000/disconnect`, { headers: { origin: "https://evil.example" } });
    expect(cross.status()).toBe(403);
    save("edge-headers", { login: { status: login.status(), "x-content-type-options": headers["x-content-type-options"], "x-frame-options": headers["x-frame-options"], "referrer-policy": headers["referrer-policy"] }, area: { status: area.status(), location: area.headers()["location"] }, csrfCrossOrigin: cross.status() });
  });

  test("login do gestor, cookies de sessão e Visão geral", async ({ page, context }) => {
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area?org=${alpha}`);
    await expect(page.getByRole("heading", { name: "Visão geral", level: 1 })).toBeVisible();
    await expect(page.locator(".area-header-context strong")).toHaveText("Comunidade Alfa Sintética");
    const cookies = (await context.cookies()).filter((c) => c.name.startsWith("sb-"));
    expect(cookies.length).toBeGreaterThan(0);
    for (const c of cookies) expect(c.domain).toContain(new URL(process.env.E2E_ORIGIN!).hostname);
    save("session-cookies", cookies.map(({ name, domain, path, httpOnly, secure, sameSite, expires }) => ({ name: name.replace(/\.\d+$/, ".N"), domain, path, httpOnly, secure, sameSite, expires: expires > 0 ? "com validade" : "sessão" })));
    // O Flask recebe o JWT do cookie pelo BFF e o valida: a Central responde 200 para o gestor da Alfa.
    expect((await page.request.get(`/api/v1/communication/organizations/${alpha}/channels`)).status()).toBe(200);
  });

  test("cadastro de visitante, contato duplicado, confirmação, perfil e persistência", async ({ page }) => {
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/pessoas?org=${alpha}&novo=visitante`);
    const dialog = page.getByRole("dialog", { name: "Novo visitante" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox", { name: /Nome/ }).fill(nameA);
    await dialog.getByRole("textbox", { name: /Telefone/ }).fill(phone);
    await dialog.getByRole("button", { name: "Cadastrar visitante" }).click();
    await expect(dialog.getByText("Visitante cadastrado")).toBeVisible();
    // Outro visitante com o MESMO contato: aviso de possível cadastro existente, sem criar às cegas.
    await dialog.getByRole("button", { name: "Cadastrar outro visitante" }).click();
    await dialog.getByRole("textbox", { name: /Nome/ }).fill(nameB);
    await dialog.getByRole("textbox", { name: /Telefone/ }).fill(phone);
    await dialog.getByRole("button", { name: "Cadastrar visitante" }).click();
    await expect(dialog.getByText("Possível cadastro existente")).toBeVisible();
    await expect(dialog.getByText(nameB)).toHaveCount(0);
    // Confirmação do contato compartilhado.
    await dialog.getByRole("button", { name: "Cadastrar mesmo assim" }).click();
    await expect(dialog.getByText("Visitante cadastrado")).toBeVisible();
    // As duas pessoas existem, com o mesmo telefone.
    await page.goto(`/area/pessoas?org=${alpha}&q=${encodeURIComponent(`Visitante HML ${run}`)}`);
    await expect(page.getByRole("link", { name: nameA }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: nameB }).first()).toBeVisible();
    // Perfil e recarga.
    await page.getByRole("link", { name: nameA }).first().click();
    await expect(page.getByRole("heading", { name: nameA })).toBeVisible();
    personId = /\/area\/pessoas\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? "";
    expect(personId).toMatch(/^[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { name: "Visão geral", level: 3 })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: nameA })).toBeVisible();
  });

  test("isolamento: o gestor da Beta não alcança a pessoa da Alfa", async ({ page }) => {
    expect(personId).not.toBe("");
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/pessoas?org=${beta}&q=${encodeURIComponent(`Visitante HML ${run}`)}`);
    await expect(page.getByText(nameA)).toHaveCount(0);
    for (const org of [alpha, beta]) {
      await page.goto(`/area/pessoas/${personId}?org=${org}`);
      await expect(page.getByRole("heading", { name: nameA })).toHaveCount(0);
      await expect(page.getByText(phone)).toHaveCount(0);
    }
    expect((await page.request.get(`/api/v1/communication/organizations/${alpha}/channels`)).status()).toBe(403);
  });

  test("logout encerra a sessão e as rotas voltam ao login", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area?org=${alpha}`);
    await page.getByRole("button", { name: "Mais" }).click();
    await page.getByRole("button", { name: "Sair deste dispositivo" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.goto("/area");
    await expect(page).toHaveURL(/\/login/);
    const remaining = (await context.cookies()).filter((c) => c.name.startsWith("sb-") && c.value);
    save("logout-cookies", { sessionCookiesAfterLogout: remaining.length });
    expect(remaining.length).toBe(0);
    expect((await page.request.get(`/api/v1/communication/organizations/${alpha}/channels`)).status()).toBe(401);
  });
});
