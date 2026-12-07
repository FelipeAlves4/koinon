import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";

const evidenceDir = join(process.cwd(), "docs", "evidence", "product-evolution-03");
const fixture = pathToFileURL(join(process.cwd(), "tests", "fixtures", "typography.html")).href;

test("Georgia/Arial e Fraunces/Geist lado a lado, sem alterar o produto", async ({ page }) => {
  mkdirSync(evidenceDir, { recursive: true });
  for (const viewport of [
    { name: "desktop", width: 1366, height: 768 },
    { name: "mobile", width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto(fixture);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check('600 23px "Fraunces Local"'))).toBe(true);
    expect(await page.evaluate(() => document.fonts.check('400 15px "Geist Local"'))).toBe(true);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: join(evidenceDir, `typography-${viewport.name}.png`), fullPage: true });
  }
});
