import { expect, test, type Page } from "@playwright/test";
import { uxProbe } from "./support/ux-probe";

// PX 03: navigation, Cuidado, pairing and the demo on routes that need no backend (dev-only fixtures and the local demo).
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

for (const width of [320, 390]) {
  test.describe(`navegação inferior a ${width} px`, () => {
    test.use({ viewport: { width, height: 760 }, hasTouch: true });

    test("três destinos e Mais cabem, com estado ativo e sem rolagem lateral", async ({ page }) => {
      await page.goto("/visual-test/dashboard");
      const bar = page.getByRole("navigation", { name: "Navegação rápida" });
      await expect(bar.getByRole("link")).toHaveCount(3);
      await expect(bar.getByRole("link", { name: "Visão geral" })).toHaveAttribute("aria-current", "page");
      const more = bar.getByRole("button", { name: "Mais" });
      await expect(more).toBeVisible();
      for (const item of [...(await bar.getByRole("link").all()), more]) {
        const box = await item.boundingBox();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
        expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      }
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });

    test("Mais abre o menu completo, fecha com Escape e devolve o foco", async ({ page }) => {
      await page.goto("/visual-test/dashboard");
      const more = page.getByRole("navigation", { name: "Navegação rápida" }).getByRole("button", { name: "Mais" });
      await more.click();
      const menu = page.getByRole("dialog", { name: "Navegação" });
      await expect(menu).toBeVisible();
      for (const name of ["Visão geral", "Pessoas", "Cuidado Pastoral", "Jornadas", "Automações", "Comunicação"]) {
        await expect(menu.getByRole("link", { name })).toBeVisible();
      }
      const box = await menu.boundingBox();
      expect(box!.y + box!.height).toBeLessThanOrEqual(760);
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(more).toBeFocused();
    });

    test("o conteúdo final não fica encoberto pela barra", async ({ page }) => {
      await page.goto("/visual-test/dashboard");
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const result = await page.evaluate(() => {
        const nav = document.querySelector(".area-mobile-nav")!.getBoundingClientRect();
        const content = document.querySelector(".area-content")!.getBoundingClientRect();
        return { navTop: nav.top, contentBottom: content.bottom, innerHeight: window.innerHeight };
      });
      expect(result.contentBottom).toBeLessThanOrEqual(result.innerHeight + 1);
      // The last panel ends above the bar: the content box has padding for it.
      const last = await page.evaluate(() => { const items = [...document.querySelectorAll(".area-content section")]; return items[items.length - 1].getBoundingClientRect().bottom; });
      expect(last).toBeLessThanOrEqual(result.navTop);
    });

    test("Cuidado fica ativo na barra e não no Mais", async ({ page }) => {
      await page.goto("/visual-test/cuidado");
      const bar = page.getByRole("navigation", { name: "Navegação rápida" });
      await expect(bar.getByRole("link", { name: "Cuidado Pastoral" })).toHaveAttribute("aria-current", "page");
      await expect(bar.getByRole("button", { name: "Mais" })).not.toHaveClass(/active/);
    });

    test("alvos de toque da Visão geral e do Cuidado seguem a meta", async ({ page }) => {
      for (const url of ["/visual-test/dashboard", "/visual-test/cuidado"]) {
        await page.goto(url);
        await page.waitForFunction(() => document.getAnimations().every(animation =>
          animation.playState !== "running" || animation.effect?.getComputedTiming().iterations === Infinity));
        const probe = await page.evaluate(uxProbe);
        expect(probe.targets.pct44, `${url}: ${probe.targets.failing.join("; ")}`).toBeGreaterThanOrEqual(95);
        expect(probe.fields.under16, url).toBe(0);
        expect(probe.hOverflow, url).toBe(false);
      }
    });
  });

  test.describe(`Cuidado no celular a ${width} px`, () => {
    test.use({ viewport: { width, height: 760 }, hasTouch: true });

    test("etapas por botão, sem rolagem lateral, ação visível antes de 500 px", async ({ page }) => {
      await page.goto("/visual-test/cuidado");
      await page.getByRole("button", { name: "Etapas de integração" }).click();
      const chips = page.getByRole("group", { name: "Etapa do acompanhamento" });
      await expect(chips.getByRole("button")).toHaveCount(6);
      const first = await chips.getByRole("button").first().boundingBox();
      expect(first!.y).toBeLessThan(500);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      expect(await page.locator(".care-kanban").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      // Only the chosen stage is listed; choosing another shows its people.
      await expect(page.locator(".care-column:visible")).toHaveCount(1);
      await chips.getByRole("button", { name: /^Integrado/ }).click();
      await expect(chips.getByRole("button", { name: /^Integrado/ })).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".care-column:visible")).toHaveCount(1);
      await expect(page.locator(".care-column:visible .care-card")).toHaveCount(1);
      // The accessible alternative to drag-and-drop stays on the card.
      await expect(page.locator(".care-column:visible").getByRole("combobox", { name: /Mover .* de etapa/ })).toBeVisible();
    });
  });
}

test.describe("Kanban do Cuidado no desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test("continua com as seis colunas e sem os botões de etapa", async ({ page }) => {
    await page.goto("/visual-test/cuidado");
    await page.getByRole("button", { name: "Etapas de integração" }).click();
    await expect(page.locator(".care-column")).toHaveCount(6);
    await expect(page.locator(".care-column:visible")).toHaveCount(6);
    await expect(page.getByRole("group", { name: "Etapa do acompanhamento" })).toBeHidden();
    await expect(page.locator(".care-card[draggable=true]").first()).toBeVisible();
    // The bottom bar is a mobile-only element.
    await expect(page.getByRole("navigation", { name: "Navegação rápida" })).toBeHidden();
  });
});

