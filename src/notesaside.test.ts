/**
 * R7 (D-0009, I-AL1): auto-lore notes carry the takes they were written from. A take swiped away or deleted sets its
 * notes aside (off, with the reason), never destroys them; chosen again, they come back without duplicates. An edit
 * changes nothing, and a note the user switched off stays theirs.
 */
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { db, setSettings, wipe } from "./test-support";

const { app, takeNote } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const send = (path: string, method: string, body?: unknown) =>
  app.fetch(new Request(`http://home.test${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), HOME);
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
afterAll(wipe);

function seed(notes: any[] = []) {
  wipe();
  setSettings({ mode: "story", provider: "openrouter", key_openrouter: "sk", model: "story/model", steward_on: "0", auto_lore_every: "2", auto_lore_scope: "since" });
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('a', 'Ser Arys Oakheart', 1)").run();
  db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES ('nb', 'Roseroad notes', ?, 1)").run(JSON.stringify(notes));
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, auto_lore_book_id) VALUES ('ch', 'a', 'The Roseroad', 1, 1, 'nb')").run();
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m1', 'ch', 'user', '', 'We ride for Bitterbridge.', 2)").run();
  db.query("INSERT INTO messages (id, chat_id, role, name, content, swipes, swipe_index, created_at) VALUES ('m2', 'ch', 'assistant', 'Ser Arys Oakheart', 'Arys swears to guard the letter with his life.', ?, 0, 3)")
    .run(JSON.stringify(["Arys swears to guard the letter with his life.", "Arys burns the letter in the hearth."]));
}
const note = (id: string, from: string[], enabled = true) => ({ id, keys: ["letter"], content: `note ${id}`, comment: id, enabled, from });
const book = () => (JSON.parse((db.query("SELECT entries FROM lorebooks WHERE id = 'nb'").get() as any).entries) as any[])
  .map((e) => ({ id: e.id, enabled: e.enabled, superseded: e.superseded ?? "" }));

describe("notes go with their takes", () => {
  test("a new note records the takes it was written from", async () => {
    seed();
    globalThis.fetch = (async () => Response.json({ choices: [{ message: { content: '{"keys":["letter"],"comment":"The oath","content":"Arys swore to guard the letter."}' } }] })) as any;
    await takeNote("ch");
    const e = JSON.parse((db.query("SELECT entries FROM lorebooks WHERE id = 'nb'").get() as any).entries);
    expect(e.length).toBe(1);
    expect(e[0].from).toEqual(["m1@0", "m2@0"]);
  });

  test("swiped away: its notes are set aside, others untouched; swiped back: they return, once", async () => {
    seed([note("oath", ["m1@0", "m2@0"]), note("ride", ["m1@0"]), note("mine", ["m2@0"], false)]);
    await send("/api/messages/m2/swipe", "POST", { index: 1 });
    expect(book()).toEqual([
      { id: "oath", enabled: false, superseded: "its take was swiped away" },
      { id: "ride", enabled: true, superseded: "" },
      { id: "mine", enabled: false, superseded: "" },
    ]);
    await send("/api/messages/m2/swipe", "POST", { index: 0 });
    expect(book()).toEqual([
      { id: "oath", enabled: true, superseded: "" },
      { id: "ride", enabled: true, superseded: "" },
      { id: "mine", enabled: false, superseded: "" },
    ]);
  });

  test("a note from the other take is not brought back with this one", async () => {
    seed([note("burn", ["m2@1"])]);
    await send("/api/messages/m2/swipe", "POST", { index: 1 });
    await send("/api/messages/m2/swipe", "POST", { index: 0 });
    expect(book()).toEqual([{ id: "burn", enabled: false, superseded: "its take was swiped away" }]);
    await send("/api/messages/m2/swipe", "POST", { index: 1 });
    expect(book()).toEqual([{ id: "burn", enabled: true, superseded: "" }]);
  });

  test("deleted: every take's notes are set aside, not removed", async () => {
    seed([note("oath", ["m2@0"]), note("burn", ["m2@1"])]);
    await send("/api/messages/m2", "DELETE");
    expect(book()).toEqual([
      { id: "oath", enabled: false, superseded: "its message was deleted" },
      { id: "burn", enabled: false, superseded: "its message was deleted" },
    ]);
  });

  test("an edit sets nothing aside", async () => {
    seed([note("oath", ["m2@0"])]);
    await send("/api/messages/m2", "PUT", { content: "Arys swears to guard the letter with his very life." });
    expect(book()).toEqual([{ id: "oath", enabled: true, superseded: "" }]);
  });
});
