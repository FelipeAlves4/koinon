import { expect, test, type Page } from "@playwright/test";

// PX 04: jornadas reais com dados sintéticos na pilha descartável (cadastro rápido de visitante e Perfil).
const alpha = "11111111-1111-4111-8111-111111111111";
const beta = "22222222-2222-4222-8222-222222222222";
const password = process.env.E2E_PASSWORD;

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await page.getByLabel("Senha").fill(password!);
  await page.getByRole("button", { name: "Entrar com segurança" }).click();
  await expect(page).toHaveURL(/\/area/);
}

test.describe("PX 04 · cadastro rápido de visitante", () => {
  test.skip(!password, "Pilha Supabase descartável não configurada");
  test.describe.configure({ mode: "serial" });

  for (const width of [320, 390]) {
    test(`Novo visitante abre direto o cadastro, valida, não duplica e persiste a ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const stamp = Date.now().toString().slice(-8);
      const name = `Visitante PX04 ${width} ${stamp}`;
      await login(page, "manager-beta@koinon.invalid");
      await page.goto(`/area?org=${beta}`);
      // A ação principal está no topo e leva direto ao cadastro (um toque, sem tela intermediária).
      const open = page.getByRole("link", { name: "Novo visitante" });
      const box = await open.boundingBox();
      expect(box!.y).toBeLessThan(500);
      expect(box!.height).toBeGreaterThanOrEqual(43.9);
      await open.click();
      const dialog = page.getByRole("dialog", { name: "Novo visitante" });
      await expect(dialog).toBeVisible();
      // Autofoco no nome; telefone com teclado numérico; situação e e-mail ficam recolhidos mas existem.
      await expect(dialog.getByRole("textbox", { name: /Nome/ })).toBeFocused();
      const phone = dialog.getByRole("textbox", { name: "Telefone opcional" });
      await expect(phone).toHaveAttribute("inputmode", "tel");
      await expect(phone).toHaveAttribute("autocomplete", "tel");
      await expect(dialog.getByRole("combobox", { name: /Congregação/ })).toBeVisible();
      await expect(dialog.getByRole("combobox", { name: /Situação/ })).toBeHidden();
      await dialog.getByText("Mais dados (opcional)").click();
      await expect(dialog.getByRole("combobox", { name: /Situação/ })).toHaveValue("visitante");
      await expect(dialog.getByRole("textbox", { name: "E-mail opcional" })).toHaveAttribute("inputmode", "email");
      // Nome continua obrigatório: sem nome o envio não acontece e o campo fica inválido.
      await dialog.getByRole("button", { name: "Cadastrar visitante" }).click();
      expect(await dialog.getByRole("textbox", { name: /Nome/ }).evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
      await expect(dialog).toBeVisible();
      // Telefone inválido não passa.
      await dialog.getByRole("textbox", { name: /Nome/ }).fill(name);
      await phone.fill("123");
      await dialog.getByRole("button", { name: "Cadastrar visitante" }).click();
      // PX 06: a regra única vive no servidor e responde no próprio formulário, sem tela de erro.
      await expect(dialog.getByText(/Telefone inválido/)).toBeVisible();
      // Salvar: dois cliques rápidos não criam duas pessoas.
      await phone.fill(`+55119${stamp}`);
      await dialog.getByRole("button", { name: "Cadastrar visitante" }).dblclick();
      await expect(dialog.getByText("Visitante cadastrado")).toBeVisible();
      await expect(dialog.getByText(/Nenhuma autorização de mensagens foi registrada/)).toBeVisible();
      // Cadastrar outro: formulário limpo e foco no nome.
      await dialog.getByRole("button", { name: "Cadastrar outro visitante" }).click();
      await expect(dialog.getByRole("textbox", { name: /Nome/ })).toHaveValue("");
      await dialog.getByRole("button", { name: "Cancelar" }).click();
      await expect(dialog).toBeHidden();
      // Persistência: exatamente uma pessoa com esse nome, como visitante.
      await page.goto(`/area/pessoas?org=${beta}&q=${encodeURIComponent(name)}`);
      await expect(page.locator(".people-v2-name", { hasText: name })).toHaveCount(1);
      // Cadastrar não concede consentimento.
      await page.locator(".people-v2-name", { hasText: name }).click();
      await expect(page).toHaveURL(/\/area\/pessoas\/[0-9a-f-]{36}/);
      const profile = new URL(page.url()).pathname;
      await page.goto("about:blank"); // link profundo de verdade, não só troca de âncora
      await page.goto(`${profile}?org=${beta}#consentimentos`);
      const consent = page.locator("#consentimentos");
      await expect(consent).toBeVisible();
      await expect(consent.getByText("Não autorizado")).toHaveCount(3);
    });
  }

  test("o cadastro completo (Nova pessoa) segue com todos os campos à vista", async ({ page }) => {
    await login(page, "manager-beta@koinon.invalid");
    await page.goto(`/area/pessoas?org=${beta}`);
    await page.getByRole("button", { name: "Nova pessoa" }).click();
    const dialog = page.getByRole("dialog", { name: "Cadastrar pessoa" });
    await expect(dialog.getByRole("combobox", { name: /Situação/ })).toBeVisible();
    await expect(dialog.getByRole("combobox", { name: /Congregação/ })).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "Telefone opcional" })).toBeVisible();
    await expect(dialog.getByRole("textbox", { name: "E-mail opcional" })).toBeVisible();
  });
});

test.describe("PX 04 · Perfil individual", () => {
  test.skip(!password, "Pilha Supabase descartável não configurada");
  const sections = ["visao", "cadastro", "visitas", "acompanhamento", "jornadas", "tarefas", "comunicacao", "consentimentos", "historico"];

  async function profilePath(page: Page) {
    await login(page, "manager-alpha@koinon.invalid");
    await page.goto(`/area/pessoas?org=${alpha}`);
    const href = await page.locator('a[href^="/area/pessoas/"]').first().getAttribute("href");
    return new URL(href!, "http://localhost:3000").pathname;
  }

  test("celular: uma seção por vez, links profundos e barra fixa", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    const path = await profilePath(page);
    await page.goto(`${path}?org=${alpha}`);
    await expect(page.locator("#visao")).toBeVisible();
    await expect(page.locator("#tarefas")).toBeHidden();
    const nav = page.getByRole("navigation", { name: "Seções do perfil" });
    await nav.getByRole("link", { name: "Tarefas" }).click();
    await expect(page).toHaveURL(/#tarefas$/);
    await expect(page.locator("#tarefas")).toBeVisible();
    await expect(page.locator("#visao")).toBeHidden();
    // Link profundo direto.
    await page.goto(`${path}?org=${alpha}#consentimentos`);
    await expect(page.locator("#consentimentos")).toBeVisible();
    await expect(page.locator("#visao")).toBeHidden();
    // Todas as seções continuam alcançáveis pela barra, cada uma em um toque.
    for (const id of sections) {
      await page.goto(`${path}?org=${alpha}`);
      await nav.locator(`a[href="#${id}"]`).click();
      await expect(page.locator(`#${id}`)).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test("desktop: todas as seções continuam visíveis", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const path = await profilePath(page);
    await page.goto(`${path}?org=${alpha}`);
    for (const id of sections) await expect(page.locator(`#${id}`)).toBeVisible();
  });
});
