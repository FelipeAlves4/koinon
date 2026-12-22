import { expect, test, type Page } from "@playwright/test";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const orgA = "11111111-1111-4111-8111-111111111111";
const orgB = "22222222-2222-4222-8222-222222222222";
const password = process.env.E2E_PASSWORD;
async function login(page: Page, email: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByRole("textbox", { name: "E-mail" }).fill(email);
  await page.getByLabel("Senha").fill(password!);
  await page.getByRole("button", { name: "Entrar com segurança" }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe(new URL(next, "http://localhost").pathname);
}

test("financial MVP keeps internal records private and publishes only contribution guidance", async ({ browser }, info) => {
  test.setTimeout(180000);
  if (!password) throw new Error("Pilha Auth descartável necessária");
  const manager = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const member = await browser.newPage({ viewport: { width: 390, height: 900 } });
  await login(manager, "manager-alpha@koinon.invalid", "/area");
  await login(member, "member-alpha@koinon.invalid", "/comunidade");
  await member.goto(`/comunidade?org=${orgA}`);
  await member.getByRole("link", { name: "Contribuições" }).click();
  await expect(member.getByRole("heading", { name: "Orientações em breve" })).toBeVisible();
  await manager.goto(`/area/financeiro?org=${orgA}`);
  await manager.getByRole("button", { name: "Ativar financeiro" }).click();
  await expect(manager.getByRole("heading", { name: "Visão financeira" })).toBeVisible();
  await manager.goto(`/area/financeiro/lancamentos?org=${orgA}`);
  await manager.getByRole("textbox", { name: "Valor em reais" }).fill("123,45");
  await manager.getByRole("combobox", { name: "Categoria" }).first().selectOption({ label: "Receita · Dízimos" });
  await manager.getByRole("textbox", { name: "Descrição opcional" }).fill("Lançamento sintético de teste");
  await manager.getByRole("button", { name: "Registrar lançamento" }).click();
  await expect(manager.getByRole("table").first()).toContainText("R$ 123,45");
  await manager.getByRole("combobox", { name: "Tipo" }).first().selectOption("despesa");
  await manager.getByRole("textbox", { name: "Valor em reais" }).fill("2.345,67");
  await manager.getByRole("combobox", { name: "Categoria" }).first().selectOption({ label: "Despesa · Administrativa" });
  await manager.getByRole("textbox", { name: "Descrição opcional" }).fill("Manutenção predial sintética");
  await manager.getByRole("button", { name: "Registrar lançamento" }).click();
  await expect(manager.getByRole("table").first()).toContainText("R$ 2.345,67");
  await manager.getByRole("textbox", { name: "Finalidade da exportação" }).fill("Prestação de contas sintética");
  const [download] = await Promise.all([
    manager.waitForEvent("download"), manager.getByRole("button", { name: "Baixar CSV" }).click(),
  ]);
  const csv = await readFile(await download.path(), "utf8");
  expect(csv).toContain("Lançamento sintético de teste");
  expect(csv).toContain("R$ 123,45");
  expect(csv).not.toContain("Contribuinte");
  await manager.goto(`/area/financeiro?org=${orgA}`);
  await expect(manager.getByText("R$ 123,45").first()).toBeVisible();
  await manager.goto(`/area/financeiro/configuracoes?org=${orgA}`);
  await manager.getByRole("textbox", { name: "Chave Pix" }).fill("igreja-financeira@example.invalid");
  await manager.getByRole("textbox", { name: "Instruções opcionais" }).fill("Contribuição sintética; confirme os dados no banco.");
  await manager.getByRole("checkbox", { name: "Publicar para os membros" }).check();
  await manager.getByRole("button", { name: "Salvar informações" }).click();
  await expect(manager.getByRole("status")).toContainText("Alteração salva e registrada.");
  await expect(manager.getByRole("textbox", { name: "Chave Pix" })).toHaveValue("igreja-financeira@example.invalid");
  await expect(manager.getByRole("checkbox", { name: "Publicar para os membros" })).toBeChecked();
  await member.reload();
  await expect(member.getByText("igreja-financeira@example.invalid")).toBeVisible();
  await expect(member.getByText("Contribuição sintética; confirme os dados no banco.")).toBeVisible();
  await expect(member.getByText("R$ 123,45")).toHaveCount(0);
  await member.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await member.getByRole("button", { name: "Copiar chave Pix" }).click();
  await expect(member.getByRole("status")).toContainText("Chave Pix copiada.");
  expect(await member.evaluate(() => navigator.clipboard.readText())).toBe("igreja-financeira@example.invalid");
  for (const width of [320, 390, 768, 1280]) {
    await member.setViewportSize({ width, height: 900 });
    await manager.setViewportSize({ width, height: 900 });
    expect(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await manager.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 390 || width === 1280) {
      await member.screenshot({ path: info.outputPath(`contributions-${width}.png`), fullPage: true });
      await manager.screenshot({ path: info.outputPath(`finance-manager-${width}.png`), fullPage: true });
    }
  }
  const visualRoutes = [
    ["dashboard", `/area/financeiro?org=${orgA}`, "Visão financeira"],
    ["entries", `/area/financeiro/lancamentos?org=${orgA}`, "Lançamentos"],
    ["categories", `/area/financeiro/categorias?org=${orgA}`, "Categorias financeiras"],
    ["pix", `/area/financeiro/configuracoes?org=${orgA}`, "Contribuições e Pix"],
    ["access", `/area/financeiro/acessos?org=${orgA}`, "Acessos financeiros"],
  ] as const;
  const financeCaptureDir = join(process.cwd(), "px-audit", "finance");
  await mkdir(financeCaptureDir, { recursive: true });
  for (const theme of ["light", "dark"] as const) {
    await manager.emulateMedia({ colorScheme: theme });
    await member.emulateMedia({ colorScheme: theme });
    for (const width of [390, 1280]) {
      await manager.setViewportSize({ width, height: 900 });
      for (const [name, path, title] of visualRoutes) {
        await manager.goto(path);
        await manager.waitForLoadState("networkidle");
        await expect(manager.getByRole("heading", { name: title })).toBeVisible();
        const fileName = `finance-${name}-${theme}-${width}.png`;
        const screenshotPath = info.outputPath(fileName);
        await manager.screenshot({ path: screenshotPath, fullPage: true });
        await copyFile(screenshotPath, join(financeCaptureDir, fileName));
        expect(await manager.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      await member.goto(`/comunidade/contribuicoes?org=${orgA}`);
      await member.waitForLoadState("networkidle");
      await expect(member.getByRole("heading", { name: "Contribuições" })).toBeVisible();
      await member.setViewportSize({ width, height: 900 });
      const fileName = `finance-contributions-${theme}-${width}.png`;
      const screenshotPath = info.outputPath(fileName);
      await member.screenshot({ path: screenshotPath, fullPage: true });
      await copyFile(screenshotPath, join(financeCaptureDir, fileName));
      expect(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  }
  await member.goto(`/comunidade/contribuicoes?org=${orgB}`);
  await expect(member.getByText("igreja-financeira@example.invalid")).toHaveCount(0);
  await member.goto(`/area/financeiro/lancamentos?org=${orgA}`);
  await expect(member.getByText("Lançamento sintético de teste")).toHaveCount(0);
  const deniedPlatformRoute = member.waitForURL(url => url.pathname === "/area");
  await member.goto("/platform/finance-recovery").catch(() => undefined);
  await deniedPlatformRoute;
  await manager.goto(`/area/financeiro/configuracoes?org=${orgA}`);
  await manager.getByRole("checkbox", { name: "Publicar para os membros" }).uncheck();
  await manager.getByRole("button", { name: "Salvar informações" }).click();
  await expect(manager.getByRole("status")).toContainText("Alteração salva e registrada.");
  await expect(manager.getByRole("checkbox", { name: "Publicar para os membros" })).not.toBeChecked();
  await member.goto(`/comunidade/contribuicoes?org=${orgA}`, { waitUntil: "networkidle" });
  await member.reload({ waitUntil: "networkidle" });
  await expect(member.getByRole("heading", { name: "Orientações em breve" })).toBeVisible();
  await manager.close(); await member.close();
});
