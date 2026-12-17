/**
 * A11 (R10): regex per background reader, never applied to all of them at once. A script runs for the Steward,
 * the Offstage, scene reactions or auto-lore only when the user chose that reader for it. Prompt and display
 * scripts stay distinct.
 */
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { applyForSystem, normaliseScript, toSillyTavern } from "./regex";
import { db, setSettings, wipe } from "./test-support";

const { app, stewardTurn, sceneTakes, takeNote, forgetPresence } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const send = (path: string, method: string, body?: unknown) =>
  app.fetch(new Request(`http://home.test${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), HOME);
const realFetch = globalThis.fetch;
let sent: string[] = [];
beforeEach(() => {
  sent = [];
  globalThis.fetch = (async (_u: any, init: any) => { sent.push(String(init.body)); return Response.json({ choices: [{ message: { content: "NONE" } }] }); }) as any;
});
afterEach(() => { globalThis.fetch = realFetch; });
afterAll(wipe);

const TAG = "/\\[OOC:[^\\]]*\\]/g";
describe("the script", () => {
  test("no readers unless chosen; unknown names dropped; kept through a Hearth export", () => {
    expect(normaliseScript({ scriptName: "x", findRegex: TAG }).systems).toEqual([]);
    const s = normaliseScript({ name: "x", find: TAG, display: false, prompt: false, systems: ["steward", "steward", "nobody"] });
    expect(s.systems).toEqual(["steward"]);
    expect(normaliseScript(toSillyTavern(s)).systems).toEqual(["steward"]);
    // Neither shown nor sent, only a reader: it stays that, and is not read as SillyTavern's "rewrite" (both).
    expect([s.display, s.prompt, s.rewrite]).toEqual([false, false, false]);
    expect((({ display, prompt }) => [display, prompt])(normaliseScript(toSillyTavern(s)))).toEqual([false, false]);
    // A SillyTavern script with neither flag and no readers is still a rewrite, run both ways.
    const st = normaliseScript({ scriptName: "z", findRegex: TAG, markdownOnly: false, promptOnly: false });
    expect([st.display, st.prompt, st.rewrite]).toEqual([true, true, true]);
    expect("systems" in toSillyTavern(normaliseScript({ scriptName: "y", findRegex: TAG }))).toBe(false);
  });
  test("runs for its reader only, by placement and depth", () => {
    const s = normaliseScript({ name: "x", find: TAG, replace: "", systems: ["offstage"], placement: [2], maxDepth: 1 });
    expect(applyForSystem("Hi [OOC: brb]", [s], "offstage", 2, 0)).toBe("Hi ");
    expect(applyForSystem("Hi [OOC: brb]", [s], "steward", 2, 0)).toBe("Hi [OOC: brb]");
    expect(applyForSystem("Hi [OOC: brb]", [s], "offstage", 1, 0)).toBe("Hi [OOC: brb]");
    expect(applyForSystem("Hi [OOC: brb]", [s], "offstage", 2, 2)).toBe("Hi [OOC: brb]");
  });
});

function seed() {
  wipe(); forgetPresence();
  setSettings({ mode: "story", provider: "openrouter", key_openrouter: "sk", model: "story/model", steward_every: "2", gossip_level: "off", scene_takes: "1", auto_lore_every: "2" });
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('a', 'Ser Arys Oakheart', 1)").run();
  db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES ('nb', 'notes', '[]', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, auto_lore_book_id) VALUES ('ch', 'a', 'Roseroad', 1, 1, 'nb')").run();
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m1','ch','user','','We ride on. [OOC: back in 5]', 2), ('m2','ch','assistant','Ser Arys Oakheart','Arys nods and mounts. [OOC: brb]', 3)").run();
  db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, source, visibility, created_at)
    VALUES ('e1', 'ch', 'm2', 'event', 'Arys mounts', 'With Ser Arys Oakheart.', 'steward', 'table', 5)`).run();
}
const script = (systems: string[]) => send("/api/regex", "POST", { name: "Drop OOC", find: TAG, replace: "", display: false, prompt: false, placement: [1, 2], systems });

describe("in the running app", () => {
  test("a script chosen for the Steward changes what the Steward reads, and nothing else", async () => {
    seed();
    expect((await script(["steward"])).status).toBeLessThan(300);
    expect(JSON.parse((db.query("SELECT script FROM regex_scripts").get() as any).script)).toMatchObject({ display: false, prompt: false, systems: ["steward"] });
    await stewardTurn("ch");
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.join("")).not.toContain("OOC");
    sent = [];
    await takeNote("ch");
    expect(sent.join("")).toContain("OOC: brb");
  });
  test("chosen for auto-lore and scene reactions, it reaches those and not the Steward", async () => {
    seed();
    await script(["notes", "takes"]);
    await takeNote("ch");
    expect(sent.join("")).toContain("We ride on.");
    expect(sent.join("")).not.toContain("OOC");
    sent = [];
    await sceneTakes("ch");
    expect(sent.join("")).toContain("Arys nods and mounts.");
    expect(sent.join("")).not.toContain("OOC");
    sent = [];
    await stewardTurn("ch");
    expect(sent.join("")).toContain("OOC: brb");
  });
  test("a prompt script does not reach a background reader", async () => {
    seed();
    await send("/api/regex", "POST", { name: "Drop OOC", find: TAG, replace: "", display: false, prompt: true, placement: [1, 2] });
    await stewardTurn("ch");
    expect(sent.join("")).toContain("OOC: brb");
  });
});
