// Junta capturas em uma folha de contato para inspeção e comparação antes/depois.
// Uso: node scripts/ux/contact-sheet.mjs <saida.jpg> <largura-do-quadro> <altura-max> <img...>
import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import { basename } from "node:path";

const [out, width, height, ...files] = process.argv.slice(2);
const cells = files.map((f) => `<figure><figcaption>${basename(f)}</figcaption><div><img src="data:image/jpeg;base64,${readFileSync(f).toString("base64")}"></div></figure>`).join("");
const html = `<style>body{margin:0;background:#444;display:flex;gap:10px;padding:10px;width:max-content;align-items:flex-start;font:14px sans-serif;color:#fff}figure{margin:0;width:${width}px}figure div{max-height:${height}px;overflow:hidden}img{width:100%;display:block}</style>${cells}`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
await page.setContent(html, { waitUntil: "load" });
await page.screenshot({ path: out, fullPage: true, type: "jpeg", quality: 70 });
await browser.close();
