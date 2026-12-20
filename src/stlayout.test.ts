/**
 * A SillyTavern preset's request layout (I-W28, requirement 6; D-0052), against the reference.
 *
 * `stlayout.fixtures.json` holds what the pinned SillyTavern 1.20.1 sent to a recording endpoint for one preset and
 * chat (scratchpad probe s_layout, 20 Dec): every prompt its own message with its role, the examples and separators,
 * in-chat prompts at their depth, then squashed, and with names in the two ways the file can ask. Hearth builds the
 * same preset and chat here, with its own additions (Story World, recall) off, and must send the same messages.
 * Hearth's own layout for its own presets is pinned elsewhere and must not move (the last test).
 */
import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import { db, setSettings, wipe } from "./test-support";
import { exampleMessages, injectAtDepth, squash, withNames, type StMessage } from "./stlayout";
import { forAnthropic } from "./providers";
import FIXTURES from "./stlayout.fixtures.json";

const { app } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => Promise.resolve(app.fetch(new Request(`http://hearth.test${path}`, init), HOME));
const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** The probe's preset, as SillyTavern saves one: custom prompts are `system_prompt: false`. */
const PRESET = (over: Record<string, unknown> = {}) => {
  const custom = (identifier: string, name: string, content: string, role: string, extra: Record<string, unknown> = {}) =>
    ({ identifier, name, content, role, system_prompt: false, injection_position: 0, ...extra });
  const order = ["main", "u1", "worldInfoBefore", "personaDescription", "charDescription", "charPersonality", "scenario", "a1", "nsfw", "empty",
    "worldInfoAfter", "dialogueExamples", "chatHistory", "after", "jailbreak", "d1s", "d1u", "d1s2", "d0", "d9"];
  return {
    temperature: 1,
    prompts: [
      { identifier: "main", name: "Main Prompt", system_prompt: true, role: "system", content: "MAIN" },
      { identifier: "nsfw", name: "Auxiliary Prompt", system_prompt: true, role: "system", content: "NSFW" },
      { identifier: "jailbreak", name: "Post-History Instructions", system_prompt: true, role: "system", content: "JB" },
      ...["worldInfoBefore", "personaDescription", "charDescription", "charPersonality", "scenario", "worldInfoAfter", "dialogueExamples", "chatHistory"]
        .map((identifier) => ({ identifier, name: identifier, system_prompt: true, marker: true })),
      custom("u1", "U1", "USERPROMPT", "user"),
      custom("a1", "A1", "ASSTPROMPT", "assistant"),
      custom("d1s", "D1S", "DEPTH1SYS", "system", { injection_position: 1, injection_depth: 1, injection_order: 100 }),
      custom("d1u", "D1U", "DEPTH1USER", "user", { injection_position: 1, injection_depth: 1, injection_order: 100 }),
      custom("d1s2", "D1S2", "DEPTH1SYS-B", "system", { injection_position: 1, injection_depth: 1, injection_order: 50 }),
      custom("d0", "D0", "DEPTH0", "system", { injection_position: 1, injection_depth: 0, injection_order: 100 }),
      custom("d9", "D9", "DEPTH9", "system", { injection_position: 1, injection_depth: 9, injection_order: 100 }),
      custom("after", "AFTER", "AFTERHIST", "user"),
      custom("empty", "EMPTY", "", "system"),
    ],
    prompt_order: [{ character_id: 100001, order: order.map((identifier) => ({ identifier, enabled: true })) }],
    new_chat_prompt: "[Start a new Chat]", new_example_chat_prompt: "[Example Chat]",
    scenario_format: "{{scenario}}", personality_format: "{{personality}}", wi_format: "{0}",
    names_behavior: 0, squash_system_messages: false, send_if_empty: "",
    ...over,
  };
};

async function usePreset(preset: unknown) {
  const fd = new FormData();
  fd.append("files", new File([JSON.stringify(preset)], "layout.json"));
  expect((await ask("/api/import/presets", { method: "POST", body: fd })).status).toBe(200);
  const id = (db.query("SELECT id FROM presets ORDER BY created_at DESC LIMIT 1").get() as any).id;
  await ask(`/api/presets/${id}/activate`, { method: "POST" });
}

