/**
 * Phase 5, in a real browser at a phone's size: what only a page can show. The page served as the app serves it, a
 * story seeded into the test library, and Chromium (Playwright) at 390 × 844 with touch.
 *
 *   bun test ./src/phone.slow.ts      (slow: run at checkpoints and before a build, like the chaos suite)
 *
 * - D-0047: the Offstage invitation is up before the reply, and what it holds is in no prompt until let in.
 * - I-M1: the ledger's long parts fold, and stay as they were left.
 * - I-M2: Story World scrolls as one on a phone; its tabs, all six in sight, and its close button stay in reach.
 * - I-M3: the keyboard opening keeps a reader at the end of the thread at the end, and leaves one who scrolled up.
 * - I-M4, I-M5: small controls answer a thumb about 44px across, and side-by-side ones split the space between them at
 *   the midpoint — so a tap meant for Edit never lands on Remove.
 * - I-M7: where Story World names a setting, the words open the settings at that system's card.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { join } from "node:path";
import { db, setSettings, wipe } from "./test-support";

const { app } = await import("./index");
// Playwright is not one of Hearth's dependencies: it is the browser installed beside it (NODE_PATH), as in the
// development container. Missing, this suite fails saying so rather than passing without a browser.
const { chromium } = (() => {
  for (const at of ["playwright", ...String(process.env.NODE_PATH ?? "").split(":").filter(Boolean).map((d) => join(d, "playwright"))]) {
    try { return require(at); } catch {}
  }
  throw new Error("Playwright is needed for this suite (bun test ./src/phone.slow.ts): install it, or set NODE_PATH to where it is.");
})();

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const PUBLIC = join(import.meta.dir, "..", "public");
let server: ReturnType<typeof Bun.serve>;
let browser: any;
let base = "";
const LONG = "The rain came on harder after that, drumming the shutters of the ford inn until the whole taproom seemed to lean closer to the fire. ".repeat(6);

beforeAll(async () => {
  wipe();
  setSettings({ mode: "story", provider: "openrouter", key_openrouter: "sk-proxy", model: "story/model", steward_on: "0", offstage_level: "off" });
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('j', 'Jaime Lannister', 1)").run();
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, persona_id) VALUES ('ch', 'j', 'The Hand', 1, 1, 'y')").run();
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('a', 'Arys Oakheart', 1)").run();
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('x1', 'ch', 'j', 0), ('x2', 'ch', 'a', 1)").run();
  for (let i = 0; i < 24; i++) {
    db.query("INSERT INTO messages (id, chat_id, role, name, character_id, content, created_at) VALUES (?, 'ch', ?, ?, ?, ?, ?)")
      .run(`m${i}`, i % 2 ? "assistant" : "user", i % 2 ? "Jaime Lannister" : "Yvenna Hightower", i % 2 ? "j" : null, i % 2 ? LONG : "We wait.", 10 + i);
  }
  // Something due from offstage, never answered; and a ledger long enough to need folding.
  db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, body, source, visibility, created_at, data) VALUES ('n1', 'ch', 'news', 'Mace Tyrell', 'a Tyrell steward rides in with a letter sealed in green wax', 'a rider', 'offstage', 'private', 5, ?)")
    .run(JSON.stringify({ due: 0, state: "travelling", tries: 0, mode: "scene" }));
  for (let i = 0; i < 12; i++) {
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, body, source, visibility, created_at, data) VALUES (?, 'ch', 'agenda', 'Mace Tyrell', ?, ?, 'user', 'private', ?, ?)")
      .run(`g${i}`, `to learn what Leyton's silence means, part ${i}`, "Highgarden cannot plan while Oldtown will not speak", 6 + i, JSON.stringify({ status: "active", horizon: "task" }));
  }
  server = Bun.serve({
    port: 0, hostname: "127.0.0.1",
    async fetch(req) {
      const path = new URL(req.url).pathname;
      if (!path.startsWith("/api/")) {
        const file = Bun.file(join(PUBLIC, path === "/" ? "index.html" : path));
        if (await file.exists()) return new Response(file);
      }
      return app.fetch(req, HOME);
    },
  });
  base = `http://127.0.0.1:${server.port}`;
  browser = await chromium.launch();
}, 60_000);

afterAll(async () => {
  await browser?.close();
  server?.stop(true);
  wipe();
});

async function phone() {
  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors: string[] = [];
  p.on("pageerror", (e: any) => errors.push(String(e)));
  // Opened only once the page has finished starting: a chat opened during start-up is put away again by it.
  await p.goto(base + "/", { waitUntil: "networkidle" });
  // And once the opening fire has parted: it lies over the whole page until then.
  await p.waitForSelector("#boot", { state: "detached", timeout: 15_000 });
  await p.evaluate(() => (globalThis as any).openChat("ch"));
  await p.waitForSelector("#thread .msg");
  await p.waitForTimeout(800);
  await p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d: any) => d.close()));
  return { p, errors };
}
const inspect = async () => JSON.stringify((await (await app.fetch(new Request("http://home.test/api/chats/ch/inspect", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), HOME)).json()).sections);

test("D-0047: the invitation is above the composer, and nothing it holds is in a prompt until let in", async () => {
  const { p, errors } = await phone();
  await p.waitForSelector("#scenePrompt:not([hidden])");
  const bar = await p.$eval("#scenePrompt", (e: any) => ({ text: e.innerText, bottom: e.getBoundingClientRect().bottom }));
  const composer = await p.$eval("#composer", (e: any) => e.getBoundingClientRect().top);
  expect(bar.text).toContain("Let it in");
  expect(bar.text).not.toContain("green wax");
  expect(bar.bottom).toBeLessThanOrEqual(composer + 1);
  expect(await inspect()).not.toContain("green wax");
  await p.click('[data-arrive="now"]');
  await p.waitForSelector("#scenePrompt", { state: "hidden" });
  expect(await inspect()).toContain("green wax");
  expect(errors).toEqual([]);
  await p.close();
}, 60_000);

test("I-M3: the keyboard opening keeps a reader at the end at the end, and one who scrolled up where they were", async () => {
  const { p } = await phone();
  const at = () => p.evaluate(() => { const s = document.querySelector("#scroll")!; return [Math.round(s.scrollTop), s.scrollHeight - s.clientHeight]; });
  await p.evaluate(() => { const s = document.querySelector("#scroll")!; s.scrollTop = s.scrollHeight; });
  await p.focus("#input");
  await p.setViewportSize({ width: 390, height: 544 });
  await p.waitForTimeout(400);
  const [top, max] = await at();
  expect(max - top).toBeLessThanOrEqual(2);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(300);
  await p.evaluate(() => { const s = document.querySelector("#scroll")!; s.scrollTop = s.scrollHeight - s.clientHeight - 1500; });
  await p.waitForTimeout(200);
  const [up] = await at();
  await p.setViewportSize({ width: 390, height: 544 });
  await p.waitForTimeout(400);
  expect((await at())[0]).toBe(up);
  await p.close();
}, 60_000);

test("I-M4: each of a reply's controls answers a tap 6px outside its drawn edge, and no neighbour takes it", async () => {
  const { p } = await phone();
  // Mid-screen, clear of the composer; and only the controls drawn (Read aloud is not, with no voice set up).
  await p.evaluate(() => document.querySelector("#thread .msg:last-child .tools")!.scrollIntoView({ block: "center" }));
  await p.waitForTimeout(200);
  const hits = await p.evaluate(() => [...document.querySelectorAll("#thread .msg:last-child .tools button")].filter((b) => b.getBoundingClientRect().width > 0).map((b) => {
    const r = b.getBoundingClientRect();
    const left = document.elementFromPoint(r.left - 6, r.top + r.height / 2)?.closest("button");
    const right = document.elementFromPoint(r.right + 6, r.top + r.height / 2)?.closest("button");
    return left === b && right === b;
  }));
  expect(hits.length).toBeGreaterThanOrEqual(4);
  expect(hits.every(Boolean)).toBe(true);
  await p.close();
}, 60_000);

test("I-M1, I-M2: Story World scrolls as one; every tab and the close stay in reach; the ledger folds and remembers", async () => {
  const { p, errors } = await phone();
  await p.evaluate(() => { try { localStorage.removeItem("hearth.wdfolds"); } catch {} });
  await p.click("#worldLine");
  await p.waitForSelector("#worldDialog[open] .wdtab");
  await p.evaluate(() => (document.querySelector('#worldDialog .wdtab[data-tab="offstage"]') as any).click());
  await p.waitForSelector("#wdUnseal");
  await p.click("#wdUnseal");
  await p.waitForSelector("details.wdfold");
  const folds = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll("details.wdfold")].map((d: any) => [d.dataset.fold, d.open])));
  expect(await folds()).toMatchObject({ goals: true, coming: false });
  // Every tab in sight, none under the close button.
  const tabs = await p.evaluate(() => {
    const c = document.querySelector("#wdClose")!.getBoundingClientRect();
    return [...document.querySelectorAll("#worldDialog .wdtab")].map((t) => { const r = t.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && !(r.right > c.left && r.left < c.right && r.bottom > c.top && r.top < c.bottom); });
  });
  expect(tabs.length).toBe(6);
  expect(tabs.every(Boolean)).toBe(true);
  // Scrolled well down: the tabs and the close are still at the top of the window, and the close still closes.
  await p.evaluate(() => { document.querySelector("#worldDialog")!.scrollTop = 1500; });
  await p.waitForTimeout(200);
  const held = await p.evaluate(() => {
    const d = document.querySelector("#worldDialog")!.getBoundingClientRect(), t = document.querySelector(".wdtabs")!.getBoundingClientRect(), c = document.querySelector("#wdClose")!.getBoundingClientRect();
    return { tabs: Math.round(t.top - d.top), close: Math.round(c.top - d.top), scrolled: document.querySelector("#worldDialog")!.scrollTop };
  });
  expect(held.scrolled).toBeGreaterThan(1000);
  expect(held.tabs).toBeLessThanOrEqual(2);
  expect(held.close).toBeLessThan(40);
  // A part opened is open next time.
  await p.evaluate(() => { (document.querySelector('details.wdfold[data-fold="coming"]') as any).open = true; });
  await p.waitForTimeout(100);
  await p.evaluate(() => (document.querySelector('#worldDialog .wdtab[data-tab="time"]') as any).click());
  await p.waitForTimeout(300);
  await p.evaluate(() => (document.querySelector('#worldDialog .wdtab[data-tab="offstage"]') as any).click());
  await p.waitForSelector("details.wdfold");
  expect(await folds()).toMatchObject({ goals: true, coming: true });
  await p.click("#wdClose");
  expect(await p.evaluate(() => (document.querySelector("#worldDialog") as any).open)).toBe(false);
  expect(errors).toEqual([]);
  await p.close();
}, 60_000);

/**
 * For every small control in `sel` that is drawn: how far its reach runs from its centre (to 25px each way), and, for
 * each pair standing side by side in one row, whether a tap 2px either side of the midpoint between them lands on the
 * nearer one — and never on the other.
 */
