/** Phase 3 repairs: I-R2 (put back), I-R1 (group chats counted), I-D10 (scene reactions switch), I-D8 (tables follow only within a story). bun test src/repairs3.test.ts */
import { expect, test } from "bun:test";
import { db, wipe } from "./test-support";
const { app } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const call = (path: string, method = "GET") => Promise.resolve(app.fetch(new Request(`http://home.test/api${path}`, { method }), HOME)).then((r) => r.json() as any);

test("taken back by hand is listed and put back; a replaced reading and a swiped-away take are not listed", async () => {
  wipe();
  const t = Date.now();
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('a', 'Arys', ?)").run(t);
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES ('ch', 'a', 'Road', ?, ?)").run(t, t);
  const add = db.query("INSERT INTO chronicle (id, chat_id, kind, title, source, created_at, undone_at, parked) VALUES (?, 'ch', 'event', ?, 'steward', ?, ?, ?)");
  add.run("e1", "The letter is sealed", t, null, 0);
  add.run("e2", "An old reading", t, t, 0);        // replaced by the Steward itself
  add.run("e3", "A swiped-away take", t, t, 1);    // parked with its take
  const after = await call("/chronicle/e1/undo", "POST");
  expect(after.takenBack.map((e: any) => e.id)).toEqual(["e1"]);
  expect(after.entries.some((e: any) => e.id === "e1")).toBe(false);
  const back = await call("/chronicle/e1/restore", "POST");
  expect(back.takenBack).toEqual([]);
  expect(back.entries.some((e: any) => e.id === "e1")).toBe(true);
});

test("I-R1: a group chat counts for its members, marked as a group, and only once for its own character", async () => {
  wipe();
  const t = Date.now();
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('a', 'Arys', ?), ('b', 'Brienne', ?)").run(t, t);
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES ('g', 'a', 'Group', ?, ?)").run(t, t);
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('m1','g','a',0), ('m2','g','b',1)").run();
  const cast = await call("/cast");
  const of = (n: string) => cast.find((c: any) => c.name === n).chats;
  expect(of("Arys")).toHaveLength(1);
  expect(of("Arys")[0].member).toBeUndefined();
  expect(of("Brienne")).toMatchObject([{ id: "g", member: true }]);
});

test("I-D10: scene reactions have their own switch, on by default", async () => {
  wipe();
  const get = await call("/settings");
  expect(get.scene_takes).toBe("1");
  await Promise.resolve(app.fetch(new Request("http://home.test/api/settings", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ scene_takes: "0" }) }), HOME));
  expect((await call("/settings")).scene_takes).toBe("0");
  const { sceneTakes } = await import("./index");
  expect(await sceneTakes("nothing")).toEqual({ takes: 0 });
});

test("I-D8: /shares?chat= says which tables can follow the host there", async () => {
  wipe();
  const t = Date.now();
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('a', 'Arys', ?)").run(t);
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES ('s1', 'a', 'One', ?, ?), ('s2', 'a', 'Two', ?, ?)").run(t, t, t, t);
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, parent_chat_id) VALUES ('s1b', 'a', 'One — branch', ?, ?, 's1')").run(t, t);
  db.query("INSERT INTO shares (id, chat_id, token, created_at) VALUES ('sh', 's1', 'tok', ?)").run(t);
  expect((await call("/shares?chat=s1b"))[0].follows).toBe(true);
  expect((await call("/shares?chat=s2"))[0].follows).toBe(false);
  expect("follows" in (await call("/shares"))[0]).toBe(false);
});

import { alike } from "./chronicle";
test("I-W9/I-W10: alike catches a repeat in other words, not a different thought", () => {
  expect(alike("Watch the column for Bolton riders", "watch the column for any Bolton riders")).toBe(true);
  expect(alike("to win Yvenna's trust", "Win Yvenna's trust.")).toBe(true);
  expect(alike("He suspects the queen sent the letter.", "He suspects the queen sent that letter himself.")).toBe(true);
  expect(alike("Watch the column", "Find a ship at Oldtown")).toBe(false);
  expect(alike("He suspects the queen.", "She trusts the queen.")).toBe(false);
});
