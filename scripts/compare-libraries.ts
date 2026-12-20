/**
 * Compare two Hearth libraries table by table (for a backup restored into an empty library, against the original):
 * row counts, and rows compared with their columns in name order, so a column added in a different place by a
 * migration is not a difference. Prints only tables that differ, with a few rows from each side.
 *
 *   bun scripts/compare-libraries.ts <original hearth.db> <restored hearth.db>
 *
 * A default (no credentials) backup is expected to differ in exactly SCRUB_SECRETS (src/backup.ts): settings keys and
 * host_key gone, share and player tokens new, shares closed.
 */
import { Database } from "bun:sqlite";
import { createHash } from "crypto";
const a = new Database(process.argv[2], { readonly: true }), b = new Database(process.argv[3], { readonly: true });
const tables = (d: Database) => (d.query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all() as any[]).map((r) => r.name);
const tb = new Set(tables(b));
const h = (d: Database, t: string) => { const rows = d.query(`SELECT * FROM "${t}"`).all().map((r: any) => JSON.stringify(Object.fromEntries(Object.entries(r).sort(([x], [y]) => x.localeCompare(y))))).sort(); return [rows.length, createHash("sha1").update(rows.join("\n")).digest("hex").slice(0, 10), rows] as const; };
for (const t of tables(a)) {
  if (!tb.has(t)) { console.log("MISSING TABLE", t); continue; }
  const [na, ha, ra] = h(a, t), [nb, hb, rb] = h(b, t);
  if (ha === hb) continue;
  const sb = new Set(rb), sa = new Set(ra);
  const onlyA = ra.filter((r) => !sb.has(r)), onlyB = rb.filter((r) => !sa.has(r));
  console.log(`DIFF ${t}: src ${na} rows, restored ${nb}; only in src ${onlyA.length}, only in restored ${onlyB.length}`);
  for (const r of onlyA.slice(0, 3)) console.log("   src:", r.slice(0, 220));
  for (const r of onlyB.slice(0, 3)) console.log("   dst:", r.slice(0, 220));
}
