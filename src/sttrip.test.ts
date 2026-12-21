/**
 * A SillyTavern preset's round trips (D-0055): what comes in goes back out, and sends the same request after.
 *
 * - The SillyTavern export of an imported file is that file: its prompts with their in-chat placement, triggers and
 *   override locks, its order, every preset-level setting and every sampling field, Hearth's own or not.
 * - Re-importing the export sends the same request, with the same generation parameters.
 * - Hearth's own format keeps the preset whole, and a Hearth copy given its original file back is the original again.
 */
import { beforeEach, describe, expect, test } from "bun:test";

import { db, setSettings, wipe } from "./test-support";

const { app } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => Promise.resolve(app.fetch(new Request(`http://hearth.test${path}`, init), HOME));
const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** A file as SillyTavern saves one, with something set in every preset-level field. */
const FILE = {
  temperature: 0.85, frequency_penalty: 0.1, presence_penalty: 0.2, top_p: 0.9, top_k: 40, top_a: 0.1, min_p: 0.05,
  repetition_penalty: 1.05, openai_max_context: 32000, openai_max_tokens: 900, stream_openai: false, seed: 7,
  reasoning_effort: "low", logit_bias: [{ text: "x", value: -50 }], n: 1,
  wrap_in_quotes: false, max_context_unlocked: true, show_external_models: false, bias_preset_selected: "Default (none)",
  new_chat_prompt: "[A new chat]", new_group_chat_prompt: "[A new group chat]", new_example_chat_prompt: "[Example]",
  continue_nudge_prompt: "[Go on, {{char}}]", impersonation_prompt: "[As {{user}}]", group_nudge_prompt: "[Only {{char}}]",
  scenario_format: "Scenario: {{scenario}}", personality_format: "Personality: {{personality}}", wi_format: "[{0}]",
  names_behavior: 2, squash_system_messages: true, send_if_empty: "(…)", continue_prefill: true, continue_postfix: "\n",
  assistant_prefill: "", assistant_impersonation: "", use_sysprompt: false,
  prompts: [
    { identifier: "main", name: "Main Prompt", system_prompt: true, role: "system", content: "Write {{char}}.", forbid_overrides: true },
    { identifier: "jailbreak", name: "Post-History Instructions", system_prompt: true, role: "system", content: "Stay in the scene." },
    ...["personaDescription", "charDescription", "charPersonality", "scenario", "dialogueExamples", "chatHistory", "worldInfoBefore", "worldInfoAfter"]
      .map((identifier) => ({ identifier, name: identifier, system_prompt: true, marker: true })),
    { identifier: "deep", name: "Deep", system_prompt: false, role: "user", content: "Remember the river.", injection_position: 1, injection_depth: 2, injection_order: 90 },
    { identifier: "onlyswipe", name: "Only on swipe", system_prompt: false, role: "system", content: "A different take.", injection_position: 0, injection_trigger: ["swipe"] },
    { identifier: "off", name: "Off", system_prompt: false, role: "system", content: "Never sent.", injection_position: 0 },
  ],
  prompt_order: [{ character_id: 100001, order: [
    "main", "worldInfoBefore", "personaDescription", "charDescription", "charPersonality", "scenario", "worldInfoAfter", "dialogueExamples",
    "onlyswipe", "chatHistory", "jailbreak", "deep", "off",
  ].map((identifier) => ({ identifier, enabled: identifier !== "off" })) }],
  extensions: { regex_scripts: [] },
};

async function importFile(file: unknown, name = "trip.json") {
  const fd = new FormData();
  fd.append("files", new File([JSON.stringify(file)], name));
  expect((await ask("/api/import/presets", { method: "POST", body: fd })).status).toBe(200);
  return (db.query("SELECT id FROM presets ORDER BY created_at DESC, rowid DESC LIMIT 1").get() as any).id as string;
}
const activate = (id: string) => ask(`/api/presets/${id}/activate`, { method: "POST" });

