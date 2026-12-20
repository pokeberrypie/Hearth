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

const inspect = async () => (await (await ask("/api/chats/t1/inspect", json({ mode: "reply", content: "" }))).json()) as any;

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