test.describe("pareamento em tela pequena", () => {
  test.use({ viewport: { width: 360, height: 640 }, hasTouch: true });
  test("a ação principal fica visível sem rolar e o foco volta ao abrir", async ({ page }) => {
    await page.goto("/visual-test/central");
    await page.getByRole("tab", { name: "Conexões" }).click();
    await page.getByRole("button", { name: "Criar conexão" }).click();
    const open = page.getByRole("button", { name: "Parear" });
    await open.click();
    const dialog = page.getByRole("dialog", { name: "Parear conexão" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("QR SIMULADO")).toBeVisible();
    const primary = dialog.getByRole("button", { name: "Concluir pareamento simulado" });
    await expect(primary).toBeVisible();
    const box = await primary.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(640);
    expect(box!.height).toBeGreaterThanOrEqual(43.9);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(open).toBeFocused();
  });
});

test.describe("demonstração no celular", () => {
  test.use({ viewport: { width: 320, height: 700 }, hasTouch: true });
  test("todas as seções do administrador ficam alcançáveis em até dois toques", async ({ page }) => {
    await page.goto("/demo/admin");
    const bar = page.getByRole("navigation", { name: "Navegação mobile" });
    await expect(bar.getByRole("link")).toHaveCount(4);
    await bar.getByRole("button", { name: "Mais" }).click();
    const more = page.getByRole("group", { name: "Mais seções" });
    await expect(more.getByRole("link")).toHaveCount(2);
    await more.getByRole("link", { name: "Configurações" }).click();
    await expect(page).toHaveURL(/\/demo\/admin\/configuracoes/);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
  test("Mais fecha com Escape e devolve o foco; Restaurar dados segue acessível", async ({ page }) => {
    await page.goto("/demo/gestor");
    const more = page.getByRole("navigation", { name: "Navegação mobile" }).getByRole("button", { name: "Mais" });
    await more.click();
    await expect(page.getByRole("group", { name: "Mais seções" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("group", { name: "Mais seções" })).toBeHidden();
    await expect(more).toBeFocused();
    await expect(page.getByRole("button", { name: "Restaurar dados" })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
});

// PX 04: jornadas personalizadas do Cuidado e seleção de destinatários, em rotas sem backend (fixtures).
for (const width of [320, 390]) {
  test.describe(`PX 04 no celular a ${width} px`, () => {
    test.use({ viewport: { width, height: 760 }, hasTouch: true });

    test("jornadas personalizadas: etapa por botão, mudança de etapa e sem rolagem lateral", async ({ page }) => {
      await page.goto("/visual-test/cuidado");
      // No celular, o alternador Lista/Quadro fica dentro de "Filtros".
      await expect(page.getByRole("button", { name: "Quadro" }).or(page.getByRole("button", { name: "Filtros" })).first()).toBeVisible();
      if (await page.getByRole("button", { name: "Filtros" }).isVisible()) await page.getByRole("button", { name: "Filtros" }).click();
      await page.getByRole("button", { name: "Quadro" }).click();
      const chips = page.getByRole("group", { name: "Etapa da jornada" });
      await expect(chips).toBeVisible();
      const count = await chips.getByRole("button").count();
      expect(count).toBeGreaterThanOrEqual(2);
      await expect(page.locator(".journey-column:visible")).toHaveCount(1);
      const names = await chips.getByRole("button").allInnerTexts();
      expect(names.length).toBe(count);
      // Escolher outra etapa mostra só ela; a lista inteira nunca exige rolagem lateral.
      await chips.getByRole("button").nth(1).click();
      await expect(chips.getByRole("button").nth(1)).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".journey-column:visible")).toHaveCount(1);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      expect(await page.locator(".journey-board").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      for (const button of await chips.getByRole("button").all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(43.9);
      const probe = await page.evaluate(uxProbe);
      expect(probe.targets.pct44, probe.targets.failing.join("; ")).toBeGreaterThanOrEqual(95);
    });

    test("seleção de destinatários: rótulos, elegíveis, escolha anunciada e teclado", async ({ page }) => {
      await page.goto("/visual-test/central");
      // Conecta a conexão simulada do fixture para liberar o envio.
      await page.getByRole("tab", { name: "Conexões" }).click();
      await page.getByRole("button", { name: "Criar conexão" }).click();
      await page.getByRole("button", { name: "Parear" }).click();
      await page.getByRole("button", { name: "Concluir pareamento simulado" }).click();
      await page.getByRole("button", { name: "Concluir", exact: true }).click();
      await page.getByRole("tab", { name: "Mensagens" }).click();
      const recipient = page.getByRole("combobox", { name: "Destinatário autorizado" });
      await expect(page.getByRole("combobox", { name: "Finalidade" })).toBeVisible();
      await expect(page.getByRole("searchbox", { name: "Buscar pessoa" })).toBeVisible();
      await expect(page.getByText(/2 pessoas elegíveis para/)).toBeVisible();
      await expect(recipient).toBeEnabled();
      for (const control of [page.getByRole("combobox", { name: "Finalidade" }), recipient, page.getByRole("searchbox", { name: "Buscar pessoa" })]) {
        const box = await control.boundingBox();
        expect(box!.height).toBeGreaterThanOrEqual(43.9);
      }
      // Teclado: foca o select e escolhe pelas setas.
      await recipient.focus();
      await page.keyboard.press("ArrowDown");
      await expect(page.getByText(/Para: .*Consentimento válido para/)).toBeVisible();
      // O telefone não é exibido.
      expect(await page.locator("body").innerText()).not.toMatch(/\+55\d{8,}/);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });
}
