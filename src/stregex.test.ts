/**
 * Regex scripts and the macro engine (D-0057), against the reference. `stregex.fixtures.json` holds what the pinned
 * SillyTavern 1.20.1 sent for two replies in one chat with eight scripts (scratchpad probe s_regex, 22 Dec):
 *   - a find evaluated raw ({{#if}} tripwires and flags), escaped ({{getvar}} made literal), or not at all;
 *   - replacements with macros, evaluated after the match is in them;
 *   - a prompt-side {{setvar}} at depth 1–2, seen by the preset's own prompts in the same request;
 *   - a variable a preset prompt sets, seen by a script only on the next request (scripts run first);
 *   - display scripts: DEUS's "macro engine off" tripwire matches nothing, a flagged one draws.
 * The page's display half is fed by GET /chats/:id/spells, checked here for the same two display scripts.
 */
import { beforeEach, describe, expect, test } from "bun:test";

import { db, setSettings, wipe } from "./test-support";
import { withTake } from "./stpreset";
import { applyScripts, compile, normaliseScript, scriptUsesMacros } from "./regex";
import FIXTURES from "./stregex.fixtures.json";
import { evaluate as evaluateMacros } from "./stmacro";

const { app } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => Promise.resolve(app.fetch(new Request(`http://hearth.test${path}`, init), HOME));
const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const base = { trimStrings: [], disabled: false, runOnEdit: true, minDepth: null, maxDepth: null };
const prompt = (o: Record<string, unknown>) => ({ ...base, placement: [1, 2], promptOnly: true, markdownOnly: false, substituteRegex: 0, ...o });
const SCRIPTS = [
  prompt({ id: "r1", scriptName: "trip", findRegex: "/{{#if .TRIP}}(?!){{/if}}TOKA/g", replaceString: "[A]", substituteRegex: 1 }),
  prompt({ id: "r2", scriptName: "flagged", findRegex: "/{{#if .flag}}TOKB{{else}}(?!){{/if}}/g", replaceString: "[B {{getvar::flag}} {{user}} $&]", substituteRegex: 1 }),
  prompt({ id: "r3", scriptName: "esc", findRegex: "/{{getvar::pat}}/g", replaceString: "[C]", substituteRegex: 2 }),
  prompt({ id: "r4", scriptName: "nosub", findRegex: "/{{getvar::pat}}/g", replaceString: "[D]" }),
  prompt({ id: "r5", scriptName: "mark", findRegex: "/^/", replaceString: "{{setvar::seen::yes}}", minDepth: 1, maxDepth: 2 }),
  prompt({ id: "r6", scriptName: "early", findRegex: "/TOKE/g", replaceString: "[E {{.early}}]" }),
  { ...base, id: "d1", scriptName: "dwarn", findRegex: "/$(?!{{#if .TRIP}}{{/if}})/", replaceString: "<b>WARN</b>", placement: [2], promptOnly: false, markdownOnly: true, substituteRegex: 1 },
  { ...base, id: "d2", scriptName: "dflag", findRegex: "/{{#if .flag}}REPLY{{else}}(?!){{/if}}/", replaceString: "SHOWN-{{getvar::flag}}", placement: [2], promptOnly: false, markdownOnly: true, substituteRegex: 1 },
];
const PRESET = {
  temperature: 1,
  prompts: [
    { identifier: "main", name: "Main Prompt", system_prompt: true, role: "system", content: "MAIN seen=[{{getvar::seen}}] dot=[{{.seen}}] {{.early = E1}}" },
    { identifier: "jailbreak", name: "Post-History Instructions", system_prompt: true, role: "system", content: "JB seen=[{{getvar::seen}}]" },
    { identifier: "charDescription", name: "charDescription", system_prompt: true, marker: true },
    { identifier: "chatHistory", name: "chatHistory", system_prompt: true, marker: true },
  ],
  prompt_order: [{ character_id: 100001, order: ["main", "charDescription", "chatHistory", "jailbreak"].map((identifier) => ({ identifier, enabled: true })) }],
  new_chat_prompt: "[Start a new Chat]", names_behavior: 0, squash_system_messages: false,
  extensions: { regex_scripts: SCRIPTS },
};

beforeEach(async () => {
  wipe();
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('c1','Arwyn','DESC',1)").run();
  db.query("INSERT INTO personas (id, name, description, created_at) VALUES ('p1','User','',1)").run();
  db.query("INSERT INTO chats (id, character_id, persona_id, title, created_at, updated_at) VALUES ('t1','c1','p1','A chat',1,1)").run();
  setSettings({ mode: "story", story_world: "0", recall: "0", provider: "openrouter", key_openrouter: "sk-proxy", model: "test/model", stream: "0" });
  const fd = new FormData();
  fd.append("files", new File([JSON.stringify(PRESET)], "regex.json"));
  await ask("/api/import/presets", { method: "POST", body: fd });
  const id = (db.query("SELECT id FROM presets ORDER BY created_at DESC LIMIT 1").get() as any).id;
  await ask(`/api/presets/${id}/activate`, { method: "POST" });
  // The greeting, with the variables the probe set before its first message (/setvar flag, pat; the card's g).
  db.query("INSERT INTO messages (id, chat_id, role, name, content, st_vars, created_at) VALUES ('m0','t1','assistant','Arwyn','GREET User g=1',?,10)")
    .run(withTake("", 0, { g: "1", flag: "on", pat: "a.b" }));
});

