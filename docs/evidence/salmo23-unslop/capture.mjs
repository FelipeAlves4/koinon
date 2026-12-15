// Captura telas das fixtures sintéticas de desenvolvimento (npm run dev) em 5 larguras e mede overflow.
// Uso: node docs/evidence/salmo23-unslop/capture.mjs <before|after> [baseUrl]
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";

const label = process.argv[2] ?? "after";
const base = process.argv[3] ?? "http://localhost:3123";
const out = `docs/evidence/salmo23-unslop/${label}`;
mkdirSync(out, { recursive: true });
const widths = [360, 390, 768, 1024, 1440];
const pages = [
  ["gestor", "/visual-test/dashboard"],
  ["gestor-vazio", "/visual-test/dashboard?state=empty"],
  ["gestor-erro", "/visual-test/dashboard?state=error"],
  ["membro-home", "/visual-test/member-experience-03?view=home"],
  ["membro-avisos", "/visual-test/member-experience-03?view=announcements"],
  ["membro-biblia", "/visual-test/member-experience-04"],
  ["central", "/"],
  ["igrejas-landing", "/igrejas"],
  ["login", "/login"],
  ["membro-versiculo-indisponivel", "/visual-test/member-experience-03?view=scripture-unavailable"],
];
const browser = await chromium.launch();
const report = [];
for (const [name, path] of pages) {
  for (const width of widths) {
    const ctx = await browser.newContext({ viewport: { width, height: width >= 1024 ? 900 : 844 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    await ctx.addInitScript(() => { try { localStorage.setItem("salmo23:cookie-consent", "{}"); } catch {} });
    const page = await ctx.newPage();
    await page.goto(base + path, { waitUntil: "networkidle" });
    const refuse = page.getByRole("button", { name: "Recusar opcionais" });
    if (await refuse.count()) await refuse.click();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    const m = await page.evaluate(() => {
      const de = document.documentElement;
      const wide = [...document.querySelectorAll("body *")].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.right > de.clientWidth + 1 && getComputedStyle(e).position !== "fixed"; }).slice(0, 3).map(e => e.className?.toString().slice(0, 60) || e.tagName);
      return { scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, overflowX: de.scrollWidth > de.clientWidth + 1, wide, fonts: [...document.fonts].filter(f => f.status === "loaded").map(f => f.family) };
    });
    report.push({ page: name, width, ...m });
    await page.screenshot({ path: `${out}/${name}-${width}.png`, fullPage: true });
    await ctx.close();
  }
}
await browser.close();
writeFileSync(`${out}/metrics.json`, JSON.stringify(report, null, 1));
console.log(report.map(r => `${r.page}@${r.width} overflow=${r.overflowX}${r.wide.length ? " " + r.wide.join("|") : ""}`).join("\n"));
