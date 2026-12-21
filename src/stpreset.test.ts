/**
 * A SillyTavern preset's macros, evaluated in assembly (I-W28), and the variables each take keeps (stpreset.ts).
 *
 * Through the app: imported, activated, inspected and sent, with the provider stubbed. Upstream adds every
 * generation's changes to one store, so a swipe counts again; Hearth starts each take from the take before it, so a
 * swipe or a second inspection sees the same state the first did (approved deviation, 20 Dec).
 */
import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import { db, getSettings, setSettings, wipe } from "./test-support";
import { baseVars, takeVars, withTake } from "./stpreset";

const { app } = await import("./index");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) =>
  Promise.resolve(app.fetch(new Request(`http://hearth.test${path}`, init), HOME));
const json = (body: unknown): RequestInit =>
  ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** A small preset in DEUS EX MACHINA's style: switches set in one prompt, read by conditions in later ones. */
const PRESET = {
  temperature: 0.8,
  prompts: [
    { identifier: "main", name: "Main Prompt", system_prompt: true, role: "system", content: "{{.n += 1}}Turn {{.n}} for {{char}}." },
    { identifier: "switches", name: "Switches", role: "system", content: "{{// toggles}}{{.conflict = off}}{{.status = on}}{{trim}}" },
    { identifier: "directives", name: "Response Directives", role: "system",
      content: "Write: @Scene{{#if .status}} → @Status{{/if}}{{#if .conflict}} → @Conflict{{/if}}" },
    { identifier: "conflict", name: "Conflict", role: "system", content: "{{if .conflict}}\nTrack the @Conflict.\n{{/if}}" },
    { identifier: "odd", name: "Odd", role: "system", content: "Mood: {{nosuchmacro}}" },
    { identifier: "charDescription", name: "Char Description", system_prompt: true, marker: true },
    { identifier: "chatHistory", name: "Chat History", system_prompt: true, marker: true },
  ],
  prompt_order: [{ character_id: 100001, order: ["main", "switches", "directives", "conflict", "odd", "charDescription", "chatHistory"]
    .map((identifier) => ({ identifier, enabled: true })) }],
};

async function usePreset(preset: unknown) {
  const fd = new FormData();
  fd.append("files", new File([JSON.stringify(preset)], "deus-like.json"));
  expect((await ask("/api/import/presets", { method: "POST", body: fd })).status).toBe(200);
  const id = (db.query("SELECT id FROM presets ORDER BY created_at DESC LIMIT 1").get() as any).id;
  await ask(`/api/presets/${id}/activate`, { method: "POST" });
}

function seed() {
  wipe();
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('c1','Arwyn','Lady of Old Oak.',1)").run();
  db.query("INSERT INTO personas (id, name, description, created_at) VALUES ('p1','Wren','',1)").run();
  db.query("INSERT INTO chats (id, character_id, persona_id, title, created_at, updated_at) VALUES ('t1','c1','p1','A chat',1,1)").run();
  db.query("INSERT INTO messages (id, chat_id, role, content, created_at) VALUES ('m0','t1','user','Hello.',10)").run();
  setSettings({ provider: "openrouter", key_openrouter: "sk-proxy", model: "test/model" });
}

/** The inspector's answer, with `system` read as everything sent in order: a SillyTavern preset puts its prompts in
 * messages of their own (D-0052), so the sent text is the system prompt and every message. */
const asSent = (r: any) => ({ ...r, system: [String(r.system ?? ""), ...(r.messages ?? []).map((m: any) => m.content)].join("\n\n") });
const inspect = async () => asSent((await (await ask("/api/chats/t1/inspect", json({ mode: "reply", content: "" }))).json()) as any);

const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });

