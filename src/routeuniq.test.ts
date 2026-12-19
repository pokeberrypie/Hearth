/**
 * No two handlers for the same method and path (A15 item 8). Hono runs the first match, so a second registration
 * of an existing route is silently dead code — or silently shadows the older one. New routes are checked against
 * the inventory (scripts/inventory/extract.ts reads the same `app.routes`).
 */
import { test, expect } from "bun:test";
import "./test-support";
const { app } = await import("./index");

test("every method + path is registered once", () => {
  const seen = new Map<string, number>();
  for (const r of (app as any).routes as { method: string; path: string; handler: Function }[]) {
    if (r.method === "ALL") continue; // middleware (use) on a prefix, not an endpoint
    const k = `${r.method} ${r.path}`;
    seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const dup = [...seen].filter(([, n]) => n > 1).map(([k]) => k);
  expect(dup).toEqual([]);
});
