/**
 * An imported preset's Main Prompt and Post-History Instructions are sent (I-D1).
 *
 * They were read in, kept, and shown in the preset editor as text to write — and never sent: the framing was always
 * the card's system prompt or Hearth's own, and the instructions after the history always the card's. The ruling
 * (R10): imported preset content must not be ignored; Hearth keeps its orchestration, respecting enabled blocks and
 * the override behaviour. These follow SillyTavern's own rules: the preset's text, replaced by the card's unless the
 * preset says otherwise, with `{{original}}` for what was replaced.
 */

import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import { db, setSettings, wipe } from "./test-support";
import { hearthFraming, mainOf, postHistoryOf, type Character } from "./prompt";

const { app } = await import("./index");

const CHAR: Character = { name: "Arwyn", description: "Lady of Old Oak.", personality: "", scenario: "", first_message: "" };

describe("the framing (Main Prompt)", () => {
  test("is the preset's text, with macros", () => {
    expect(mainOf(CHAR, "Wren", "Write {{char}} for {{user}}.")).toEqual({ text: "Write Arwyn for Wren.", from: "preset" });
  });
  test("is Hearth's own when the preset has none", () => {
    expect(mainOf(CHAR, "Wren", "  ")).toEqual({ text: hearthFraming("Arwyn", "Wren"), from: "hearth" });
  });
  test("is the card's when the card has one, and {{original}} is the preset's", () => {
    const card = { ...CHAR, system_prompt: "Gothic. {{original}}" };
    expect(mainOf(card, "Wren", "Be brief.")).toEqual({ text: "Gothic. Be brief.", from: "card" });
    // With nothing from the preset, the original is Hearth's framing.
    expect(mainOf(card, "Wren", "").text).toBe(`Gothic. ${hearthFraming("Arwyn", "Wren")}`);
  });
  test("stays the preset's when the preset does not let the card override it", () => {
    expect(mainOf({ ...CHAR, system_prompt: "Gothic." }, "Wren", "Be brief.", false)).toEqual({ text: "Be brief.", from: "preset" });
  });
});

describe("the instructions after the history (Post-History Instructions)", () => {
  test("are the preset's text", () => {
    expect(postHistoryOf(CHAR, "Wren", "Never speak for {{user}}.")).toEqual({ text: "Never speak for Wren.", from: "preset" });
  });
  test("are the card's when it has its own, with {{original}} for the preset's", () => {
    const card = { ...CHAR, post_history: "{{original}} Keep it short." };
    expect(postHistoryOf(card, "Wren", "Stay in character.")).toEqual({ text: "Stay in character. Keep it short.", from: "card" });
    expect(postHistoryOf(card, "Wren", "Stay in character.", false)).toEqual({ text: "Stay in character.", from: "preset" });
  });
  test("are nothing when neither has any", () => {
    expect(postHistoryOf(CHAR, "Wren", "")).toEqual({ text: "", from: "" });
  });
});

// ---- through the app: imported, activated, inspected and sent ------------------------------------------------------

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) =>
  Promise.resolve(app.fetch(new Request(`http://hearth.test${path}`, init), HOME));
const json = (body: unknown): RequestInit =>
  ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** A SillyTavern chat-completion preset, as it exports one. */
const ST = (over: Record<string, unknown> = {}, prompts: Record<string, Record<string, unknown>> = {}) => ({
  temperature: 0.8,
  prompts: [
    { identifier: "main", name: "Main Prompt", system_prompt: true, role: "system", content: "PRESET MAIN: write {{char}}.", ...prompts.main },
    { identifier: "charDescription", name: "Char Description", system_prompt: true, marker: true },
    { identifier: "chatHistory", name: "Chat History", system_prompt: true, marker: true },
    { identifier: "jailbreak", name: "Post-History Instructions", system_prompt: true, role: "system", content: "PRESET PHI: never speak for {{user}}.", ...prompts.jailbreak },
  ],
  prompt_order: [{ character_id: 100001, order: [
    { identifier: "main", enabled: (prompts.main?.on as boolean) ?? true },
    { identifier: "charDescription", enabled: true },
    { identifier: "chatHistory", enabled: true },
    { identifier: "jailbreak", enabled: (prompts.jailbreak?.on as boolean) ?? true },
  ] }],
  ...over,
});

