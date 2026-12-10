import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { uxProbe } from "./support/ux-probe";

// AUD-01: authenticated, synthetic-data capture of the real /area routes for the UX audit.
// It only observes (screenshots + layout metrics). It asserts nothing about design quality and
// the Mock provider is the only provider: no real WhatsApp, no real send.
const alpha = "11111111-1111-4111-8111-111111111111";
const authorized = "e3000000-0000-4000-8000-000000000001";
const password = process.env.E2E_PASSWORD;
const origin = "http://localhost:3000";
const base = `/api/v1/communication/organizations/${alpha}/channels`;
const out = "px-audit";
const widths = [320, 360, 390, 430, 768, 1024, 1440];
const routes: [string, string][] = [
  ["dashboard", "/area"], ["pessoas", "/area/pessoas"], ["cuidado", "/area/cuidado"],
  ["jornadas", "/area/jornadas"], ["jornadas-editor", "/area/jornadas/editor"],
  ["comunicacao", "/area/comunicacao"], ["central", "/area/comunicacao/central"],
  ["conectividade", "/area/conectividade"], ["conta", "/area/conta"], ["relatorios", "/area/relatorios"],
];

test.describe("AUD-01 captura autenticada para a auditoria de UX", () => {
  test.skip(!password || process.env.KOINON_PX_AUDIT !== "true", "Só roda no CI com a pilha sintética e KOINON_PX_AUDIT=true");
  test.setTimeout(900_000);

  async function login(page: Page, email: string) {
    await page.goto("/login");
    await page.getByRole("textbox", { name: "E-mail" }).fill(email);
    await page.getByLabel("Senha").fill(password!);
    await page.getByRole("button", { name: "Entrar com segurança" }).click();
    await expect(page).toHaveURL(/\/area/);
  }

  // PX 04: estados reais da Central (sem conexão, aguardando pareamento, conectado, com mensagens) e o pareamento autenticado.
  // Observação com medidas; roda antes da captura geral para que o canal ainda possa estar sem pareamento. Nada é enviado de verdade (provedor Mock).
  test("estados da Central e pareamento autenticado", async ({ browser }) => {
    fs.mkdirSync(out, { recursive: true });
    const ctx = await browser.newContext({ baseURL: origin, viewport: { width: 360, height: 640 }, hasTouch: true });
    const page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    const states: Record<string, unknown> = {};
    const shot = (name: string, full = true) => page.screenshot({ path: `${out}/px-state-${name}.jpg`, type: "jpeg", quality: 60, fullPage: full });
    try {
      await login(page, "manager-alpha@koinon.invalid");
      await page.goto(`/area/comunicacao/central?org=${alpha}`, { waitUntil: "networkidle" });
      await page.getByRole("tab", { name: "Conexões" }).click();
      await page.waitForTimeout(500);
      const create = page.getByRole("button", { name: "Criar conexão" });
      states.initial = (await create.count()) ? "sem-conexao" : "canal-ja-existe";
      await shot("1-inicial-conexoes");
      if (await create.count()) { await create.click(); await page.waitForTimeout(800); }
      const pair = page.getByRole("button", { name: "Parear" });
      if (await pair.count()) {
        await shot("2-aguardando-pareamento");
        await pair.first().click();
        const dialog = page.getByRole("dialog", { name: "Parear conexão" });
        await dialog.getByText("QR SIMULADO").waitFor();
        await page.waitForTimeout(400);
        const primary = dialog.getByRole("button", { name: "Concluir pareamento simulado" });
        const box = await primary.boundingBox();
        states.pairingPrimary = box ? { bottom: Math.round(box.y + box.height), height: Math.round(box.height), viewportH: 640 } : null;
        await shot("3-pareamento-dialogo", false);
        // Fechar com Escape devolve o foco ao botão que abriu.
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        states.focusReturnedToPair = await pair.first().evaluate((el) => el === document.activeElement);
        // Pedir de novo e concluir a simulação.
        await pair.first().click();
        await dialog.getByRole("button", { name: "Concluir pareamento simulado" }).click();
        await dialog.getByText(/Conectado\./).waitFor();
        await shot("4-pareamento-concluido", false);
        await dialog.getByRole("button", { name: "Concluir" }).click();
        await expect(dialog).toBeHidden();
        states.connectedShown = true;
      } else states.pairing = "sem-botao-parear (canal já conectado)";
      await page.goto(`/area/comunicacao/central?org=${alpha}`, { waitUntil: "networkidle" });
      await page.getByRole("tab", { name: "Conexões" }).click();
      await page.waitForTimeout(400);
      await shot("5-conectado-conexoes");
      // Com mensagens e atividade (envio simulado, sem comunicação real).
      const list = (await (await page.request.get(base)).json()) as { items: { id: string }[] };
      const channel = list.items[0]?.id;
      if (channel) {
        const sent = await page.request.post(`${base}/${channel}/messages`, { headers: { origin, "content-type": "application/json", "idempotency-key": "px04-state-key-0001" }, data: { personId: authorized, text: "Mensagem sintética PX 04", purpose: "comunicados" } });
        states.send = sent.status();
      }
      for (const tab of ["Visão geral", "Mensagens", "Atividade"]) {
        await page.getByRole("tab", { name: tab }).click(); await page.waitForTimeout(500);
        await shot(`6-com-mensagens-${tab.normalize("NFD").replace(/[^\w]/g, "").toLowerCase()}`);
      }
      const probe = await page.evaluate(uxProbe);
      states.probe = { pct44: probe.targets.pct44, hOverflow: probe.hOverflow, failing: probe.targets.failing.slice(0, 5) };
    } catch (e) { states.error = String(e).slice(0, 300); }
    fs.writeFileSync(`${out}/px-states.json`, JSON.stringify(states, null, 1));
    await ctx.close();
  });

  test("capturar telas reais em 7 larguras com dados sintéticos", async ({ browser }) => {
    fs.mkdirSync(out, { recursive: true });
    const ctx = await browser.newContext({ baseURL: origin, viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await login(page, "manager-alpha@koinon.invalid");

    // Give the Central real (simulated) content: connected channel, one delivered message.
    const headers = { origin, "content-type": "application/json" };
    let channelId: string | undefined;
    const created = await page.request.post(base, { headers, data: {} });
    if (created.ok()) channelId = ((await created.json()) as { id: string }).id;
    else channelId = ((await (await page.request.get(base)).json()) as { items: { id: string }[] }).items[0]?.id;
    const log: string[] = [`channel=${channelId ? "ok" : "none"} create=${created.status()}`];
    if (channelId) {
      const sim = (kind: string) => page.request.post(`${base}/${channelId}/simulate`, { headers, data: { kind } });
      await page.request.post(`${base}/${channelId}/pairing`, { headers });
      log.push(`pair=${(await sim("complete_pairing")).status()}`);
      const sent = await page.request.post(`${base}/${channelId}/messages`, {
        headers: { ...headers, "idempotency-key": "px-audit-key-0001" },
        data: { personId: authorized, text: "Mensagem sintética da auditoria", purpose: "comunicados" },
      });
      log.push(`send=${sent.status()}`);
      const listed = (await (await page.request.get(`${base}/${channelId}/messages`)).json()) as { items: { id: string }[] };
      const messageId = listed.items[0]?.id;
      const delivered = messageId ? await page.request.post(`${base}/${channelId}/simulate`, { headers, data: { kind: "delivered", messageId } }) : null;
      log.push(`delivered=${delivered?.status() ?? "no-message"}`);
    }

    // A real profile link, if the list shows one.
    await page.goto(`/area/pessoas?org=${alpha}`);
    const profile = await page.locator('a[href^="/area/pessoas/"]').first().getAttribute("href").catch(() => null);
    const all = profile ? [...routes, ["pessoa-perfil", profile] as [string, string]] : routes;
    log.push(`profile=${profile ? "found" : "none"}`);
    await ctx.close();

    const started = Date.now();
    const metrics: unknown[] = [];
    for (const [name, path] of all) {
      for (const w of widths) {
        const c = await browser.newContext({ baseURL: origin, viewport: { width: w, height: w < 600 ? 800 : 900 }, hasTouch: w < 600 });
        c.setDefaultTimeout(20_000);
        const p = await c.newPage();
        const errors: string[] = [];
        p.on("pageerror", (e) => errors.push(String(e).slice(0, 120)));
        p.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 120)); });
        try {
          await login(p, "manager-alpha@koinon.invalid");
          const sep = path.includes("?") ? "&" : "?";
          const response = await p.goto(`${path}${sep}org=${alpha}`, { waitUntil: "networkidle" });
          await p.waitForTimeout(600);
          if (name === "central" && channelId) {
            for (const tab of ["Visão geral", "Conexões", "Mensagens", "Atividade"]) {
              await p.getByRole("tab", { name: tab }).click().catch(() => {});
              await p.waitForTimeout(250);
              await p.screenshot({ path: `${out}/px-central-${tab.normalize("NFD").replace(/[^\w]/g, "").toLowerCase()}-${w}.jpg`, type: "jpeg", quality: 60, fullPage: true });
            }
          }
          const m = await p.evaluate(uxProbe);
          // PX 03: where the first important action sits (page y, in px) — same method before and after.
          const first = await p.evaluate(() => {
            const y = (selector: string) => { const e = [...document.querySelectorAll(selector)].find((x) => (x as HTMLElement).offsetParent !== null); return e ? Math.round(e.getBoundingClientRect().top + window.scrollY) : null; };
            return { quickAction: y(".work-quick-actions a"), stageChip: y(".care-stage-chips button"), newTask: y(".care-heading button"), firstCard: y(".care-card, .journey-card"), profileNav: y(".people-v2-profile .ds-tab") };
          });
          const stickyTop = name === "pessoa-perfil" ? await p.evaluate(() => { window.scrollTo({ top: 1200, behavior: "instant" }); const e = document.querySelector(".people-v2-profile .ds-tabs-wrap"); const top = e ? Math.round(e.getBoundingClientRect().top) : null; window.scrollTo(0, 0); return top; }) : undefined;
          await p.screenshot({ path: `${out}/px-${name}-${w}.jpg`, type: "jpeg", quality: 60, fullPage: true });
          if (w <= 430 && ["dashboard", "cuidado", "pessoa-perfil"].includes(name)) {
            const more = p.getByRole("navigation", { name: "Navegação rápida" }).getByRole("button", { name: "Mais" });
            if (await more.count()) { await more.click().catch(() => {}); await p.waitForTimeout(300); await p.screenshot({ path: `${out}/px-${name}-mais-${w}.jpg`, type: "jpeg", quality: 60 }); }
          }
          metrics.push({ name, path, w, status: response?.status() ?? 0, ...m, first, stickyTop, errors: [...new Set(errors)].slice(0, 3) });
        } catch (e) { metrics.push({ name, path, w, failed: String(e).slice(0, 120) }); }
        await c.close();
      }
    }
    fs.writeFileSync(`${out}/px-metrics.json`, JSON.stringify({ setup: log, metrics }, null, 1)); // interim copy, in case a later step times out
    log.push(`area-done t=${Math.round((Date.now() - started) / 1000)}s`);
    // /platform/* needs the synthetic platform administrator; observation only, no data is changed.
    for (const [name, path] of [["platform", "/platform"], ["platform-igrejas", "/platform/igrejas"], ["platform-planos", "/platform/planos"], ["platform-acessos", "/platform/acessos"], ["platform-intelligence", "/platform/intelligence"]] as [string, string][]) {
      // PX 03: Administração/Acessos is checked at every width (PX-026); the other platform routes keep 390 and 1440.
      for (const w of name === "platform-acessos" ? widths : [390, 1440]) {
        const c = await browser.newContext({ baseURL: origin, viewport: { width: w, height: 900 }, hasTouch: w < 600 });
        c.setDefaultTimeout(20_000);
        const p = await c.newPage();
        try {
          await p.goto("/login");
          await p.getByRole("textbox", { name: "E-mail" }).fill("admin@koinon.invalid");
          await p.getByLabel("Senha").fill(password!);
          await p.getByRole("button", { name: "Entrar com segurança" }).click();
          await p.waitForURL(/\/(platform|area)/);
          const response = await p.goto(path, { waitUntil: "networkidle" });
          await p.waitForTimeout(500);
          const m = await p.evaluate(uxProbe);
          await p.screenshot({ path: `${out}/px-${name}-${w}.jpg`, type: "jpeg", quality: 60, fullPage: true });
          metrics.push({ name, path, w, status: response?.status() ?? 0, ...m, errors: [] });
        } catch (e) { metrics.push({ name, path, w, failed: String(e).slice(0, 120) }); }
        await c.close();
      }
    }
    log.push(`platform-done t=${Math.round((Date.now() - started) / 1000)}s`);
    fs.writeFileSync(`${out}/px-metrics.json`, JSON.stringify({ setup: log, metrics }, null, 1));
    log.push(`pairing-done t=${Math.round((Date.now() - started) / 1000)}s`);
    fs.writeFileSync(`${out}/px-metrics.json`, JSON.stringify({ setup: log, metrics }, null, 1));
    expect(metrics.length).toBeGreaterThanOrEqual(all.length * widths.length);
  });
});
