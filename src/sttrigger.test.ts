/**
 * `injection_trigger` with a SillyTavern preset (D-0055), against the reference: a prompt limited to some generation
 * types is sent only for them, whether it sits in the list or in the chat. `sttrigger.fixtures.json` holds the four
 * requests the pinned SillyTavern 1.20.1 sent (scratchpad probe s_trigger, 21 Dec): normal, continue, swipe and
 * impersonate. Hearth's own presets have no triggers and are unaffected.
 */
import { beforeEach, describe, expect, test } from "bun:test";

import { db, setSettings, wipe } from "./test-support";
import FIXTURES from "./sttrigger.fixtures.json";

const { app } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => Promise.resolve(app.fetch(new Request(`http://hearth.test${path}`, init), HOME));
const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const custom = (identifier: string, content: string, extra: Record<string, unknown>) =>
  ({ identifier, name: identifier, system_prompt: false, role: "system", content, injection_position: 0, ...extra });
const PRESET = {
  temperature: 1,
  prompts: [
    { identifier: "main", name: "Main Prompt", system_prompt: true, role: "system", content: "MAIN" },
    { identifier: "jailbreak", name: "Post-History Instructions", system_prompt: true, role: "system", content: "JB" },
    { identifier: "charDescription", name: "charDescription", system_prompt: true, marker: true },
    { identifier: "chatHistory", name: "chatHistory", system_prompt: true, marker: true },
    custom("tc", "TRIG-CONTINUE", { injection_trigger: ["continue"] }),
    custom("tcd", "TRIG-CONTINUE-DEPTH", { injection_position: 1, injection_depth: 0, injection_order: 100, injection_trigger: ["continue"] }),
    custom("ts", "TRIG-SWIPE", { injection_trigger: ["swipe"] }),
    custom("tn", "TRIG-NORMAL", { injection_trigger: ["normal"] }),
    custom("ti", "TRIG-IMP", { injection_trigger: ["impersonate"] }),
  ],
  prompt_order: [{ character_id: 100001, order: ["main", "tc", "ts", "tn", "ti", "charDescription", "chatHistory", "jailbreak", "tcd"].map((identifier) => ({ identifier, enabled: true })) }],
  new_chat_prompt: "[Start a new Chat]", names_behavior: 0, squash_system_messages: false,
  continue_nudge_prompt: "[NUDGE]", impersonation_prompt: "[IMP]", continue_prefill: false,
};

beforeEach(async () => {
  wipe();
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('c1','Arwyn','DESC',1)").run();
  db.query("INSERT INTO personas (id, name, description, created_at) VALUES ('p1','User','',1)").run();
  db.query("INSERT INTO chats (id, character_id, persona_id, title, created_at, updated_at) VALUES ('t1','c1','p1','A chat',1,1)").run();
  setSettings({ mode: "story", story_world: "0", recall: "0", provider: "openrouter", key_openrouter: "sk-proxy", model: "test/model" });
  const fd = new FormData();
  fd.append("files", new File([JSON.stringify(PRESET)], "trig.json"));
  await ask("/api/import/presets", { method: "POST", body: fd });
  const id = (db.query("SELECT id FROM presets ORDER BY created_at DESC LIMIT 1").get() as any).id;
  await ask(`/api/presets/${id}/activate`, { method: "POST" });
});

/** The chat as the reference had it for each request: the reply is there except for the first. */
function seed(withReply: boolean) {
  const rows: [string, string][] = [["assistant", "GREET User g=1"], ["user", "first user"], ...(withReply ? [["assistant", "REPLY"]] as [string, string][] : [])];
  rows.forEach(([role, content], i) =>
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 't1', ?, ?, ?, ?)").run(`m${i}`, role, role === "user" ? "User" : "Arwyn", content, 10 + i));
}
const sent = async (mode: string) => ((await (await ask("/api/chats/t1/inspect", json({ mode, content: "" }))).json()) as any).messages
  .map((m: any) => ({ role: m.role, content: m.content }));

describe("prompts limited to generation types, as the reference sent them", () => {
  test("normal", async () => { seed(false); expect(await sent("reply")).toEqual(FIXTURES.requests.normal); });
  test("continue: the listed and the in-chat prompt both", async () => { seed(true); expect(await sent("continue")).toEqual(FIXTURES.requests.continue); });
  test("swipe", async () => { seed(true); expect(await sent("swipe")).toEqual(FIXTURES.requests.swipe); });
  test("impersonate", async () => { seed(true); expect(await sent("impersonate")).toEqual(FIXTURES.requests.impersonate); });
});