const reaches = (sel: string) => (globalThis as any).__page.evaluate((sel: string) => {
  const bs = [...document.querySelectorAll(sel)].filter((b) => b.getBoundingClientRect().width > 0) as HTMLElement[];
  const owner = (x: number, y: number) => document.elementFromPoint(x, y)?.closest("button, [role=button]");
  const out = { small: [] as string[], split: [] as string[], n: bs.length };
  for (const b of bs) {
    b.scrollIntoView({ block: "center" });
    const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let up = 0; while (up < 25 && owner(cx, cy - up - 1) === b && owner(cx, cy + up + 1) === b) up++;
    if (2 * up + 1 < 43) out.small.push(`${b.title || b.getAttribute("aria-label")}: ${2 * up + 1}px tall`);
    const next = b.nextElementSibling as HTMLElement | null;
    if (next?.matches(sel) && next.getBoundingClientRect().width > 0) {
      const n = next.getBoundingClientRect();
      if (Math.abs(n.top - r.top) < 4) {
        const mid = (r.right + n.left) / 2;
        // Close together, each owns its own side of the midpoint; far apart (Delete messages, set apart on purpose),
        // the space between may be nobody's, but never the other one's.
        const close = n.left - r.right < 16;
        const crossed = owner(mid - 2, cy) === next || owner(mid + 2, cy) === b;
        if (crossed || (close && (owner(mid - 2, cy) !== b || owner(mid + 2, cy) !== next))) out.split.push(`${b.title || b.getAttribute("aria-label")} | ${next.title || next.getAttribute("aria-label")}`);
      }
    }
  }
  return out;
}, sel);