async function usePreset(preset: unknown) {
  const fd = new FormData();
  fd.append("files", new File([JSON.stringify(preset)], "probe.json"));
  expect((await ask("/api/import/presets", { method: "POST", body: fd })).status).toBe(200);
  const id = (db.query("SELECT id FROM presets ORDER BY created_at DESC LIMIT 1").get() as any).id;
  await ask(`/api/presets/${id}/activate`, { method: "POST" });
}

function seed(card: { system_prompt?: string; post_history?: string } = {}) {
  wipe();
  db.query("INSERT INTO characters (id, name, description, system_prompt, post_history, created_at) VALUES ('c1','Arwyn','Lady of Old Oak.',?,?,1)")
    .run(card.system_prompt ?? "", card.post_history ?? "");
  db.query("INSERT INTO personas (id, name, description, created_at) VALUES ('p1','Wren','',1)").run();
  db.query("INSERT INTO chats (id, character_id, persona_id, title, created_at, updated_at) VALUES ('t1','c1','p1','A chat',1,1)").run();
  db.query("INSERT INTO messages (id, chat_id, role, content, created_at) VALUES ('m0','t1','user','Hello.',10)").run();
  setSettings({ provider: "openrouter", key_openrouter: "sk-proxy", model: "test/model" });
}

const inspect = async () => (await (await ask("/api/chats/t1/inspect", json({ mode: "reply", content: "" }))).json()) as any;
const section = (r: any, label: string) => r.sections.find((s: any) => s.label === label);
/** Everything that is sent, in order: the system prompt and every message (a SillyTavern preset's layout puts its
 * prompts in messages of their own, D-0052). */
const sentText = (r: any) => [String(r.system ?? ""), ...(r.messages ?? []).map((m: any) => m.content)].join("\n\n");

describe("an imported preset, in the prompt", () => {
  beforeEach(() => seed());

  test("sends its Main Prompt as the framing, where the preset puts it", async () => {
    await usePreset(ST());
    const r = await inspect();
    expect(section(r, "Framing")).toMatchObject({ content: "PRESET MAIN: write Arwyn.", from: "preset" });
    expect(sentText(r)).not.toContain("collaborative roleplay");
    // The preset lists the framing before the character, and that order is kept.
    expect(sentText(r).indexOf("PRESET MAIN")).toBeGreaterThan(-1);
    expect(sentText(r).indexOf("PRESET MAIN")).toBeLessThan(sentText(r).indexOf("Lady of Old Oak."));
  });

  test("sends its Post-History Instructions after the conversation", async () => {
    await usePreset(ST());
    expect(section(await inspect(), "Instructions after the history"))
      .toMatchObject({ content: "PRESET PHI: never speak for Wren.", from: "preset" });
  });

  test("switched off, neither is sent", async () => {
    await usePreset(ST({}, { main: { on: false }, jailbreak: { on: false } }));
    const r = await inspect();
    expect(section(r, "Framing")).toBeUndefined();
    expect(section(r, "Instructions after the history")).toBeUndefined();
    expect(r.system).not.toContain("PRESET MAIN");
  });

  test("a card's own system prompt and instructions take their place, with {{original}}", async () => {
    seed({ system_prompt: "CARD MAIN. {{original}}", post_history: "CARD PHI." });
    await usePreset(ST());
    const r = await inspect();
    expect(section(r, "Framing")).toMatchObject({ content: "CARD MAIN. PRESET MAIN: write Arwyn.", from: "card" });
    expect(section(r, "Instructions after the history")).toMatchObject({ content: "CARD PHI.", from: "card" });
  });

  test("unless the preset prefers its own (prefer_character_* off)", async () => {
    seed({ system_prompt: "CARD MAIN.", post_history: "CARD PHI." });
    await usePreset(ST({ prefer_character_prompt: false, prefer_character_jailbreak: false }));
    const r = await inspect();
    expect(section(r, "Framing").from).toBe("preset");
    expect(section(r, "Instructions after the history").from).toBe("preset");
  });

  test("or forbids overrides on the prompt itself", async () => {
    seed({ system_prompt: "CARD MAIN.", post_history: "CARD PHI." });
    await usePreset(ST({}, { main: { forbid_overrides: true }, jailbreak: { forbid_overrides: true } }));
    const r = await inspect();
    expect(section(r, "Framing").content).toBe("PRESET MAIN: write Arwyn.");
    expect(section(r, "Instructions after the history").content).toBe("PRESET PHI: never speak for Wren.");
  });

  test("a switched-off post-history block still silences the card's own, as before", async () => {
    seed({ post_history: "CARD PHI." });
    await usePreset(ST({}, { jailbreak: { on: false } }));
    expect(section(await inspect(), "Instructions after the history")).toBeUndefined();
  });

  test("with no preset, the framing is the card's or Hearth's, as before", async () => {
    let r = await inspect();
    expect(section(r, "Framing")).toMatchObject({ content: hearthFraming("Arwyn", "Wren"), from: "hearth" });
    seed({ system_prompt: "CARD MAIN." });
    r = await inspect();
    expect(section(r, "Framing")).toMatchObject({ content: "CARD MAIN.", from: "card" });
  });

  test("the generation view no longer lists the override switches as kept but unused", async () => {
    await usePreset(ST({ prefer_character_prompt: false }));
    const { keptOnly } = await import("./presets");
    const data = JSON.parse((db.query("SELECT data FROM presets").get() as any).data);
    expect(keptOnly(data)).not.toContain("prefer_character_prompt");
  });
});

