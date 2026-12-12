import { createRequire } from "node:module";
import type { Page } from "@playwright/test";

const axeSource = createRequire(`${process.cwd()}/package.json`).resolve("axe-core/axe.min.js");
export const axeTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

export type AxeViolation = { id: string; impact: string | null; help: string; nodes: number; targets: string[] };

/** Runs axe-core (WCAG 2.0/2.1/2.2 A and AA + best practices) on the current page. Nothing is hidden, excluded or disabled. */
export async function runAxe(page: Page): Promise<AxeViolation[]> {
  if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ path: axeSource });
  return page.evaluate(async (tags) => {
    const result = await (window as unknown as { axe: { run: (c: Document, o: unknown) => Promise<{ violations: { id: string; impact: string | null; help: string; nodes: { target: unknown[] }[] }[] }> } }).axe.run(document, { runOnly: { type: "tag", values: tags } });
    return result.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 4).map(n => n.target.join(" ")) }));
  }, axeTags);
}
