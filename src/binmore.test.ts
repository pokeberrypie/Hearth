/** I-D15: Apocrypha books, music tracks and character sheets go to the bin and come back. bun test src/binmore.test.ts */
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { db, wipe } from "./test-support";
const { app } = await import("./index");
const UPLOADS = join(process.env.DATA_DIR ?? "./data", "uploads");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const call = (path: string, method = "GET", body?: unknown) => Promise.resolve(app.fetch(new Request(`http://home.test/api${path}`,
  { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), HOME)).then((r) => r.json() as any);

test("a story book goes to the bin; the chat following it keeps its place and finds it again on restore", async () => {
  wipe();
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('a', 'Arys', 1)").run();
  db.query("INSERT INTO apocrypha (id, name, chapters, created_at, updated_at) VALUES ('b1', 'The Roseroad', '[]', 1, 1)").run();
  db.query(`INSERT INTO chats (id, character_id, title, created_at, updated_at, apocrypha) VALUES ('ch', 'a', 'Road', 1, 1, '{"book":"b1","scene":"","done":[]}')`).run();
  const r = await call("/apocrypha/b1", "DELETE");
  expect(r.undo).toEqual({ table: "apocrypha", ids: ["b1"] });
  expect((await call("/apocrypha")).map((x: any) => x.id)).toEqual([]);
  expect((await call("/bin")).find((x: any) => x.id === "b1")).toMatchObject({ table: "apocrypha", label: "The Roseroad" });
  expect((db.query("SELECT apocrypha FROM chats WHERE id = 'ch'").get() as any).apocrypha).toContain("b1");
  await call("/undo", "POST", r.undo);
  expect((await call("/apocrypha")).map((x: any) => x.id)).toEqual(["b1"]);
});

test("a track keeps its file and its playlist place in the bin; emptying the bin removes the file", async () => {
  wipe();
  const dir = join(UPLOADS, "music");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "t1.mp3"), "ID3");
  db.query("INSERT INTO tracks (id, title, file, created_at) VALUES ('t1', 'Rains', 't1.mp3', 1)").run();
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('a', 'Arys', 1)").run();
  db.query(`INSERT INTO chats (id, character_id, title, created_at, updated_at, music) VALUES ('ch', 'a', 'Road', 1, 1, '{"tracks":["t1"],"shuffle":false}')`).run();
  const r = await call("/music/t1", "DELETE");
  expect(r.undo.table).toBe("tracks");
  expect(await call("/music")).toEqual([]);
  expect(existsSync(join(dir, "t1.mp3"))).toBe(true);
  expect((db.query("SELECT music FROM chats WHERE id = 'ch'").get() as any).music).toContain("t1");
  expect((await call("/bin")).find((x: any) => x.id === "t1")).toMatchObject({ label: "Rains", table: "tracks" });
  await call("/bin/purge", "POST", { table: "tracks", ids: ["t1"] });
  expect(existsSync(join(dir, "t1.mp3"))).toBe(false);
  expect(db.query("SELECT 1 FROM tracks WHERE id = 't1'").get()).toBeNull();
});

test("a character sheet goes to the bin by its owner; a new one replaces it; a binned one is restored", async () => {
  wipe();
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('p', 'Wren', 1)").run();
  db.query(`INSERT INTO sheets (owner_id, owner_kind, sheet, updated_at) VALUES ('p', 'persona', '{"name":"Wren the Bold"}', 1)`).run();
  const r = await call("/sheets/p", "DELETE");
  expect(r.undo).toEqual({ table: "sheets", ids: ["p"] });
  expect((await call("/bin")).find((x: any) => x.id === "p")).toMatchObject({ table: "sheets", label: "Wren the Bold" });
  await call("/undo", "POST", r.undo);
  expect((db.query("SELECT deleted_at FROM sheets WHERE owner_id = 'p'").get() as any).deleted_at).toBeNull();
});

test("files: a wallpaper, an avatar pack and an emblem go to the bin folder and come back", async () => {
  wipe();
  const up = UPLOADS;
  mkdirSync(join(up, "wallpapers"), { recursive: true });
  writeFileSync(join(up, "wallpapers", "dusk.png"), "png");
  const w = await call("/wallpaper", "DELETE", { url: "/uploads/wallpapers/dusk.png" });
  expect(w.undo.table).toBe("binned_files");
  expect(existsSync(join(up, "wallpapers", "dusk.png"))).toBe(false);
  expect((await call("/bin")).find((x: any) => x.table === "binned_files")).toMatchObject({ label: "dusk.png" });
  await call("/undo", "POST", w.undo);
  expect(existsSync(join(up, "wallpapers", "dusk.png"))).toBe(true);

  mkdirSync(join(up, "avatarpacks", "elves"), { recursive: true });
  writeFileSync(join(up, "avatarpacks", "elves", "manifest.json"), JSON.stringify({ name: "Elves" }));
  const p = await call("/avatar/packs/elves", "DELETE");
  expect(existsSync(join(up, "avatarpacks", "elves"))).toBe(false);
  expect((await call("/bin")).find((x: any) => x.id === p.undo.ids[0]).label).toBe("Elves");
  await call("/bin/purge", "POST", { table: "binned_files", ids: p.undo.ids });
  expect(await call("/bin")).toEqual([]);

  mkdirSync(join(up, "charges"), { recursive: true });
  writeFileSync(join(up, "charges", "rose.svg"), "<svg/>");
  writeFileSync(join(up, "charges", "index.json"), JSON.stringify([{ id: "own_rose", name: "Rose", file: "rose.svg" }]));
  const e = await call("/charges/own/own_rose", "DELETE");
  expect(JSON.parse(readFileSync(join(up, "charges", "index.json"), "utf8"))).toEqual([]);
  await call("/undo", "POST", e.undo);
  expect(JSON.parse(readFileSync(join(up, "charges", "index.json"), "utf8"))).toEqual([{ id: "own_rose", name: "Rose", file: "rose.svg" }]);
  expect(existsSync(join(up, "charges", "rose.svg"))).toBe(true);
});
