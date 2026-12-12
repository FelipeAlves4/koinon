import { expect, test, type Page } from "@playwright/test";

// Esta suíte trata do próprio banner: parte de um navegador que ainda não escolheu (a config global já traz a escolha).
test.use({ storageState: { cookies: [], origins: [] } });

// LEGAL 01: páginas públicas, banner de cookies e central de preferências. Não precisa de backend nem de login.
const ROUTES = [
  ["/privacidade", "Política de Privacidade"],
  ["/termos-de-uso", "Termos de Uso"],
  ["/cookies", "Política de Cookies"],
  ["/exclusao-de-dados", "Exclusão de dados e direitos do titular"],
] as const;
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const consentCookie = (page: Page) => page.context().cookies().then(list => list.find(item => item.name === "s23_consent"));
const SIDEBAR_KEY = "koinon:workspace:sidebar-collapsed:v1";

for (const [route, title] of ROUTES) {
  test(`${route} é pública, com sumário, versão e vigência`, async ({ page }) => {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe(route);
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText(/Versão:/)).toBeVisible();
    await expect(page.getByText(/Vigência:/)).toBeVisible();
    await expect(page.getByText("Minuta em revisão")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Sumário" }).getByRole("link").first()).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Documentos legais" }).first().getByRole("link", { name: "Privacidade" })).toBeVisible();
    await expect(page.getByText(/Histórico de versões/)).toBeVisible();
  });
}

test("versão inexistente devolve 404", async ({ page }) => {
  expect((await page.goto("/privacidade?versao=9.9.9"))?.status()).toBe(404);
});

test("login e página inicial têm os links dos documentos", async ({ page }) => {
  for (const route of ["/login", "/"]) {
    await page.goto(route);
    const nav = page.getByRole("navigation", { name: "Documentos legais" }).first();
    for (const name of ["Privacidade", "Termos de Uso", "Cookies", "Exclusão de dados"]) await expect(nav.getByRole("link", { name })).toBeVisible();
    await expect(nav.getByRole("button", { name: "Preferências de cookies" })).toBeVisible();
  }
});

test.describe("banner de cookies", () => {
  test("aparece com o texto e as três ações, e aceitar e recusar têm o mesmo destaque", async ({ page }) => {
    await page.goto("/login");
    const banner = page.getByRole("region", { name: "Aviso de cookies" });
    await expect(banner).toContainText("Sua privacidade importa. Utilizamos cookies necessários para o funcionamento seguro da plataforma. Com sua autorização, também podemos utilizar cookies opcionais para melhorar sua experiência.");
    const accept = banner.getByRole("button", { name: "Aceitar todos" }), refuse = banner.getByRole("button", { name: "Recusar opcionais" });
    await expect(banner.getByRole("button", { name: "Personalizar preferências" })).toBeVisible();
    await expect(banner.getByRole("link", { name: "Política de Cookies" })).toHaveAttribute("href", "/cookies");
    const [a, r] = await Promise.all([accept.boundingBox(), refuse.boundingBox()]);
    expect(Math.abs(a!.width - r!.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(a!.height - r!.height)).toBeLessThanOrEqual(1);
    expect(await accept.evaluate(el => getComputedStyle(el).backgroundColor)).toBe(await refuse.evaluate(el => getComputedStyle(el).backgroundColor));
    // Nada opcional antes da autorização.
    expect(await consentCookie(page)).toBeUndefined();
    expect(await page.evaluate(key => window.localStorage.getItem(key), SIDEBAR_KEY)).toBeNull();
  });

  test("recusar mantém os opcionais desligados, não bloqueia o acesso e é lembrado", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Recusar opcionais" }).click();
    await expect(page.getByRole("region", { name: "Aviso de cookies" })).toHaveCount(0);
    const cookie = await consentCookie(page);
    expect(decodeURIComponent(cookie!.value)).toContain('"p":0');
    await expect(page.getByRole("heading", { name: "Bem-vindo ao Salmo23" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("region", { name: "Aviso de cookies" })).toHaveCount(0);
  });

  test("personalizar começa desativado; salvar liga; revogar pelo rodapé apaga o item opcional", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Personalizar preferências" }).click();
    const dialog = page.getByRole("dialog", { name: "Preferências de cookies" });
    const optional = dialog.getByRole("checkbox", { name: /Preferências opcionais/ });
    await expect(optional).not.toBeChecked();
    await expect(dialog.getByText("Sempre ativos")).toBeVisible();
    await expect(dialog.getByText(/análise de desempenho|marketing/i)).toContainText("Não usamos cookies de análise de desempenho nem de marketing");
    await optional.check();
    await dialog.getByRole("button", { name: "Salvar preferências" }).click();
    expect(decodeURIComponent((await consentCookie(page))!.value)).toContain('"p":1');
    await page.evaluate(key => window.localStorage.setItem(key, "true"), SIDEBAR_KEY);

    await page.getByRole("navigation", { name: "Documentos legais" }).first().getByRole("button", { name: "Preferências de cookies" }).click();
    await expect(page.getByRole("checkbox", { name: /Preferências opcionais/ })).toBeChecked();
    await page.getByRole("checkbox", { name: /Preferências opcionais/ }).uncheck();
    await page.getByRole("button", { name: "Salvar preferências" }).click();
    expect(decodeURIComponent((await consentCookie(page))!.value)).toContain('"p":0');
    expect(await page.evaluate(key => window.localStorage.getItem(key), SIDEBAR_KEY)).toBeNull();
  });
});

for (const width of [320, 390]) {
  test(`páginas legais e banner sem rolagem lateral a ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const [route] of ROUTES) {
      await page.goto(route);
      expect(await overflow(page)).toBeLessThanOrEqual(1);
    }
    const banner = page.getByRole("region", { name: "Aviso de cookies" });
    await expect(banner).toBeVisible();
    const box = await banner.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  });
}

test.describe("prévia do aceite (somente desenvolvimento)", () => {
  test("marcações desmarcadas, links para os documentos, botão e nenhum registro", async ({ page }) => {
    await page.goto("/visual-test/aceite");
    const terms = page.getByRole("checkbox", { name: /Li e concordo com os Termos de Uso/ }), privacy = page.getByRole("checkbox", { name: /Declaro que estou ciente da Política de Privacidade/ });
    await expect(terms).not.toBeChecked();
    await expect(privacy).not.toBeChecked();
    for (const [name, href] of [["Termos de Uso", "/termos-de-uso"], ["Política de Privacidade", "/privacidade"]] as const) {
      const link = page.getByRole("link", { name, exact: true }).first();
      await expect(link).toHaveAttribute("href", href);
      await expect(link).toHaveAttribute("target", "_blank");
    }
    await expect(page.getByText(/não é um consentimento para todos os tratamentos/)).toBeVisible();
    // Sem marcar, o navegador barra o envio.
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page).toHaveURL(/\/visual-test\/aceite$/);
    // Ao abrir um documento em outra aba, o que foi marcado permanece.
    await terms.check();
    const [popup] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: "Política de Privacidade", exact: true }).first().click()]);
    await popup.close();
    await expect(terms).toBeChecked();
    await privacy.check();
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByText(/Nada foi registrado/)).toBeVisible();
  });

  for (const [label, width] of [["celular", 390], ["celular pequeno", 320], ["desktop", 1280]] as const) {
    test(`responsiva no ${label}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/visual-test/aceite");
      await expect(page.getByRole("button", { name: "Continuar" })).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(1);
      expect((await page.getByRole("button", { name: "Continuar" }).boundingBox())!.height).toBeGreaterThanOrEqual(40);
    });
  }
});
