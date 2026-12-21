/**
 * Continue and impersonate with a SillyTavern preset (D-0053), against the reference.
 *
 * `stnudge.fixtures.json` holds what the pinned SillyTavern 1.20.1 sent (scratchpad probe s_nudge, 21 Dec) for a
 * continue with the file's nudge and with upstream's default, a continue by prefill, an impersonation with the file's
 * instruction and with the default, and the continued message as the chat kept it for three postfixes. Hearth builds
 * the same preset and chat and must send the same request and keep the same text. Hearth's own presets keep Hearth's
 * own continue (a prefill, joined with nothing) and impersonation instruction (the last test).
 */
import { beforeEach, describe, expect, test } from "bun:test";

import { db, setSettings, wipe } from "./test-support";
import FIXTURES from "./stnudge.fixtures.json";

const { app } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => Promise.resolve(app.fetch(new Request(`http://hearth.test${path}`, init), HOME));
const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

type V = keyof typeof FIXTURES.variants;
/** The probe's preset for a variant, as SillyTavern saves one. */
const PRESET = (v: V) => ({
  temperature: 1,
  prompts: [
    { identifier: "main", name: "Main Prompt", system_prompt: true, role: "system", content: "MAIN" },
    { identifier: "jailbreak", name: "Post-History Instructions", system_prompt: true, role: "system", content: "JB" },
    { identifier: "charDescription", name: "charDescription", system_prompt: true, marker: true },
    { identifier: "chatHistory", name: "chatHistory", system_prompt: true, marker: true },
  ],
  prompt_order: [{ character_id: 100001, order: ["main", "charDescription", "chatHistory", "jailbreak"].map((identifier) => ({ identifier, enabled: true })) }],
  new_chat_prompt: "[Start a new Chat]", names_behavior: 0, squash_system_messages: false,
  // The "def" variants leave upstream's defaults, which a file saved by SillyTavern carries; Hearth's defaults match.
  ...(v.endsWith("def") ? {} : { continue_nudge_prompt: "[NUDGE {{char}}: {{lastChatMessage}}]", impersonation_prompt: "[IMP as {{user}}]" }),
  continue_prefill: v === "contpre",
  continue_postfix: ({ post1: "", post2: "\n", post3: "\n\n" } as Record<string, string>)[v] ?? " ",
});

async function usePreset(preset: unknown) {
  const fd = new FormData();
  fd.append("files", new File([JSON.stringify(preset)], "nudge.json"));
  expect((await ask("/api/import/presets", { method: "POST", body: fd })).status).toBe(200);
  const id = (db.query("SELECT id FROM presets ORDER BY created_at DESC LIMIT 1").get() as any).id;
  await ask(`/api/presets/${id}/activate`, { method: "POST" });
}

beforeEach(() => {
  wipe();
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('c1','Arwyn','DESC',1)").run();
  db.query("INSERT INTO personas (id, name, description, created_at) VALUES ('p1','User','',1)").run();
  db.query("INSERT INTO chats (id, character_id, persona_id, title, created_at, updated_at) VALUES ('t1','c1','p1','A chat',1,1)").run();
  const rows: [string, string, string][] = [["assistant", "Arwyn", "GREET User g=1"], ["user", "User", "first user"], ["assistant", "Arwyn", "REPLY"]];
  rows.forEach(([role, name, content], i) =>
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 't1', ?, ?, ?, ?)").run(`m${i}`, role, name, content, 10 + i));
  setSettings({ mode: "story", story_world: "0", recall: "0", provider: "openrouter", key_openrouter: "sk-proxy", model: "test/model", stream: "0" });
});

/** One generation with the model stood in by the recorder's answer, "REPLY": the wire body and what came back. */
async function generate(mode: "continue" | "impersonate") {
  const real = globalThis.fetch;
  let body: any = null;
  globalThis.fetch = (async (_u: any, init: any) => {
    body ??= JSON.parse(init.body);
    return Response.json({ choices: [{ message: { content: "REPLY" } }] });
  }) as any;
  let text = "";
  try { text = await (await ask("/api/chats/t1/generate", json({ mode, content: "" }))).text(); } finally { globalThis.fetch = real; }
  return { body, text };
}
const shape = (ms: any[]) => ms.map((m) => ({ role: m.role, content: m.content }));
const chatNow = () => (db.query("SELECT content FROM messages WHERE chat_id = 't1' ORDER BY created_at").all() as any[]).map((r) => r.content);

describe("continue and impersonate, as the reference sent them", () => {
  for (const v of ["cont", "contdef", "contpre", "post1", "post2", "post3"] as V[]) {
    test(`continue (${v}): the request, and the message as the chat keeps it`, async () => {
      await usePreset(PRESET(v));
      const { body } = await generate("continue");
      expect(shape(body.messages)).toEqual(FIXTURES.variants[v].messages);
      expect(chatNow()).toEqual(FIXTURES.variants[v].chat);
    });
  }
  for (const v of ["imp", "impdef"] as V[]) {
    test(`impersonate (${v}): the request; the chat is unchanged and the text comes back for the box`, async () => {
      await usePreset(PRESET(v));
      const { body, text } = await generate("impersonate");
      expect(shape(body.messages)).toEqual(FIXTURES.variants[v].messages);
      expect(chatNow()).toEqual(FIXTURES.variants[v].chat);
      expect(text).toContain(`"impersonated":"${FIXTURES.variants[v].input}"`);
    });
  }
});

describe("Hearth's own presets keep Hearth's own continue and impersonation", () => {
  test("continue is a prefill joined with nothing; impersonate carries Hearth's instruction, no SillyTavern prompt", async () => {
    const c = await generate("continue");
    expect(c.body.messages.at(-1)).toEqual({ role: "assistant", content: "REPLY" });
    expect(JSON.stringify(c.body.messages)).not.toContain("Continue your last message");
    expect(chatNow().at(-1)).toBe("REPLYREPLY");
    const i = await generate("impersonate");
    const sent = JSON.stringify(i.body.messages);
    expect(sent).toContain("Write only User's next turn");
    expect(sent).not.toContain("internet RP style");
  });
});