test("I-M5: small controls are about 44px tall to a thumb, and neighbours meet at the midpoint without overlapping", async () => {
  const { p, errors } = await phone();
  (globalThis as any).__page = p;
  const check = async (what: string, sel: string) => {
    const r = await reaches(sel);
    expect(r.n, what).toBeGreaterThan(0);
    expect(r.small, what).toEqual([]);
    expect(r.split, what).toEqual([]);
  };
  await check("a reply's controls", "#thread .msg:last-child .tools button");
  await check("a reply's swipe arrows", "#thread .msg:last-child .swipes button");
  await p.evaluate(() => (document.querySelector("#plusBtn") as any).click());
  await p.waitForTimeout(600); // the tray rises into place
  await check("the + tray", ".hc-guided-actions .hc-round");
  await p.evaluate(() => (document.querySelector("#plusBtn") as any).click());
  await p.evaluate(() => (globalThis as any).pickPanel("cast"));
  await p.waitForSelector('[data-panel="cast"] .btools .bico');
  await p.waitForTimeout(600); // the drawer slides in
  // The cast panel's Edit and Remove, 23px icons a few px apart: their reaches split the gap, and Remove takes none of Edit's.
  await check("the cast panel's Edit and Remove", '[data-panel="cast"] .btools .bico');
  expect(errors).toEqual([]);
  await p.close();
}, 60_000);