describe("the request that goes out", () => {
  const realFetch = globalThis.fetch;
  afterAll(() => { globalThis.fetch = realFetch; });

  test("carries the preset's Main Prompt in the system message and its instructions at the end", async () => {
    seed();
    await usePreset(ST());
    let sent: any = null;
    globalThis.fetch = (async (_url: any, init: any) => {
      sent = JSON.parse(init.body);
      const enc = new TextEncoder();
      return new Response(new ReadableStream({ start(c) {
        c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: "Yes." } }] })}\n\n`));
        c.enqueue(enc.encode("data: [DONE]\n\n")); c.close();
      } }), { headers: { "content-type": "text/event-stream" } });
    }) as any;
    const res = await ask("/api/chats/t1/generate", json({ mode: "reply", content: "Well?" }));
    await res.text();
    globalThis.fetch = realFetch;
    expect(sent).not.toBeNull();
    const system = sent.messages.filter((m: any) => m.role === "system").map((m: any) => m.content).join("\n");
    expect(system).toContain("PRESET MAIN: write Arwyn.");
    expect(system).not.toContain("collaborative roleplay");
    // Last of all, as SillyTavern sends it: a system message of its own, as written (D-0052).
    const last = sent.messages[sent.messages.length - 1];
    expect(last).toEqual({ role: "system", content: "PRESET PHI: never speak for Wren." });
    expect(sent.messages.findIndex((m: any) => m.content.includes("Well?"))).toBe(sent.messages.length - 2);
  });
});

describe("always-sent blocks a preset leaves out (I-D14)", () => {
  test("go where the default order puts them among the preset's, not in front of its framing", async () => {
    seed();
    db.query("UPDATE characters SET personality = 'Proud and careful.' WHERE id = 'c1'").run();
    db.query("UPDATE personas SET description = 'A wandering scribe.' WHERE id = 'p1'").run();
    await usePreset(ST());
    const r = await inspect();
    const at = (s: string) => sentText(r).indexOf(s);
    expect(at("PRESET MAIN")).toBeGreaterThan(-1);
    // The preset's own order (framing, then the card) stands; personality and persona follow, not lead.
    expect(at("PRESET MAIN")).toBeLessThan(at("Lady of Old Oak."));
    expect(at("Proud and careful.")).toBeGreaterThan(at("PRESET MAIN"));
    expect(at("A wandering scribe.")).toBeGreaterThan(at("Proud and careful."));
  });
});
