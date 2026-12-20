/**
 * Where the scene is goes with the words that put it there (I-D6). The Steward's PLACE and the table's [[scene:]]
 * set the chat's location; a swipe, an edit or a delete of those words takes it back, choosing the take again brings
 * it back, and a place set by hand since is never undone by them. The next reply, and presence (D-0037), read it.
 *
 *   bun test src/place.test.ts
 */
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { db, setSettings, wipe } from "./test-support";

const { app, stewardTurn, forgetPresence } = await import("./index");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const send = (path: string, method: string, body?: unknown) =>
  app.fetch(new Request(`http://home.test${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), HOME);

const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });
let stewardAnswer = "";
let streamed = "";
beforeEach(() => {
  stewardAnswer = ""; streamed = "";
  globalThis.fetch = (async (_u: any, init: any) => {
    const body = JSON.parse(init.body);
    if (body.stream) {
      const enc = new TextEncoder();
      return new Response(new ReadableStream({ start(c) {
        c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: streamed } }] })}\n\ndata: [DONE]\n\n`)); c.close();
      } }), { headers: { "content-type": "text/event-stream" } });
    }
    const all = JSON.stringify(body.messages);
    return Response.json({ choices: [{ message: { content: all.includes("You keep the records") ? stewardAnswer || "NONE" : "NONE" } }] });
  }) as any;
});

const CH = "ch", INN = "the taproom of the inn at the Honeywine ford", YARD = "the stable yard behind the inn";
const A = "Ser Arys Oakheart";
let t = 100;
function seed(mode: "story" | "tabletop") {
  wipe(); forgetPresence(); t = 100;
  setSettings({ mode, story_world: "1", steward_on: "1", steward_every: "1", offstage_level: "off", scene_takes: "0", gossip_level: "off", tabletop_edits: "1",
    provider: "openrouter", key_openrouter: "sk-proxy", model: "story/model" });
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('a', ?, 1), ('g', 'The Gamekeeper', 1)").run(A);
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, is_group, turn_order, persona_id, location) VALUES (?, 'g', 'The Roseroad', 1, 1, 1, '', 'y', ?)").run(CH, INN);
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('x0', ?, 'g', 0, 0), ('x1', ?, 'a', 1, 0)").run(CH, CH);
  msg("user", "", "*Yvenna sits by the fire.*", "u1");
  msg("assistant", A, "*Arys sits beside her, watching the door.*", "r1", "a");
}
function msg(role: string, name: string, content: string, id: string, characterId: string | null = null) {
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at, character_id, swipes, swipe_index) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)")
    .run(id, CH, role, name, content, ++t, characterId, JSON.stringify([content]));
}
const where = () => String((db.query("SELECT location FROM chats WHERE id = ?").get(CH) as any).location);
const YARD_WORDS = "*Arys leads her out to the stable yard behind the inn, where the horses stamp.*";

/** A Steward reading of r2 that moves the scene to the yard. */
async function movedByTheSteward() {
  msg("assistant", A, YARD_WORDS, "r2", "a");
  db.query("UPDATE messages SET swipes = ? WHERE id = 'r2'").run(JSON.stringify([YARD_WORDS, "*Arys stays by the fire.*"]));
  stewardAnswer = `PLACE | ${YARD} | "Arys leads her out to the stable yard behind the inn"`;
  await stewardTurn(CH);
  expect(where()).toBe(YARD);
}

describe("story mode: the Steward's PLACE", () => {
  test("a swipe takes the place back; choosing the take again brings it back", async () => {
    seed("story");
    await movedByTheSteward();
    await send("/api/messages/r2/swipe", "POST", { index: 1 });
    expect(where()).toBe(INN);
    await send("/api/messages/r2/swipe", "POST", { index: 0 });
    expect(where()).toBe(YARD);
  });

  test("an edit or a delete of the words takes it back", async () => {
    for (const change of ["edit", "delete"] as const) {
      seed("story");
      await movedByTheSteward();
      if (change === "edit") await send("/api/messages/r2", "PUT", { content: "*Arys stays by the fire.*" });
      else await send("/api/messages/r2", "DELETE");
      expect(where()).toBe(INN);
    }
  });

  test("a place set by hand since is not undone by taking back older words", async () => {
    seed("story");
    await movedByTheSteward();
    await send(`/api/chats/${CH}/location`, "PUT", { location: "the hayloft" });
    await send("/api/messages/r2/swipe", "POST", { index: 1 });
    expect(where()).toBe("the hayloft");
  });

  test("the Steward reading the same words again keeps the place, once", async () => {
    seed("story");
    await movedByTheSteward();
    db.query("UPDATE chats SET steward_at = 0 WHERE id = ?").run(CH);
    await stewardTurn(CH);
    expect(where()).toBe(YARD);
    expect((db.query("SELECT COUNT(*) AS n FROM chronicle WHERE chat_id = ? AND kind = 'place' AND undone_at IS NULL").get(CH) as any).n).toBe(1);
  });

  test("the next reply is told the place that stands, not the one swiped away", async () => {
    seed("story");
    await movedByTheSteward();
    await send("/api/messages/r2/swipe", "POST", { index: 1 });
    const told = JSON.stringify(await (await send(`/api/chats/${CH}/inspect`, "POST", { mode: "reply", guide: "", content: "", speaker: "" })).json());
    expect(told).toContain(`Where the scene is: ${INN}`);
    expect(told).not.toContain(YARD);
  });
});

describe("tabletop: the narrator's [[scene:]]", () => {
  test("a reply's mark sets the place; swiped, the place goes back", async () => {
    seed("tabletop");
    setSettings({ steward_on: "0" });
    streamed = `[[scene: ${YARD}]] The horses stamp in the cold.`;
    await (await send(`/api/chats/${CH}/generate`, "POST", { mode: "reply", content: "We go out to the horses." })).text();
    expect(where()).toBe(YARD);
    const id = (db.query("SELECT id FROM messages WHERE chat_id = ? AND role = 'assistant' ORDER BY created_at DESC LIMIT 1").get(CH) as any).id;
    expect((db.query("SELECT message_id FROM chronicle WHERE kind = 'place'").get() as any).message_id).toBe(id);
    streamed = "The fire crackles; nobody moves.";
    await (await send(`/api/chats/${CH}/generate`, "POST", { mode: "swipe" })).text();
    expect(where()).toBe(INN);
    await send(`/api/messages/${id}/swipe`, "POST", { index: 0 });
    expect(where()).toBe(YARD);
  });
});