beforeEach(() => {
  wipe();
  db.query("INSERT INTO characters (id, name, description, personality, scenario, mes_example, created_at) VALUES ('c1','Arwyn','A ranger.','wary','An inn.',?,1)")
    .run("<START>\n{{user}}: Who?\n{{char}}: Me.");
  db.query("INSERT INTO personas (id, name, description, created_at) VALUES ('p1','Wren','A courier.',1)").run();
  db.query("INSERT INTO chats (id, character_id, persona_id, title, created_at, updated_at) VALUES ('t1','c1','p1','A chat',1,1)").run();
  [["assistant", "Evening."], ["user", "A room?"], ["assistant", "One left."], ["user", "I'll take it."]].forEach(([role, content], i) =>
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 't1', ?, ?, ?, ?)").run(`m${i}`, role, role === "user" ? "Wren" : "Arwyn", content, 10 + i));
  setSettings({ mode: "story", story_world: "0", recall: "0", provider: "openrouter", key_openrouter: "sk-proxy", model: "test/model" });
});

/** The request generate sends, with the model stood in. */
async function request(mode = "reply") {
  const real = globalThis.fetch;
  let body: any = null;
  globalThis.fetch = (async (_u: any, init: any) => { body ??= JSON.parse(init.body); return Response.json({ choices: [{ message: { content: "ok" } }] }); }) as any;
  try { await (await ask("/api/chats/t1/generate", json({ mode, content: "" }))).text(); } finally { globalThis.fetch = real; }
  // The reply it saved goes again, so the next request is made on the same chat.
  db.query("DELETE FROM messages WHERE chat_id = 't1' AND id NOT IN ('m0','m1','m2','m3')").run();
  return body;
}
const exported = async (id: string, q = "") => (await (await ask(`/api/presets/${id}/export${q}`)).json()) as any;

describe("SillyTavern's format", () => {
  test("the export of an imported file is the file", async () => {
    const out = await exported(await importFile(FILE));
    for (const [k, v] of Object.entries(FILE)) if (!["prompts", "prompt_order", "extensions"].includes(k)) expect([k, out[k]]).toEqual([k, v]);
    // Regex scripts are Hearth's own records, exported from there; none here, and none is "none".
    expect(out.extensions?.regex_scripts ?? []).toEqual([]);
    for (const p of FILE.prompts) expect(out.prompts.find((x: any) => x.identifier === p.identifier)).toMatchObject(p);
    const order = (f: any) => f.prompt_order.find((o: any) => o.character_id === 100001).order;
    expect(order(out)).toEqual(order(FILE));
  });

  test("re-importing the export sends the same request, generation parameters included", async () => {
    const first = await importFile(FILE);
    await activate(first);
    const a = await request();
    await activate(await importFile(await exported(first), "again.json"));
    const b = await request();
    expect(b).toEqual(a);
  });

  test("the file's generation parameters reach the request", async () => {
    await activate(await importFile(FILE));
    const body = await request();
    expect(body).toMatchObject({ temperature: 0.85, top_p: 0.9, max_tokens: 900, frequency_penalty: 0.1, presence_penalty: 0.2 });
  });
});

describe("Hearth's own format and the original file", () => {
  test("Hearth's export brings the preset back whole: the same data, the same request", async () => {
    const first = await importFile(FILE);
    await activate(first);
    const a = await request();
    const back = await importFile(await exported(first, "?format=hearth"), "back.preset.json");
    const data = (id: string) => JSON.parse((db.query("SELECT data FROM presets WHERE id = ?").get(id) as any).data);
    expect(data(back)).toEqual(data(first));
    await activate(back);
    expect(await request()).toEqual(a);
  });

  test("a Hearth copy without the file, given the original back, sends what the original sends", async () => {
    const orig = await importFile(FILE);
    await activate(orig);
    const want = await request();
    const copy = await exported(orig, "?format=hearth");
    delete copy.st;
    const cid = await importFile(copy, "copy.preset.json");
    const fd = new FormData();
    fd.append("file", new File([JSON.stringify(FILE)], "orig.json"));
    expect((await ask(`/api/presets/${cid}/original`, { method: "POST", body: fd })).status).toBe(200);
    await activate(cid);
    expect(await request()).toEqual(want);
  });
});