test("I-M7: \"Story World settings → The Chronicle\" opens the settings on that card", async () => {
  const { p, errors } = await phone();
  await p.click("#worldLine");
  await p.waitForSelector('.wdhealth [data-settings="chronicle"]');
  await p.click('.wdhealth [data-settings="chronicle"]');
  await p.waitForTimeout(400);
  const at = await p.evaluate(() => ({
    dialog: (document.querySelector("#worldDialog") as any).open,
    panel: !(document.querySelector('[data-panel="world"]') as HTMLElement).hidden,
    open: [...document.querySelectorAll("details.swcard")].filter((d: any) => d.open).map((d: any) => d.dataset.card),
    top: Math.round(document.querySelector('details.swcard[data-card="chronicle"]')!.getBoundingClientRect().top),
  }));
  expect(at).toMatchObject({ dialog: false, panel: true });
  expect(at.open).toContain("chronicle");
  expect(at.top).toBeLessThan(120);
  expect(errors).toEqual([]);
  await p.close();
}, 60_000);


test("I-M9: the bin's Restore and Delete for good sit inside the panel, each on one line, none over another", async () => {
  db.query("INSERT INTO characters (id, name, created_at, deleted_at) VALUES ('gone', 'Hedge Knight', 1, ?)").run(Date.now());
  const { p, errors } = await phone();
  await p.evaluate(() => (globalThis as any).pickPanel("data"));
  await p.waitForSelector("#binList .rowtools button");
  await p.waitForTimeout(600); // the drawer slides in
  const boxes = await p.evaluate(() => {
    const panel = document.querySelector('[data-panel="data"]')!.getBoundingClientRect();
    return [...document.querySelectorAll("#binList .item")].map((row) => [...row.querySelectorAll(".rowtools button")].map((b) => {
      const r = b.getBoundingClientRect();
      // The words themselves, not the box: the fault was text running out of a 28px box, which stayed put.
      const range = document.createRange(); range.selectNodeContents(b);
      const lines = [...range.getClientRects()].filter((x) => x.width > 0);
      const words = range.getBoundingClientRect();
      return { text: (b as HTMLElement).innerText, left: words.left, right: words.right, top: r.top, lines: lines.length,
        inBox: words.left >= r.left - 1 && words.right <= r.right + 1, inside: words.left >= panel.left - 1 && words.right <= panel.right + 1 };
    }));
  });
  expect(boxes.length).toBeGreaterThan(0);
  for (const row of boxes) {
    for (const b of row) { expect(b, b.text).toMatchObject({ lines: 1, inBox: true, inside: true }); }
    for (let i = 1; i < row.length; i++) if (Math.abs(row[i].top - row[i - 1].top) < 4) expect(row[i].left).toBeGreaterThanOrEqual(row[i - 1].right);
  }
  expect(errors).toEqual([]);
  await p.close();
}, 60_000);
