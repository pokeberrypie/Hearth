/**
 * The runtime half of the feature inventory (docs/inventory-*.md §3): every visible control on every surface, in
 * story and tabletop mode, at phone and desktop size — read from a running Hearth in a real browser.
 *
 *   scripts/test-server.sh start <copy-of-a-library> 7991        # never your real library: this changes `mode`
 *   node scripts/inventory/crawl.cjs http://127.0.0.1:7991 out.json [chat-id]
 *   scripts/test-server.sh stop 7991
 *
 * With no chat id it opens the most recently updated chat. The mode setting is put back as it was found. Collapsed
 * <details> are opened before collecting. What it cannot reach (controls that appear only after an action it does not
 * take) is in the static parse instead (controls.py). Nothing here calls a model.
 *
 * Needs Playwright with a Chromium (pre-installed in the cloud environment; elsewhere `npx playwright install chromium`).
 */
const { chromium } = require("playwright");
const fs = require("fs");

const [B, OUT, CHAT_ARG] = process.argv.slice(2);
if (!B || !OUT) { console.error("usage: node crawl.cjs <base-url> <out.json> [chat-id]"); process.exit(2); }

const settings = (body) => fetch(`${B}/api/settings`, body
  ? { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
  : undefined).then((r) => r.json());

/** Every visible interactive element under a root, as "tag#id | label | data-*". Runs in the page. */
const collect = (rootSel) => {
  const root = rootSel ? document.querySelector(rootSel) : document.body;
  if (!root) return [];
  const els = [...root.querySelectorAll("button, a[href], input, select, textarea, summary, [role=button], [role=tab], [tabindex='0'], [contenteditable=true]")];
  return els.filter((e) => e.offsetParent || e.getClientRects().length).map((e) => {
    const lab = (e.getAttribute("aria-label") || e.title || (e.labels && e.labels[0] && e.labels[0].innerText) || e.innerText || e.placeholder || e.value || "")
      .replace(/\s+/g, " ").trim().slice(0, 70);
    const data = [...e.attributes].filter((a) => a.name.startsWith("data-") && a.name !== "data-tip")
      .map((a) => `${a.name.slice(5)}=${a.value.slice(0, 24)}`).join(" ").slice(0, 70);
    return `${e.tagName.toLowerCase()}${e.type && e.tagName === "INPUT" ? ":" + e.type : ""}${e.id ? "#" + e.id : ""} | ${lab}${data ? " | " + data : ""}`;
  });
};

(async () => {
  const original = (await settings()).mode || "story";
  const chats = await fetch(`${B}/api/chats`).then((r) => r.json()).catch(() => []);
  const CHAT = CHAT_ARG || (Array.isArray(chats) && chats[0] && chats[0].id);
  if (!CHAT) console.warn("no chat to open: chat surfaces will be empty");

  const b = await chromium.launch();
  const out = {};
  const put = (k, v) => { out[k] = [...new Set([...(out[k] || []), ...v])]; };
  try {
    for (const mode of ["story", "tabletop"]) {
      await settings({ mode });
      for (const [vpn, vp] of [["phone", { width: 390, height: 844 }], ["desktop", { width: 1366, height: 900 }]]) {
        const tag = `${mode}/${vpn}`;
        const ctx = await b.newContext({ viewport: vp });
        const p = await ctx.newPage();
        const errs = [], bad = [];
        p.on("pageerror", (e) => errs.push(String(e)));
        p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
        p.on("response", (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.request().method()} ${r.url().replace(B, "")}`); });
        const shut = () => p.evaluate(() => document.querySelectorAll("dialog[open]").forEach((d) => d.close()));
        const openChat = async () => { if (CHAT) { await p.evaluate((id) => window.openChat?.(id), CHAT); await p.waitForTimeout(2500); await shut(); } };

        await p.goto(B + "/", { waitUntil: "networkidle" });
        await p.waitForTimeout(6000); // the loading screen
        await shut();
        put(`Home screen [${tag}]`, await p.evaluate(collect, null));

        await openChat();
        put(`Chat screen [${tag}]`, await p.evaluate(collect, null));

        await p.click("#menuBtn").catch(() => {});
        await p.waitForTimeout(900);
        put(`Radial launcher (#chain) [${tag}]`, await p.evaluate(collect, "#chain"));
        await p.keyboard.press("Escape");
        await p.waitForTimeout(400);

        const tabs = await p.evaluate(() => [...new Set([...document.querySelectorAll("[data-tab]")].map((x) => x.dataset.tab))]);
        for (const t of tabs) {
          const opened = await p.evaluate((t) => {
            const btn = document.querySelector(`.raillink[data-tab="${t}"], .chainlink[data-tab="${t}"], [data-tab="${t}"]`);
            if (!btn) return false;
            btn.click();
            return true;
          }, t);
          await p.waitForTimeout(900);
          await p.evaluate((t) => document.querySelectorAll(`[data-panel="${t}"] details`).forEach((d) => (d.open = true)), t);
          await p.waitForTimeout(300);
          if (opened) put(`Panel: ${t} [${tag}]`, await p.evaluate(collect, `[data-panel="${t}"]`));
        }
        await p.keyboard.press("Escape");
        await shut();

        await openChat();
        await p.evaluate(() => document.querySelector("#chatMenuBtn")?.click());
        await p.waitForTimeout(1200);
        await p.evaluate(() => document.querySelectorAll("#chatSheet details").forEach((d) => (d.open = true)));
        await p.waitForTimeout(300);
        put(`Chat options sheet (#chatSheet) [${tag}]`, await p.evaluate(collect, "#chatSheet"));
        await shut();

        await p.evaluate(() => document.querySelector("#plusBtn")?.click());
        await p.waitForTimeout(600);
        put(`Composer + tray [${tag}]`, await p.evaluate(collect, "#composer"));
        await p.evaluate(() => document.querySelector("#plusBtn")?.click());

        put(`Title bar [${tag}]`, await p.evaluate(() => ["#barTitle", "#worldLine"].map((s) => {
          const e = document.querySelector(s);
          return e ? `${s} role=${e.getAttribute("role")} tabindex=${e.tabIndex} title=${e.title}` : `${s} missing`;
        })));

        await p.evaluate(() => document.querySelector("#worldLine")?.click());
        await p.waitForTimeout(1500);
        const swRoot = await p.evaluate(() => {
          const d = [...document.querySelectorAll("dialog[open], .worlddrawer, #storyWorld, [data-world-open]")].find((x) => x.offsetParent || x.open);
          return d ? (d.id ? "#" + d.id : "." + [...d.classList].join(".")) : null;
        });
        if (swRoot) {
          put(`Story World (${swRoot}) [${tag}]`, await p.evaluate(collect, swRoot));
          const n = await p.evaluate((r) => document.querySelector(r).querySelectorAll("[role=tab], .swtab, [data-sw]").length, swRoot);
          for (let i = 0; i < n; i++) {
            await p.evaluate(([r, i]) => document.querySelector(r).querySelectorAll("[role=tab], .swtab, [data-sw]")[i].click(), [swRoot, i]);
            await p.waitForTimeout(800);
            put(`Story World (${swRoot}) [${tag}]`, await p.evaluate(collect, swRoot));
          }
        }
        await shut();

        await p.evaluate(() => {
          const m = [...document.querySelectorAll("#thread .msg, #thread [data-id]")].pop();
          m?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
          m?.click();
        });
        await p.waitForTimeout(600);
        put(`Message actions [${tag}]`, await p.evaluate(() => {
          const m = [...document.querySelectorAll("#thread .msg, #thread [data-id]")].pop();
          return m ? [...m.querySelectorAll("button, [role=button]")].map((e) =>
            `${e.tagName.toLowerCase()} | ${(e.getAttribute("aria-label") || e.title || e.innerText).replace(/\s+/g, " ").trim().slice(0, 60)}`) : [];
        }));

        put(`Page errors [${tag}]`, errs);
        put(`Failed requests [${tag}]`, bad);
        await ctx.close();
      }
    }
  } finally {
    await settings({ mode: original });
    await b.close();
  }
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  for (const [k, v] of Object.entries(out)) console.log(`${String(v.length).padStart(4)}  ${k}`);
})().catch((e) => { console.error(e); process.exit(1); });
