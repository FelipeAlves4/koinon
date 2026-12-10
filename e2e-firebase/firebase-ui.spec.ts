// MOCKED: Firebase REST is intercepted here; Flask and Supabase are the fixture
// server. Popup providers (Google, Facebook) are only checked for presence.
import { expect, test, type BrowserContext, type Page, type TestInfo } from "@playwright/test";

const jwt = (payload: object) => `x.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.y`;

function idToken(email: string, ageSeconds = 0) {
  const now = Math.floor(Date.now() / 1000) - ageSeconds;
  return jwt({ iss: "https://securetoken.google.com/koinon-mock", aud: "koinon-mock", sub: email, user_id: email,
    iat: now, auth_time: now, exp: now + 3600, email, email_verified: !email.startsWith("unverified"),
    firebase: { sign_in_provider: "password", identities: {} } });
}

async function mockFirebase(context: BrowserContext) {
  let current = "pending@example.invalid";
  await context.route(/googleapis\.com|firebaseapp\.com|apis\.google\.com/, async route => {
    const url = route.request().url();
    const body = (() => { try { return route.request().postDataJSON() ?? {}; } catch { return {}; } })();
    if (typeof body.email === "string") current = body.email;
    const reply = (value: object, status = 200) => route.fulfill({ status, json: value, headers: { "Access-Control-Allow-Origin": "*" } });
    if (url.includes("accounts:signInWithPassword") || url.includes("accounts:signUp")) {
      if (body.password === "wrong-password") return reply({ error: { code: 400, message: "INVALID_LOGIN_CREDENTIALS" } }, 400);
      return reply({ idToken: idToken(current), refreshToken: "mock-refresh", expiresIn: "3600", localId: current, email: current });
    }
    if (url.includes("accounts:lookup")) return reply({ users: [{ localId: current, email: current, emailVerified: !current.startsWith("unverified"), createdAt: "1", lastLoginAt: "1", providerUserInfo: [{ providerId: "password", email: current, federatedId: current, rawId: current }] }] });
    if (url.includes("accounts:sendOobCode")) return reply({ email: current });
    if (url.includes("securetoken")) return reply({ access_token: idToken(current), id_token: idToken(current), refresh_token: "mock-refresh", expires_in: "3600", user_id: current });
    if (url.includes("recaptchaConfig")) return reply({});
    return route.abort();
  });
}

async function capture(page: Page, info: TestInfo, name: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "no horizontal overflow").toBeLessThanOrEqual(1);
  const clipped = await page.locator("button:visible").evaluateAll(buttons => buttons
    .filter(button => { const box = button.getBoundingClientRect(); return box.left < 0 || box.right > window.innerWidth + 1; })
    .map(button => button.textContent));
  expect(clipped, "no button outside the viewport").toEqual([]);
  // Every capture states what it is, so it cannot pass as provider homologation.
  await page.evaluate(() => {
    const label = document.createElement("div");
    label.id = "mock-label";
    label.textContent = "AMBIENTE CONTROLADO · MOCK · não é homologação";
    label.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#000;color:#fff;font:600 12px sans-serif;text-align:center;padding:6px";
    document.body.append(label);
  });
  const folder = process.env.KOINON_EVIDENCE ? "docs/evidence/auth-01c1" : info.outputDir;
  await page.screenshot({ path: `${folder}/${name}-${info.project.name}-mock.png`, fullPage: true });
  await page.evaluate(() => document.getElementById("mock-label")?.remove());
}

async function signInWithEmail(page: Page, email: string, password = "synthetic-password") {
  const panel = page.getByRole("region", { name: "Outras formas de acesso" });
  await panel.getByLabel("E-mail").fill(email);
  await panel.getByLabel("Senha").fill(password);
  await panel.getByRole("button", { name: "Entrar com e-mail" }).click();
}

async function openAccountMenu(page: Page, info: TestInfo) {
  if (info.project.name === "mobile") await page.getByRole("button", { name: "Mais", exact: true }).click();
  else await page.locator("summary", { hasText: "Minha conta" }).click();
}

const hasSessionCookie = async (context: BrowserContext) => (await context.cookies()).some(c => c.name === "koinon-fb");

test.beforeEach(async ({ context }) => { await mockFirebase(context); });

test("shows configured providers, recovery and credential errors", async ({ page }, info) => {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Continuar com Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuar com Facebook" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Apple/ })).toHaveCount(0);
  await capture(page, info, "login");

  await signInWithEmail(page, "pending@example.invalid", "wrong-password");
  await expect(page.getByText("E-mail ou senha inválidos.")).toBeVisible();
  await capture(page, info, "login-erro");

  await page.getByRole("button", { name: "Recuperar senha" }).click();
  await page.getByRole("region", { name: "Outras formas de acesso" }).getByLabel("E-mail").fill("pending@example.invalid");
  await page.getByRole("button", { name: "Enviar recuperação" }).click();
  await expect(page.getByText(/instruções de recuperação/)).toBeVisible();
  await capture(page, info, "recuperacao");
});

