// Captura e mede as telas autenticadas contra o backend sintético (audit-backend.mjs) com `next dev`.
// Uso: node scripts/ux/audit-capture.mjs <pasta-de-saida> [http://localhost:3100]
// Mede rolagem lateral, alvos de toque < 44 px, texto < 14 px, axe e campos < 16 px no celular.
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const out = process.argv[2] ?? "docs/evidence/ux-fase1/before";
const base = process.argv[3] ?? "http://localhost:3100";
mkdirSync(out, { recursive: true });
const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const widths = [320, 360, 390, 768, 1024, 1440];
const shots = new Set([320, 390, 1440]); // imagens só nestas; as métricas cobrem as seis
const uid = { gestor: "00000901", membro: "00000902", admin: "00000903" };
const person = "00000100-0000-4000-8000-000000000000";
const pages = [
  ["gestor", "visao-geral", "/area"],
  ["gestor", "pessoas", "/area/pessoas"],
  ["gestor", "pessoa-perfil", `/area/pessoas/${person}`],
  ["gestor", "cuidado", "/area/cuidado"],
  ["gestor", "cuidado-tarefas", "/area/cuidado?aba=tarefas"],
  ["gestor", "jornadas", "/area/jornadas"],
  ["gestor", "jornadas-editor", "/area/jornadas/editor"],
  ["gestor", "comunicacao", "/area/comunicacao"],
  ["gestor", "campanhas", "/area/comunicacao?campaign=new"],
  ["gestor", "automacoes", "/area/automacoes"],
  ["gestor", "avisos", "/area/avisos"],
  ["gestor", "membros", "/area/membros"],
  ["gestor", "congregacoes", "/area/congregacoes"],
  ["gestor", "relatorios", "/area/relatorios"],
  ["gestor", "configuracoes", "/area/configuracoes"],
  ["membro", "membro-inicio", "/comunidade"],
  ["membro", "membro-avisos", "/comunidade/avisos"],
  ["membro", "membro-notificacoes", "/comunidade/notificacoes"],
  ["membro", "membro-perfil", "/comunidade/perfil"],
  ["admin", "admin-painel", "/platform"],
  ["admin", "admin-igrejas", "/platform/igrejas"],
  ["admin", "admin-acessos", "/platform/acessos"],
  ["admin", "admin-planos", "/platform/planos"],
  ["admin", "admin-intelligence", "/platform/intelligence"],
];

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function cookie(role) {
  const sub = `${uid[role]}-0000-4000-8000-000000000000`, exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, exp, role: "authenticated", aud: "authenticated" })}.sig`;
  const session = { access_token: token, refresh_token: "r", expires_at: exp, expires_in: 3600, token_type: "bearer", user: { id: sub, aud: "authenticated", email: `${role}@exemplo.invalid`, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" } };
  return { name: "sb-localhost-auth-token", value: `base64-${b64(session)}`, url: base };
}

const only = process.env.ONLY?.split(",");
const browser = await chromium.launch();
const report = [];
for (const [role, name, path] of pages) {
  if (only && !only.includes(name)) continue;
  for (const width of widths) {
    const ctx = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 780 }, hasTouch: width < 768, isMobile: width < 768, reducedMotion: "reduce" });
    // opcionais recusados, para o banner não cobrir a tela
    const consent = { name: "s23_consent", value: encodeURIComponent(JSON.stringify({ v: "0.1.0", p: 0, t: "2026-12-11T00:00:00.000Z" })), url: base };
    await ctx.addCookies([cookie(role), consent]);
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
    const response = await page.goto(base + path, { waitUntil: "networkidle", timeout: 90_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    const m = await page.evaluate(() => {
      const root = document.documentElement;
      const visible = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && !e.closest("nextjs-portal"); };
      const label = (e) => (e.getAttribute("aria-label") || e.textContent || e.getAttribute("name") || e.tagName).trim().replace(/\s+/g, " ").slice(0, 40);
      const targets = [...document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,summary,[role=tab]")].filter(visible);
      // checkbox/radio contam o rótulo que os envolve como área de toque
      const small = targets.filter((e) => { const box = (e.matches("input[type=checkbox],input[type=radio]") && e.closest("label")) || e; const r = box.getBoundingClientRect(); return r.height < 43.5 || r.width < 24; });
      const texts = [...document.querySelectorAll("body *")].filter((e) => visible(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      const tiny = texts.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 14);
      const inputs = targets.filter((e) => e.matches("input:not([type=checkbox]):not([type=radio]),select,textarea") && parseFloat(getComputedStyle(e).fontSize) < 16);
      const wide = [...document.querySelectorAll("body *")].filter((e) => visible(e) && e.getBoundingClientRect().right > root.clientWidth + 1 && getComputedStyle(e).position !== "fixed").slice(0, 4).map((e) => `${e.tagName}.${String(e.className).slice(0, 50)}`);
      return { h1: document.querySelector("h1")?.textContent?.trim().slice(0, 60) ?? null, height: root.scrollHeight, overflowX: root.scrollWidth > root.clientWidth + 1, wide, targets: targets.length, smallTargets: small.length, smallSamples: [...new Set(small.map(label))].slice(0, 6), tinyText: tiny.length, smallInputs: inputs.length };
    });
    let violations = [];
    if (width === 390 || width === 1440) {
      await page.addScriptTag({ content: axe });
      violations = await page.evaluate(async () => (await window.axe.run(document, { exclude: [["nextjs-portal"]] })).violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes[0]?.target?.join(" ") })));
    }
    if (shots.has(width)) await page.screenshot({ path: `${out}/${name}-${width}.jpg`, type: "jpeg", quality: 60, fullPage: true });
    report.push({ role, page: name, path, width, status: response?.status(), url: page.url().replace(base, ""), ...m, violations, errors });
    await ctx.close();
  }
  const last = report.filter((r) => r.page === name);
  console.log(`${name}: status=${last[0].status} url=${last[0].url} overflow=${last.filter((r) => r.overflowX).map((r) => r.width).join("/") || "-"} alvos<44@390=${last.find((r) => r.width === 390).smallTargets} axe=${[...new Set(last.flatMap((r) => r.violations.map((v) => v.id)))].join(",") || "-"}`);
}
await browser.close();
writeFileSync(`${out}/metrics.json`, JSON.stringify(report, null, 1));
