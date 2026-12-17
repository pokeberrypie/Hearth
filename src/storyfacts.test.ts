/**
 * R1: mode-neutral world facts from one state. In Story mode the Steward keeps where the scene is and the player's
 * standing with known factions, the same records the table's [[scene:]] and [[standing:]] marks keep there, and the
 * story's prompt carries both. At the table the narrator keeps them, and the Steward is not asked.
 */
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { checkAnswer, stewardSystem } from "./steward";
import { db, setSettings, wipe } from "./test-support";

const { app, stewardTurn, forgetPresence } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const send = (path: string, method: string, body?: unknown) =>
  app.fetch(new Request(`http://home.test${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), HOME);

const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; wipe(); });
afterEach(() => { globalThis.fetch = realFetch; });
let sent: any[] = [];
let answers: string[] = [];
beforeEach(() => {
  answers = []; sent = [];
  globalThis.fetch = (async (_u: any, init: any) => {
    sent.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ choices: [{ message: { content: answers.shift() ?? "NONE" } }] }), { headers: { "content-type": "application/json" } });
  }) as any;
});

const LINES = [
  "They ride out of the Roseroad and through the gate of Bitterbridge, where the river runs brown with rain.",
  "Yvenna pays the toll for the Tyrell riders behind her and waves them through first.",
  "The Tyrell captain bows low to her. \"House Tyrell will remember this kindness, my lady.\"",
];
async function seed(mode: "story" | "tabletop") {
  wipe(); forgetPresence();
  const t = Date.now() - 60_000;
  setSettings({ mode, provider: "openrouter", key_openrouter: "sk-test", model: "story/model", steward_every: "3", scene_takes: "0", gossip_level: "off", story_world: "1" });
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('arys', 'Ser Arys Oakheart', ?)").run(t);
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES ('ch', 'arys', 'The Roseroad', ?, ?)").run(t, t);
  for (let i = 0; i < 3; i++) db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', ?, ?, ?, ?)")
    .run(`m${i + 1}`, i === 1 ? "user" : "assistant", i === 1 ? "" : "Ser Arys Oakheart", LINES[i], t + i * 1000);
  const r = await send("/api/chats/ch/chronicle", "POST", { kind: "faction", name: "House Tyrell", description: "the Reach's great house" });
  expect(r.status).toBeLessThan(300);
}
const ANSWER = [
  'PLACE | the gate of Bitterbridge | "through the gate of Bitterbridge, where the river runs brown"',
  'STANDING | House Tyrell | + | "House Tyrell will remember this kindness, my lady"',
].join("\n");
const standing = () => (db.query("SELECT amount, source, message_id FROM chronicle WHERE chat_id = 'ch' AND kind = 'standing' AND undone_at IS NULL").all() as any[]);

describe("the Steward's PLACE and STANDING lines", () => {
  test("asked for only in Story, standing only once a faction is known", () => {
    expect(stewardSystem({ tracking: true })).not.toContain("PLACE |");
    expect(stewardSystem({ tracking: true, world: true })).toContain("PLACE |");
    expect(stewardSystem({ tracking: true, world: true })).not.toContain("STANDING |");
    expect(stewardSystem({ tracking: true, world: true, factions: ["House Tyrell"] })).toContain("STANDING | a faction already known");
  });
  test("checked: a known faction, a direction, a real quote; one place, the latest", () => {
    const passages = LINES.map((text, i) => ({ id: `m${i + 1}`, who: "", text }));
    const cal = { kind: "undated" } as any;
    const raw = [ANSWER, 'STANDING | House Lannister | - | "Yvenna pays the toll for the Tyrell riders"', 'STANDING | House Tyrell | maybe | "Yvenna pays the toll for the Tyrell riders"',
      'PLACE | the river | "where the river runs brown with rain"'].join("\n");
    const out = checkAnswer(raw, passages, [], cal, { day: 0, minute: 0 } as any, undefined, { tracking: false, factions: ["House Tyrell"], world: true });
    expect(out.claims.filter((c) => c.kind === "standing")).toEqual([{ kind: "standing", faction: "House Tyrell", step: 1, evidence: "House Tyrell will remember this kindness, my lady", message_id: "m3" }]);
    expect(out.claims.filter((c) => c.kind === "place").map((c: any) => c.where)).toEqual(["the river"]);
    expect(out.dropped.map((d) => d.why)).toEqual(expect.arrayContaining(["not a faction already known", "neither + nor -", "a later place was given"]));
    const table = checkAnswer(ANSWER, passages, [], cal, { day: 0, minute: 0 } as any, undefined, { tracking: false, factions: ["House Tyrell"] });
    expect(table.claims).toEqual([]);
  });
});

describe("in a Story chat", () => {
  test("the place and the standing are kept, tied to their message, and reach the next prompt", async () => {
    await seed("story");
    answers = [ANSWER];
    await stewardTurn("ch");
    expect((db.query("SELECT location FROM chats WHERE id = 'ch'").get() as any).location).toBe("the gate of Bitterbridge");
    expect(standing()).toEqual([{ amount: 10, source: "steward", message_id: "m3" }]);
    const res = await send("/api/chats/ch/inspect", "POST", {});
    const p = JSON.stringify(await res.json());
    expect(p).toContain("Where the scene is: the gate of Bitterbridge");
    expect(p).toContain("House Tyrell: +10");
  });
  test("a swipe of the message takes the standing back", async () => {
    await seed("story");
    answers = [ANSWER];
    await stewardTurn("ch");
    await send("/api/messages/m3", "DELETE");
    expect(standing()).toEqual([]);
  });
  test("at the table the Steward is not asked for them, and keeps neither", async () => {
    await seed("tabletop");
    answers = [ANSWER];
    await stewardTurn("ch");
    expect(JSON.stringify(sent)).not.toContain("PLACE |");
    expect(standing()).toEqual([]);
    expect((db.query("SELECT location FROM chats WHERE id = 'ch'").get() as any).location ?? "").toBe("");
  });
});
