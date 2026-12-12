// PX 05 · medição de laboratório em build de produção (next start). Lab, não campo: não é INP nem Core Web Vitals aprovados.
// Uso: node scripts/ux/perf-measure.mjs <baseUrl> <saida.json> [--runs 3] [--routes /,/login] [--login email --org uuid]
// Login usa E2E_PASSWORD do ambiente (pilha descartável). Dados sintéticos apenas.
import fs from "node:fs";
import os from "node:os";
import { chromium } from "@playwright/test";

const argv = process.argv.slice(2);
const base = argv[0], out = argv[1];
const opt = (k, d) => { const i = argv.indexOf(k); return i > 0 ? argv[i + 1] : d; };
const runs = Number(opt("--runs", 3));
const routes = (opt("--routes", "/,/login,/demo/gestor,/visual-test/dashboard,/visual-test/cuidado,/visual-test/central,/visual-test/jornadas")).split(",");
const loginEmail = opt("--login", ""), org = opt("--org", "");
const profiles = {
  desktop: { viewport: { width: 1440, height: 900 }, cpu: 1, net: null, mobile: false },
  "mobile-throttled": { viewport: { width: 390, height: 844 }, cpu: 4, net: { latency: 150, down: 1.6e6 / 8, up: 750e3 / 8 }, mobile: true },
};
const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const probe = () => {
  window.__m = { lcp: 0, cls: 0, fcp: 0, long: [], shifts: [] };
  new PerformanceObserver(l => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) { window.__m.cls += e.value; window.__m.shifts.push([Math.round(e.startTime), +e.value.toFixed(3), (e.sources || []).slice(0, 2).map(x => { const n = x.node; return n && n.nodeType === 1 ? `${n.tagName.toLowerCase()}.${String(n.className).split(" ")[0]}` : "text"; }).join(",")]); } }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") window.__m.fcp = e.startTime; }).observe({ type: "paint", buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries()) window.__m.long.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true });
};

const browser = await chromium.launch();
let state, profileHref = null;
if (loginEmail) {
  const c = await browser.newContext({ baseURL: base, ignoreHTTPSErrors: true }); const p = await c.newPage(); p.setDefaultTimeout(20000);
  await p.goto("/login"); await p.getByRole("textbox", { name: "E-mail" }).fill(loginEmail);
  await p.getByLabel("Senha").fill(process.env.E2E_PASSWORD); await p.getByRole("button", { name: "Entrar com segurança" }).click();
  await p.waitForURL(/\/area/); await p.goto(`/area/pessoas?org=${org}`);
  profileHref = await p.locator('a[href^="/area/pessoas/"]').first().getAttribute("href").catch(() => null);
  state = await c.storageState(); await c.close();
}
const result = { env: { node: process.version, os: `${os.type()} ${os.release()}`, cpus: os.cpus().length, cpuModel: os.cpus()[0]?.model, memGB: Math.round(os.totalmem() / 2 ** 30), chromium: browser.version(), commit: process.env.GITHUB_SHA ?? "local", cache: "frio (contexto novo por execução)", runs, authenticated: Boolean(loginEmail) }, scenarios: [] };
for (const [pname, prof] of Object.entries(profiles)) for (const route of routes) {
  const resolved = route === "@perfil" ? (profileHref ?? "/area") : route;
  const url = org && resolved.startsWith("/area") ? `${resolved}${resolved.includes("?") ? "&" : "?"}org=${org}` : resolved;
  const samples = [];
  for (let i = 0; i < runs; i++) {
    const ctx = await browser.newContext({ baseURL: base, ignoreHTTPSErrors: true, viewport: prof.viewport, isMobile: prof.mobile, hasTouch: prof.mobile, storageState: state });
    const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page);
    if (prof.cpu > 1) await cdp.send("Emulation.setCPUThrottlingRate", { rate: prof.cpu });
    if (prof.net) { await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: prof.net.latency, downloadThroughput: prof.net.down, uploadThroughput: prof.net.up }); }
    await page.addInitScript(probe);
    const reqs = []; page.on("requestfinished", async r => { const s = await r.sizes().catch(() => null); reqs.push({ url: r.url(), type: r.resourceType(), size: s?.responseBodySize ?? 0 }); });
    try {
      const resp = await page.goto(url, { waitUntil: "load", timeout: 60000 }); await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(500);
      const m = await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; const fcp = window.__m.fcp; return { ttfb: n.responseStart, fcp, lcp: window.__m.lcp, cls: window.__m.cls, load: n.loadEventEnd, tbt: window.__m.long.filter(([s]) => s >= fcp).reduce((t, [, d]) => t + Math.max(0, d - 50), 0), longTasks: window.__m.long.length, shifts: window.__m.shifts }; });
      const sum = t => reqs.filter(r => t.includes(r.type)).reduce((a, r) => a + r.size, 0);
      samples.push({ status: resp?.status(), ...m, jsKB: sum(["script"]) / 1024, cssKB: sum(["stylesheet"]) / 1024, fontKB: sum(["font"]) / 1024, imgKB: sum(["image"]) / 1024, totalKB: reqs.reduce((a, r) => a + r.size, 0) / 1024, requests: reqs.length, dupRequests: reqs.length - new Set(reqs.map(r => r.url)).size });
    } catch (e) { samples.push({ error: String(e).slice(0, 120) }); }
    await ctx.close();
  }
  const ok = samples.filter(s => !s.error);
  const agg = {};
  if (ok.length) for (const k of Object.keys(ok[0])) if (typeof ok[0][k] === "number") { const v = ok.map(s => s[k]); agg[k] = { median: +median(v).toFixed(k === "cls" ? 3 : 1), min: +Math.min(...v).toFixed(k === "cls" ? 3 : 1), max: +Math.max(...v).toFixed(k === "cls" ? 3 : 1) }; }
  result.scenarios.push({ profile: pname, route: url, ok: ok.length, errors: samples.length - ok.length, agg, shifts: ok.find(x => x.shifts?.length)?.shifts ?? [] });
  console.log(pname, url, ok.length ? `LCP ${agg.lcp.median} FCP ${agg.fcp.median} TTFB ${agg.ttfb.median} CLS ${agg.cls.median} TBT ${agg.tbt.median} JS ${agg.jsKB.median.toFixed(0)}KB CSS ${agg.cssKB.median.toFixed(0)}KB req ${agg.requests.median}` : "ERRO");
}
await browser.close(); fs.writeFileSync(out, JSON.stringify(result, null, 1));