beforeEach(() => {
  wipe();
  db.query(`INSERT INTO characters (id, name, description, personality, scenario, mes_example, created_at)
            VALUES ('c1','Arwyn','DESC','PERS','SCEN',?,1)`).run("<START>\n{{user}}: EXU1\n{{char}}: EXC1\n<START>\n{{char}}: EXC2");
  db.query("INSERT INTO personas (id, name, description, created_at) VALUES ('p1','User','PERSONA',1)").run();
  db.query("INSERT INTO chats (id, character_id, persona_id, title, created_at, updated_at) VALUES ('t1','c1','p1','A chat',1,1)").run();
  const rows: [string, string, string][] = [["assistant", "Arwyn", "GREET User g=1"], ["user", "User", "first user"], ["assistant", "Arwyn", "REPLY"], ["user", "User", "second user"]];
  rows.forEach(([role, name, content], i) =>
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 't1', ?, ?, ?, ?)").run(`m${i}`, role, name, content, 10 + i));
  setSettings({ mode: "story", story_world: "0", recall: "0", provider: "openrouter", key_openrouter: "sk-proxy", model: "test/model" });
});

const inspect = async () => (await (await ask("/api/chats/t1/inspect", json({ mode: "reply", content: "" }))).json()) as any;
const shape = (ms: any[]) => ms.map((m) => ({ role: m.role, ...(m.name ? { name: m.name } : {}), content: m.content }));

describe("the request, message for message, as the reference sent it", () => {
  test("each prompt its own message with its role; examples, separators and in-chat prompts as upstream", async () => {
    await usePreset(PRESET());
    const r = await inspect();
    expect(r.layout).toBe("sillytavern");
    expect(r.system).toBe("");
    expect(shape(r.messages)).toEqual(FIXTURES.variants.base);
  });

  test("squashed, as the file asks", async () => {
    await usePreset(PRESET({ squash_system_messages: true }));
    expect(shape((await inspect()).messages)).toEqual(FIXTURES.variants.squash);
  });

  test("names on the transcript, as a name field and in the text", async () => {
    await usePreset(PRESET({ names_behavior: 1 }));
    expect(shape((await inspect()).messages)).toEqual(FIXTURES.variants.names1);
    await usePreset(PRESET({ names_behavior: 2 }));
    expect(shape((await inspect()).messages)).toEqual(FIXTURES.variants.names2);
  });

  test("what is generated is what was inspected: the request carries the same messages", async () => {
    await usePreset(PRESET());
    const real = globalThis.fetch;
    let body: any = null;
    globalThis.fetch = (async (_u: any, init: any) => { body ??= JSON.parse(init.body); return Response.json({ choices: [{ message: { content: "ok" } }] }); }) as any;
    try { await (await ask("/api/chats/t1/generate", json({ mode: "reply", content: "" }))).text(); } finally { globalThis.fetch = real; }
    expect(shape(body.messages)).toEqual(FIXTURES.variants.base);
  });
});

