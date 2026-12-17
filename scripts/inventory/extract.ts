/**
 * The source-derived half of the feature inventory (docs/inventory-*.md §5–§7): every server route, every setting
 * and whether the page exposes it, and every popup menu.
 *
 * Routes are read from the running app itself — Hono keeps every registration in `app.routes` — so nothing is
 * pattern-matched and a route registered in a loop or a helper still counts. The app is loaded against a throwaway
 * database (src/test-support.ts), so no library is touched. Settings come from the live DEFAULTS object. Menus are
 * found by a string-aware scan of public/app.js, not by line ranges.
 *
 *   bun scripts/inventory/extract.ts > inventory-source.md
 *
 * Nothing here calls a model.
 */

import "../../src/test-support";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULTS, KEY_FIELDS } from "../../src/schema";

const { app } = await import("../../src/index");
const root = join(import.meta.dir, "..", "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const indexSrc = read("src/index.ts");
const appJs = read("public/app.js");
const page = read("public/index.html") + "\n" + appJs;

// ---- routes ---------------------------------------------------------------------------------------------------
type R = { method: string; path: string };
const routes: R[] = [];
const seen = new Set<string>();
for (const r of (app as any).routes as R[]) {
  if (r.method === "ALL") continue; // middleware (app.use), not an endpoint
  const k = `${r.method} ${r.path}`;
  if (seen.has(k)) continue;
  seen.add(k);
  routes.push(r);
}
/** Where a route is registered, for a reader to jump to: the line of its path literal, if it has one. */
const lineOf = (r: R) => {
  const lit = r.path.replace(/^\/api/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`\\b(api|app)\\.${r.method.toLowerCase()}\\(\\s*"${lit}"`).exec(indexSrc);
  return m ? ` (${indexSrc.slice(0, m.index).split("\n").length})` : "";
};
const groups = new Map<string, R[]>();
for (const r of routes) {
  const g = r.path.replace(/^\/api/, "").split("/")[1] || "/";
  groups.set(g, [...(groups.get(g) ?? []), r]);
}
console.log(`## Server routes\n\n${routes.length} endpoints in ${groups.size} groups, read from the app at runtime (line = src/index.ts).\n`);
for (const [g, rs] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
  console.log(`- **${g}** (${rs.length}): ${rs.map((r) => `\`${r.method} ${r.path}\`${lineOf(r)}`).join(", ")}`);
}

// ---- settings -------------------------------------------------------------------------------------------------
const exposedBy = (key: string) => {
  if (page.includes(`id="${key}"`)) return `#${key}`;
  if (new RegExp(`data-[a-z-]+="${key}"`).test(page)) return `[data-*="${key}"]`;
  if (new RegExp(`["'\`]?\\b${key}\\b["'\`]?\\s*:`).test(appJs)) return "set from app.js";
  return KEY_FIELDS.includes(key) ? "via the provider key field" : "no";
};
const keys = Object.keys(DEFAULTS);
console.log(`\n## Settings\n\n${keys.length} keys in DEFAULTS (src/schema.ts). "no" means no control was found by pattern — check by hand before calling it a gap.\n`);
console.log("| Key | Default | Exposed |\n|---|---|---|");
for (const k of keys) {
  const d = String(DEFAULTS[k]).slice(0, 30).replace(/\|/g, "\\|").replace(/\n/g, " ");
  console.log(`| \`${k}\` | \`${d}\` | ${exposedBy(k)} |`);
}

// ---- popup menus ----------------------------------------------------------------------------------------------
/** The text of the bracketed list starting at `open`, skipping brackets inside strings and comments. */
function bracketed(s: string, open: number): string {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (c === "/" && s[i + 1] === "/") { i = s.indexOf("\n", i); continue; }
    if (c === "/" && s[i + 1] === "*") { i = s.indexOf("*/", i) + 1; continue; }
    if (c === '"' || c === "'" || c === "`") {
      for (i++; i < s.length && s[i] !== c; i++) if (s[i] === "\\") i++;
      continue;
    }
    if (c === "[") depth++;
    if (c === "]" && --depth === 0) return s.slice(open, i + 1);
  }
  return "";
}
console.log(`\n## Popup menus (popMenu call sites in public/app.js)\n`);
for (const m of appJs.matchAll(/\bpopMenu\(\s*[\w.$]+\s*,\s*\[/g)) {
  if (appJs.slice(Math.max(0, m.index! - 9), m.index!) === "function ") continue;
  const list = bracketed(appJs, m.index! + m[0].length - 1);
  const labels = [...list.matchAll(/\blabel:\s*(["'`])((?:\\.|(?!\1).)*)\1/g)].map((x) => x[2]);
  console.log(`- app.js:${appJs.slice(0, m.index!).split("\n").length} — ${labels.join(" · ") || "(labels computed at runtime)"}`);
}
process.exit(0);
