// Reproducible count of hardcoded hex colors per file, at a git revision or in the working tree.
// Usage: node scripts/ux/hardcoded-colors.mjs [revision] file...   (revision "WORKTREE" reads the disk)
// Method: regex #rgb/#rgba/#rrggbb/#rrggbbaa outside url(...) and comments; lines that DEFINE a custom
// property (`--name: #hex`) are counted apart as token definitions, because they are the single place a hex belongs.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const [rev, ...files] = process.argv.slice(2);
const read = (f) => rev === "WORKTREE" ? readFileSync(f, "utf8") : execFileSync("git", ["show", `${rev}:${f}`], { encoding: "utf8", maxBuffer: 1 << 26 });
const rows = [];
for (const f of files) {
  let css;
  try { css = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/url\([^)]*\)/g, ""); } catch { rows.push({ file: f, error: "absent" }); continue; }
  const hex = /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b/g;
  const defs = (css.match(/--[a-z0-9-]+\s*:\s*#[0-9a-fA-F]{3,8}\b/g) ?? []).length;
  const all = (css.match(hex) ?? []).length;
  rows.push({ file: f, hardcodedInRules: all - defs, tokenDefinitions: defs, distinct: new Set(css.match(hex) ?? []).size });
}
console.table(rows);