describe("Hearth's own parts keep their places in a SillyTavern layout", () => {
  test("Story World still goes after the transcript; a Hearth preset is laid out as it always was", async () => {
    setSettings({ story_world: "1" });
    db.query("UPDATE chats SET location = 'the gate of Bitterbridge' WHERE id = 't1'").run();
    await usePreset(PRESET());
    const r = await inspect();
    const at = r.messages.findIndex((m: any) => m.content.includes("Where the scene is: the gate of Bitterbridge"));
    expect(at).toBeGreaterThan(r.messages.findIndex((m: any) => m.content === "JB"));
    // A Hearth preset: one system prompt, user and assistant turns only, exactly as before.
    db.query("UPDATE presets SET is_active = 0").run();
    const h = await inspect();
    expect(h.layout).toBe("hearth");
    expect(h.system).toContain("DESC");
    expect(h.messages.every((m: any) => m.role === "user" || m.role === "assistant")).toBe(true);
  });

  test("a Hearth copy without the file is laid out by its list, with no in-chat prompts it cannot know about", async () => {
    await usePreset({ hearth_preset: 1, name: "copy", blocks: [
      { id: "main", name: "Main", role: "system", content: "MAIN {{.x = 1}}", enabled: true, marker: "main" },
      { id: "charDescription", name: "Char", role: "system", content: "", enabled: true, marker: "charDescription" },
      { id: "chatHistory", name: "History", role: "system", content: "", enabled: true, marker: "chatHistory" },
      { id: "jailbreak", name: "PHI", role: "system", content: "JB", enabled: true, marker: "jailbreak" },
    ] });
    const r = await inspect();
    expect(r.layout).toBe("sillytavern");
    const ms = shape(r.messages);
    expect(ms[0]).toEqual({ role: "system", content: "MAIN" });
    const start = ms.findIndex((m: any) => m.content === "[Start a new Chat]");
    expect(ms.slice(start + 1)).toEqual([
      { role: "assistant", content: "GREET User g=1" }, { role: "user", content: "first user" },
      { role: "assistant", content: "REPLY" }, { role: "user", content: "second user" }, { role: "system", content: "JB" },
    ]);
  });
});

describe("the pieces", () => {
  const h = (role: any, content: string): StMessage => ({ role, content });
  test("a depth past the start goes to the top; depth 0 is after the last message", () => {
    const out = injectAtDepth([h("user", "a"), h("assistant", "b")], [
      { id: "x", depth: 5, order: 100, role: "system", content: "TOP" },
      { id: "y", depth: 0, order: 100, role: "system", content: "END" },
    ]);
    expect(out.map((m) => m.content)).toEqual(["TOP", "a", "b", "END"]);
  });
  test("examples: a separator per block, one named line each, continuation lines kept", () => {
    expect(exampleMessages("<START>\nWren: hi\nArwyn: well\nmore\n<START>\nArwyn: again", "Arwyn", "Wren", "[Ex]")).toEqual([
      { role: "system", content: "[Ex]", keep: true }, { role: "system", name: "example_user", content: "hi" },
      { role: "system", name: "example_assistant", content: "well\nmore" },
      { role: "system", content: "[Ex]", keep: true }, { role: "system", name: "example_assistant", content: "again" },
    ]);
  });
  test("squash leaves separators and named lines alone and drops empty system messages", () => {
    expect(squash([h("system", "a"), h("system", ""), h("system", "b"), { role: "system", content: "[S]", keep: true }, h("system", "c")]))
      .toEqual([h("system", "a\nb"), { role: "system", content: "[S]", keep: true }, h("system", "c")]);
  });
  test("names: a field, made safe, or in the text; system messages are left alone", () => {
    expect(withNames([h("user", "x"), h("system", "s")], ["Ser Wren", "Nobody"], 1)).toEqual([{ role: "user", content: "x", name: "Ser_Wren" }, h("system", "s")]);
    expect(withNames([h("user", "x")], ["Wren"], 2)).toEqual([h("user", "Wren: x")]);
  });
  test("Anthropic: leading system turns join the system prompt, later ones are user turns, neighbours joined, a user turn first", () => {
    expect(forAnthropic("", [h("system", "A"), h("system", "B"), h("assistant", "g"), h("user", "u"), h("system", "D0"), h("system", "JB")])).toEqual({
      system: "A\n\nB", messages: [{ role: "user", content: "(begin the scene)" }, { role: "assistant", content: "g" }, { role: "user", content: "u\n\nD0\n\nJB" }],
    });
    // Hearth's own layout has no system turns, and goes exactly as before: nothing joined.
    expect(forAnthropic("SYS", [h("user", "a"), h("user", "b")])).toEqual({ system: "SYS", messages: [{ role: "user", content: "a" }, { role: "user", content: "b" }] });
  });
});

afterAll(() => {});