/** Generates with the provider stubbed; returns the system text that was sent. */
async function send(mode: string, content = "") {
  let sent: any = null;
  globalThis.fetch = (async (_url: any, init: any) => {
    sent ??= JSON.parse(init.body); // the reply's request; the Steward's reading may follow it
    const enc = new TextEncoder();
    return new Response(new ReadableStream({ start(c) {
      c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: "Reply." } }] })}\n\n`));
      c.enqueue(enc.encode("data: [DONE]\n\n")); c.close();
    } }), { headers: { "content-type": "text/event-stream" } });
  }) as any;
  const res = await ask("/api/chats/t1/generate", json({ mode, content }));
  await res.text();
  globalThis.fetch = realFetch;
  return sent.messages.filter((m: any) => m.role === "system").map((m: any) => m.content).join("\n");
}

describe("a conditional SillyTavern preset, in the prompt", () => {
  beforeEach(seed);

  test("sections switched off by its own variables are not sent, nor named in its directives", async () => {
    await usePreset(PRESET);
    const r = await inspect();
    expect(r.system).toContain("Write: @Scene → @Status");
    expect(r.system).not.toContain("@Conflict");
    expect(r.system.replace("{{nosuchmacro}}", "")).not.toContain("{{"); // only the unknown macro, as written
    expect(r.system).not.toMatch(/# Conflict|# Switches/); // blocks that evaluate to nothing are dropped
    expect(r.system).toContain("Turn 1 for Arwyn.");
  });

  test("what its macros could not do is listed in the inspector, by block", async () => {
    await usePreset(PRESET);
    const r = await inspect();
    expect(r.compat).toEqual([expect.objectContaining({ kind: "unknown", macro: "{{nosuchmacro}}", block: "Odd" })]);
    expect(r.system).toContain("Mood: {{nosuchmacro}}"); // left as written, as SillyTavern leaves it
  });

  test("inspecting changes nothing: the same state twice, nothing stored", async () => {
    await usePreset(PRESET);
    expect((await inspect()).system).toContain("Turn 1 ");
    expect((await inspect()).system).toContain("Turn 1 ");
    expect((db.query("SELECT COUNT(*) n FROM messages WHERE st_vars != ''").get() as any).n).toBe(0);
    expect(getSettings().st_globals ?? "").toBe("");
  });

  test("a reply keeps its take's state, and the next reply starts from it", async () => {
    await usePreset(PRESET);
    expect(await send("reply", "Well?")).toContain("Turn 1 ");
    const first = db.query("SELECT st_vars, swipe_index FROM messages WHERE role = 'assistant'").get() as any;
    expect(takeVars(first)).toEqual({ n: 1, conflict: "off", status: "on" });
    expect(await send("reply", "And then?")).toContain("Turn 2 ");
  });

  test("swipes and continues start from the take before, not on top of the one they replace", async () => {
    await usePreset(PRESET);
    await send("reply", "Well?");
    expect(await send("swipe")).toContain("Turn 1 ");
    expect(await send("swipe")).toContain("Turn 1 ");
    expect(await send("continue")).toContain("Turn 1 ");
    const row = db.query("SELECT st_vars, swipe_index, swipes FROM messages WHERE role = 'assistant'").get() as any;
    expect(JSON.parse(row.swipes)).toHaveLength(3);
    expect(JSON.parse(row.st_vars).map((v: any) => v?.n)).toEqual([1, 1, 1]);
    // Upstream's counter would read 4 by now; the next reply here is the second.
    expect(await send("reply", "Next.")).toContain("Turn 2 ");
  });

  test("a plain preset is untouched: no engine, nothing stored", async () => {
    await usePreset({ ...PRESET, prompts: PRESET.prompts.map((p) => p.identifier === "main" ? { ...p, content: "Write {{char}}." } : p)
      .filter((p) => ["main", "charDescription", "chatHistory"].includes(p.identifier)) });
    const r = await inspect();
    expect(r.compat).toBeNull();
    await send("reply", "Well?");
    expect((db.query("SELECT COUNT(*) n FROM messages WHERE st_vars != ''").get() as any).n).toBe(0);
  });

  test("tracker sheets: a SillyTavern preset keeps them all by default, as SillyTavern sends them", () => {
    expect(getSettings().tracker_keep_st).toBe("31");
    expect(getSettings().tracker_keep).toBe("4");
  });
});

describe("the per-take store", () => {
  test("reads the state of the chosen swipe, and the latest earlier take that has one", () => {
    const row = { st_vars: withTake(withTake("", 0, { n: 1 }), 1, { n: 5 }), swipe_index: 1 };
    expect(takeVars(row)).toEqual({ n: 5 });
    expect(takeVars({ ...row, swipe_index: 0 })).toEqual({ n: 1 });
    expect(baseVars([row, { st_vars: "", swipe_index: 0 }])).toEqual({ n: 5 });
    expect(baseVars([{ st_vars: "not json" }])).toEqual({});
  });
});

describe("Continue in a new chat (requirement 2, 20 Dec)", () => {
  beforeEach(seed);

  test("the new chat starts from the variables the story ended on, not from nothing", async () => {
    await usePreset(PRESET);
    expect(await send("reply", "Go on.")).toContain("Turn 1 for Arwyn.");
    expect(await send("reply", "And again.")).toContain("Turn 2 for Arwyn.");
    globalThis.fetch = (async () => Response.json({ choices: [{ message: { content: "They met; twice they spoke." } }] })) as any;
    const res = await ask("/api/chats/t1/carry-on", { method: "POST" });
    globalThis.fetch = realFetch;
    expect(res.status).toBe(200);
    const id = ((await res.json()) as any).id;
    const carried = db.query("SELECT st_vars, swipe_index FROM messages WHERE chat_id = ?").get(id) as any;
    expect(takeVars(carried)).toMatchObject({ n: 2, conflict: "off", status: "on" });
    // Its first reply counts on from there, as the old chat's next one would have.
    const next = asSent((await (await ask(`/api/chats/${id}/inspect`, json({ mode: "reply", content: "" }))).json()) as any);
    expect(next.system).toContain("Turn 3 for Arwyn.");
  });

  test("a story with no preset state carries none", async () => {
    db.query("INSERT INTO messages (id, chat_id, role, content, created_at) VALUES ('m1','t1','assistant','Hi.',11)").run();
    globalThis.fetch = (async () => Response.json({ choices: [{ message: { content: "They met." } }] })) as any;
    const res = await ask("/api/chats/t1/carry-on", { method: "POST" });
    globalThis.fetch = realFetch;
    const id = ((await res.json()) as any).id;
    expect((db.query("SELECT st_vars FROM messages WHERE chat_id = ?").get(id) as any).st_vars).toBe("");
  });
});

/*
 * Card fields, the typed message and the greeting (requirement 5). Each expectation is what the pinned SillyTavern
 * 1.20.1 did with the same text (scratchpad probes s_card, s_card2, s_card3 against the recorder, 20 Dec):
 *   typed message first (at send), then system prompt, examples, description, personality, persona, scenario,
 *   post-history, creator notes, then the preset's prompts; {{description}} inside a card field is empty, inside a
 *   preset prompt it is the evaluated description; the greeting is evaluated and stored.
 */
describe("macros in the card, the typed message and the greeting (requirement 5)", () => {
  beforeEach(seed);
  const card = (f: Record<string, string>) => {
    for (const [k, v] of Object.entries(f)) db.query(`UPDATE characters SET ${k} = ? WHERE id = 'c1'`).run(v);
  };
  const MAIN_ONLY = {
    prompts: [
      { identifier: "main", name: "Main Prompt", system_prompt: true, role: "system", content: "MAIN n={{.n}} d={{.d}} desc=[{{description}}] {{.flag = yes}}" },
      { identifier: "charDescription", name: "Char Description", system_prompt: true, marker: true },
      { identifier: "charPersonality", name: "Char Personality", system_prompt: true, marker: true },
      { identifier: "scenario", name: "Scenario", system_prompt: true, marker: true },
      { identifier: "dialogueExamples", name: "Chat Examples", system_prompt: true, marker: true },
      { identifier: "chatHistory", name: "Chat History", system_prompt: true, marker: true },
    ],
    prompt_order: [{ character_id: 100001, order: ["main", "charDescription", "charPersonality", "scenario", "dialogueExamples", "chatHistory"]
      .map((identifier) => ({ identifier, enabled: true })) }],
  };

  test("the card is evaluated before the preset, in upstream's order, and the preset reads what it set", async () => {
    card({
      description: "DESC n={{.n += 1}}{{.n}} d={{.d = fromDesc}} inner=[{{description}}]",
      personality: "PERS n={{.n}}",
      scenario: "SCEN {{if .flag}}flagged{{/if}}end",
      mes_example: "<START>\n{{char}}: EX n={{.n}}",
    });
    await usePreset(MAIN_ONLY);
    const r = await inspect();
    expect(r.system).toContain("DESC n=1 d= inner=[]");     // its own field's macro is empty inside it
    expect(r.system).toContain("PERS n=1");
    expect(r.system).toContain("SCEN end");                  // the preset's switch comes after the scenario
    expect(r.system).toContain("EX n=");                     // examples come before the description
    expect(r.system).not.toContain("EX n=1");
    expect(r.system).toContain("n=1 d=fromDesc desc=[DESC n=1 d= inner=[]]"); // the evaluated text, not evaluated again
  });

  test("a plain preset with a card that uses variables runs the engine for the card alone", async () => {
    card({ description: "Mood {{.m = calm}}{{.m}}; {{char}} and {{user}}." });
    const r = await inspect();
    expect(r.system).toContain("Mood calm; Arwyn and Wren.");
  });

  test("the typed message is evaluated at send, stored as evaluated, and its state is where the reply starts", async () => {
    await usePreset(PRESET);
    expect(await send("reply", "I ask {{char}} {{.n = 10}}twice: {{.n}}.")).toContain("Turn 11 for Arwyn.");
    const typed = db.query("SELECT content, st_vars, swipe_index FROM messages WHERE chat_id = 't1' AND role = 'user' ORDER BY created_at DESC LIMIT 1").get() as any;
    expect(typed.content).toBe("I ask Arwyn twice: 10.");
    expect(takeVars(typed)).toMatchObject({ n: "10" });
    // A swipe of the reply starts from the typed message's state again: 11, not 12.
    expect(await send("swipe")).toContain("Turn 11 for Arwyn.");
  });

  test("without the engine in use, a typed message is kept exactly as typed", async () => {
    await send("reply", "Literally {{.x = 1}} braces.");
    const typed = db.query("SELECT content, st_vars FROM messages WHERE chat_id = 't1' AND role = 'user' ORDER BY created_at DESC LIMIT 1").get() as any;
    expect(typed.content).toBe("Literally {{.x = 1}} braces.");
    expect(typed.st_vars).toBe("");
  });

  test("a new chat's greeting and alternates are evaluated, each swipe keeping its own state", async () => {
    await usePreset(PRESET);
    card({ first_message: "GREET {{user}} g={{.g = 1}}{{.g}}", alternate_greetings: JSON.stringify(["ALT g={{.g = 2}}{{.g}}"]) });
    db.query("UPDATE characters SET default_persona_id = 'p1' WHERE id = 'c1'").run();
    const id = ((await (await ask("/api/chats", json({ character_id: "c1" }))).json()) as any).id;
    const m = db.query("SELECT content, swipes, st_vars, swipe_index FROM messages WHERE chat_id = ?").get(id) as any;
    expect(m.content).toBe("GREET Wren g=1");
    expect(JSON.parse(m.swipes)).toEqual(["GREET Wren g=1", "ALT g=2"]);
    expect(takeVars(m)).toEqual({ g: "1" });
    expect(takeVars({ ...m, swipe_index: 1 })).toEqual({ g: "2" });
  });

  test("a macro the card cannot do is listed under the card field it is in", async () => {
    card({ personality: "{{nosuchmacro}}" });
    await usePreset(PRESET);
    expect((await inspect()).compat).toContainEqual(expect.objectContaining({ macro: "{{nosuchmacro}}", block: "Card: personality" }));
  });
});

/*
 * Requirements 1 and 4 (20 Dec): a Hearth copy of a SillyTavern preset is recognised as one without anything being
 * rewritten or asked; the original file can be attached to add back only what the copy lacks; the compatibility check
 * is given at import and in the preset's settings, not only in the prompt viewer.
 */
describe("recognising SillyTavern presets, and saying what they cannot do (requirements 1 and 4)", () => {
  beforeEach(seed);
  const hearthCopy = (blocks: any[], extra: Record<string, unknown> = {}) =>
    ({ hearth_preset: 1, name: "DEUS copy", temperature: "0.9", blocks, ...extra });
  const COPY_BLOCKS = [
    { id: "a1b2", name: "Switches", role: "system", content: "{{.conflict = off}}{{trim}}", enabled: true },
    { id: "c3d4", name: "Conflict", role: "system", content: "{{if .conflict}}Track it.{{/if}} Mine now.", enabled: true },
    { id: "e5f6", name: "Odd", role: "system", content: "{{nosuchmacro}}", enabled: false },
    { id: "charDescription", name: "Char Description", role: "system", content: "", enabled: true, marker: "charDescription" },
    { id: "chatHistory", name: "Chat History", role: "system", content: "", enabled: true, marker: "chatHistory" },
  ];
  const ORIGINAL = {
    temperature: 1.2, top_k: 40, new_chat_prompt: "[Begin]", assistant_prefill: "Sure,",
    prompts: [
      { identifier: "a1b2", name: "Switches", role: "system", content: "{{.conflict = on}}", injection_position: 0 },
      { identifier: "c3d4", name: "Conflict", role: "system", content: "{{if .conflict}}Track it.{{/if}}", injection_position: 1, injection_depth: 2 },
      { identifier: "e5f6", name: "Odd", role: "system", content: "{{nosuchmacro}}" },
      { identifier: "zz99", name: "Only in the file", role: "system", content: "x" },
      { identifier: "charDescription", name: "Char Description", system_prompt: true, marker: true },
      { identifier: "chatHistory", name: "Chat History", system_prompt: true, marker: true },
    ],
    prompt_order: [{ character_id: 100001, order: ["a1b2", "c3d4", "e5f6", "zz99", "charDescription", "chatHistory"].map((identifier) => ({ identifier, enabled: true })) }],
  };
  const presets = async () => (await (await ask("/api/presets")).json()) as any[];
  const importFile = async (json: unknown, name = "p.json") => {
    const fd = new FormData();
    fd.append("files", new File([JSON.stringify(json)], name));
    return (await (await ask("/api/import/presets", { method: "POST", body: fd })).json()) as any;
  };

  test("a Hearth copy written in SillyTavern's macros is recognised; a plain Hearth preset is not; a file is original", async () => {
    await importFile(hearthCopy(COPY_BLOCKS));
    await importFile({ hearth_preset: 1, name: "Plain", blocks: [{ id: "x", name: "Mine", role: "system", content: "Be brief, {{char}}.", enabled: true }] });
    await importFile(ORIGINAL, "orig.json");
    const kinds = Object.fromEntries((await presets()).map((p) => [p.name, p.st_kind]));
    expect(kinds).toEqual({ "DEUS copy": "recognised", Plain: "none", orig: "original" });
  });

  test("the import says what a SillyTavern preset cannot do, and what a copy lacks; a plain preset says nothing", async () => {
    const r = await importFile(hearthCopy([...COPY_BLOCKS.slice(0, 2), { ...COPY_BLOCKS[2], enabled: true }, ...COPY_BLOCKS.slice(3)]));
    expect(r.checks).toHaveLength(1);
    expect(r.checks[0]).toMatchObject({ name: "DEUS copy", kind: "recognised" });
    expect(r.checks[0].warnings).toEqual([expect.objectContaining({ kind: "unknown", macro: "{{nosuchmacro}}", block: "Odd" })]);
    expect(r.checks[0].needsOriginal.join(" ")).toContain("injection position, depth and order");
    expect(r.checks[0].recovered.join(" ")).toContain("order of the prompts");
    expect((await importFile({ hearth_preset: 1, name: "Plain", blocks: [] })).checks).toEqual([]);
  });

  test("the preset's settings give the same check; in-chat prompts are no longer a limit (D-0052), a Claude prefill is", async () => {
    await importFile(ORIGINAL, "orig.json");
    const id = (await presets()).find((p) => p.name === "orig").id;
    const c = (await (await ask(`/api/presets/${id}/compat`)).json()) as any;
    expect(c.kind).toBe("original");
    expect(c.warnings.map((w: any) => w.macro)).toContain("{{nosuchmacro}}");
    expect(c.limits.join(" ")).not.toContain("inside the chat");
    expect(c.limits.join(" ")).toContain("Claude prefill");
    expect(c.needsOriginal).toEqual([]);
  });

  test("a recognised copy is treated as a SillyTavern preset: its tracker sheets are kept by the SillyTavern count", async () => {
    await importFile(hearthCopy(COPY_BLOCKS));
    const id = (await presets()).find((p) => p.name === "DEUS copy").id;
    await ask(`/api/presets/${id}/activate`, { method: "POST" });
    setSettings({ tracker_keep: "1", tracker_keep_st: "31" });
    for (let i = 1; i <= 3; i++) db.query("INSERT INTO messages (id, chat_id, role, content, created_at) VALUES (?, 't1', 'assistant', ?, ?)").run(`s${i}`, `Reply ${i}.\n<status>sheet ${i}</status>`, 10 + i);
    let body: any = null;
    globalThis.fetch = (async (_u: any, init: any) => { body ??= JSON.parse(init.body); return Response.json({ choices: [{ message: { content: "ok" } }] }); }) as any;
    await (await ask("/api/chats/t1/generate", json({ mode: "reply", content: "" }))).text();
    globalThis.fetch = realFetch;
    const sent = body.messages.map((m: any) => m.content).join("\n");
    expect(sent).toContain("sheet 1"); // all kept, as SillyTavern sends them; Hearth's own count would have cut it
  });

  test("attaching the original keeps every change made in Hearth and adds only what the file has", async () => {
    await importFile(hearthCopy(COPY_BLOCKS));
    const id = (await presets()).find((p) => p.name === "DEUS copy").id;
    const before = db.query("SELECT data FROM presets WHERE id = ?").get(id) as any;
    const fd = new FormData();
    fd.append("file", new File([JSON.stringify(ORIGINAL)], "DEUS.json"));
    const r = (await (await ask(`/api/presets/${id}/original`, { method: "POST", body: fd })).json()) as any;
    expect(r).toMatchObject({ ok: true, matched: 3, onlyHere: [], onlyThere: ["Only in the file"] });
    const after = JSON.parse((db.query("SELECT data FROM presets WHERE id = ?").get(id) as any).data);
    const was = JSON.parse(before.data);
    expect(after.blocks).toEqual(was.blocks);          // the copy's own text, switches and order
    expect(after.temperature).toBe("0.9");              // the copy's sampling, not the file's 1.2
    expect(after.st.top_k).toBe(40);                     // what only the file had
    expect(after.st.new_chat_prompt).toBe("[Begin]");
    expect((await presets()).find((p) => p.id === id).st_kind).toBe("original");
    // And the export to SillyTavern is the copy's prompts on the file's settings.
    const out = (await (await ask(`/api/presets/${id}/export`)).json()) as any;
    expect(out.top_k).toBe(40);
    expect(out.prompts.find((p: any) => p.identifier === "c3d4")).toMatchObject({ content: "{{if .conflict}}Track it.{{/if}} Mine now.", injection_position: 1, injection_depth: 2 });
  });

  test("a file that is not the same preset, or a Hearth file, is refused and changes nothing", async () => {
    await importFile(hearthCopy(COPY_BLOCKS));
    const id = (await presets()).find((p) => p.name === "DEUS copy").id;
    const before = (db.query("SELECT data FROM presets WHERE id = ?").get(id) as any).data;
    const attach = async (json: unknown) => {
      const fd = new FormData();
      fd.append("file", new File([JSON.stringify(json)], "x.json"));
      return ask(`/api/presets/${id}/original`, { method: "POST", body: fd });
    };
    const other = await attach({ prompts: [{ identifier: "q1", name: "Q", content: "q" }], prompt_order: [] });
    expect(other.status).toBe(400);
    expect(((await other.json()) as any).error).toContain("0 of this preset's 3 prompts");
    expect((await attach(hearthCopy(COPY_BLOCKS))).status).toBe(400);
    expect((db.query("SELECT data FROM presets WHERE id = ?").get(id) as any).data).toBe(before);
  });
});