const user = (id: string, content: string, at: number) =>
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 't1', 'user', 'User', ?, ?)").run(id, content, at);
async function reply() {
  const real = globalThis.fetch;
  let body: any = null;
  globalThis.fetch = (async (_u: any, init: any) => { body ??= JSON.parse(init.body); return Response.json({ choices: [{ message: { content: "REPLY" } }] }); }) as any;
  try { await (await ask("/api/chats/t1/generate", json({ mode: "reply", content: "" }))).text(); } finally { globalThis.fetch = real; }
  return body.messages.map((m: any) => ({ role: m.role, content: m.content }));
}
/**
 * The reference keeps the space a variable assignment leaves at the end of a prompt ("MAIN … {{.early = E1}}" sends
 * "MAIN … "); Hearth trims a prompt's ends. Recorded in issues.md (I-W33) as a layout difference outside this repair.
 */
const ends = (ms: { role: string; content: string }[]) => ms.map((m) => ({ ...m, content: m.content.trimEnd() }));

describe("regex scripts through the macro engine, as the reference ran them", () => {
  test("two replies: finds, replacements, setvar before the preset's prompts, and a prompt's variable on the next", async () => {
    user("m1", "user TOKA TOKB TOKE a.b axb", 20);
    expect(ends(await reply())).toEqual(ends(FIXTURES.requests[0]));
    user("m3", "user second TOKB", (db.query("SELECT MAX(created_at) AS t FROM messages").get() as any).t + 1);
    expect(ends(await reply())).toEqual(ends(FIXTURES.requests[1]));
    // Stored as written: scripts change what is sent, never the chat.
    expect((db.query("SELECT content FROM messages WHERE id = 'm1'").get() as any).content).toBe("user TOKA TOKB TOKE a.b axb");
  });

  test("the page is handed what it needs to run display scripts: the tripwire matches nothing, the flagged one draws", async () => {
    const got = await (await ask("/api/chats/t1/spells")).json() as any;
    const idOf = (n: string) => (db.query("SELECT id FROM regex_scripts WHERE script LIKE ?").get(`%"${n}"%`) as any).id;
    expect(got.ids.sort()).toEqual([idOf("dwarn"), idOf("dflag")].sort());
    expect(got.locals).toMatchObject({ flag: "on" });
    // The page's own run (public/app.js applyDisplayScripts), with the same engine it loads (public/stmacro.js).
    const macro = (t: string) => evaluateMacros(t, { locals: structuredClone(got.locals), globals: structuredClone(got.globals), values: got.values }).text;
    const draw = (find: string, replace: string, text: string) =>
      text.replace(compile(macro(find))!, (...a) => macro(replace.replace(/\$(\d+)/g, (_, d) => (typeof a[Number(d)] === "string" ? a[Number(d)] : ""))));
    expect(draw("/$(?!{{#if .TRIP}}{{/if}})/", "<b>WARN</b>", "REPLY")).toBe("REPLY");
    // As the reference drew the reply: "SHOWN-on".
    expect(draw("/{{#if .flag}}REPLY{{else}}(?!){{/if}}/", "SHOWN-{{getvar::flag}}", "REPLY")).toBe(FIXTURES.shown[2].replace(/<\/?p>/g, ""));
    // A replacement's macros read the match: DEUS's format check builds "{{#if .scratchpad$17}}" (I-W34). A group that
    // took part makes the name unknown, so nothing is drawn; one that did not leaves the switch itself.
    expect(draw("/^(?:(a)|b)/", "{{#if .flag$1}}MISSED{{/if}}", "a")).toBe("");
    expect(draw("/^(?:(a)|b)/", "{{#if .flag$1}}MISSED{{/if}}", "b")).toBe("MISSED");
  });

  test("without the engine, a script keeps only {{char}} and {{user}}, as before", () => {
    const s = normaliseScript({ ...SCRIPTS[1] });
    expect(scriptUsesMacros(s)).toBe(true);
    expect(applyScripts("TOKB", [s], "prompt", 1, 0, { user: "User" })).toBe("TOKB");
    expect(scriptUsesMacros(normaliseScript({ ...base, findRegex: "/{{char}}/", replaceString: "{{match}} {{user}}", substituteRegex: 1 }))).toBe(false);
  });
});