test("asks to verify the e-mail and reports a disabled identity", async ({ page, context }, info) => {
  await page.goto("/login");
  await signInWithEmail(page, "unverified@example.invalid");
  await expect(page.getByRole("button", { name: "Já confirmei meu e-mail" })).toBeVisible();
  expect(await hasSessionCookie(context)).toBe(false);
  await capture(page, info, "verificacao-email");

  await page.goto("/login");
  await signInWithEmail(page, "disabled@example.invalid");
  await expect(page.getByText(/Este acesso está desativado/)).toBeVisible();
  expect(await hasSessionCookie(context)).toBe(false);
});

test("pending access, then local logout clears the cookie and the SDK", async ({ page, context }, info) => {
  await page.goto("/login");
  await signInWithEmail(page, "pending@example.invalid");
  await expect(page.getByRole("heading", { name: "Acesso pendente" })).toBeVisible();
  await capture(page, info, "acesso-pendente");

  await page.getByRole("button", { name: "Sair deste dispositivo" }).click();
  await expect(page).toHaveURL(/\/login\?signedOut=firebase/);
  expect(await hasSessionCookie(context)).toBe(false);
  // With the SDK signed out, visiting a protected page cannot resume the session.
  await page.goto("/area");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: "Entrar com e-mail" })).toBeEnabled();
  expect(await hasSessionCookie(context)).toBe(false);
});

test("resumes an expired cookie and ends every open tab on logout", async ({ page, context }, info) => {
  await page.goto("/login");
  await signInWithEmail(page, "gestor@example.invalid");
  await expect(page).toHaveURL(/\/area$/);

  await context.addCookies([{ name: "koinon-fb", value: idToken("gestor@example.invalid", 7200), url: "http://localhost:3100", httpOnly: true, sameSite: "Lax" }]);
  await page.goto("/area/pessoas");
  await expect(page).toHaveURL(/\/area\/pessoas$/);

  const second = await context.newPage();
  await second.goto("/area");
  await openAccountMenu(page, info);
  await page.getByRole("button", { name: "Sair deste dispositivo" }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(second).toHaveURL(/\/login/);
  expect(await hasSessionCookie(context)).toBe(false);
});

test("shows the expired session message without an SDK session", async ({ page }, info) => {
  await page.goto("/area");
  await expect(page).toHaveURL(/error=expired/);
  await expect(page.getByText(/ela expirou/)).toBeVisible();
  await capture(page, info, "sessao-expirada");
});

test("warns when signing out everywhere fails", async ({ page, context }, info) => {
  await page.goto("/login");
  await signInWithEmail(page, "offline@example.invalid");
  await expect(page.getByRole("button", { name: "Sair de todos os dispositivos" })).toBeVisible();
  await page.getByRole("button", { name: "Sair de todos os dispositivos" }).click();
  await expect(page.getByText(/não foi possível encerrar as outras sessões/)).toBeVisible();
  expect(await hasSessionCookie(context)).toBe(false);
  await capture(page, info, "logout-global-falhou");
});

test("links a second method from the Supabase account and reports a conflict", async ({ page, context }, info) => {
  await page.goto("/login");
  const supabaseForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Entrar com segurança" }) });
  await supabaseForm.getByLabel("E-mail").fill("gestor@example.invalid");
  await supabaseForm.getByLabel("Senha").fill("synthetic-password");
  await supabaseForm.getByRole("button", { name: "Entrar com segurança" }).click();
  await expect(page).toHaveURL(/\/area$/);

  await page.goto("/area/conta");
  const email = page.locator("#firebase-email"), password = page.locator("#firebase-password");
  await email.fill("conflict@example.invalid"); await password.fill("synthetic-password");
  await page.getByRole("button", { name: "Entrar com e-mail" }).click();
  await expect(page.getByText(/já pertence a outra conta/)).toBeVisible();
  await capture(page, info, "vinculo-conflito");

  await email.fill("segundo@example.invalid"); await password.fill("synthetic-password");
  await page.getByRole("button", { name: "Entrar com e-mail" }).click();
  await expect(page.getByRole("button", { name: "Confirmar vínculo" })).toBeVisible();
  await capture(page, info, "vinculo-confirmacao");
  await page.getByRole("button", { name: "Confirmar vínculo" }).click();
  await expect(page.getByText(/Forma de acesso vinculada/)).toBeVisible();
  // Linking never switches the session provider.
  expect(await hasSessionCookie(context)).toBe(false);
});
