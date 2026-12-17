/**
 * The bin covers lorebooks, regex scripts, classes and races, and extensions (I-D5, R9).
 *
 * They were always only hidden, but outside the bin: nothing listed them and nothing put them back. And a built-in
 * class or race emptied out of the bin would have come back at the next start, because seeding restores any built-in
 * the database has no row for.
 */

import { describe, expect, test } from "bun:test";

import { db, wipe } from "./test-support";

const { app } = await import("./index");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) =>
  Promise.resolve(app.fetch(new Request(`http://hearth.test${path}`, init), HOME));
const post = (path: string, body: unknown) =>
  ask(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const bin = async () => (await (await ask("/api/bin")).json()) as any[];
const kits = async (kind: string) => (await (await ask(`/api/kits?kind=${kind}`)).json()) as any[];

describe("lorebooks, regex scripts and extensions", () => {
  test("go to the bin, come back with their links, and can be deleted for good", async () => {
    wipe();
    db.query("INSERT INTO characters (id, name, created_at) VALUES ('c1','Arwyn',1)").run();
    db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES ('b1','Old Oak','[]',1)").run();
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES ('l1','b1','character','c1')").run();
    db.query("INSERT INTO presets (id, name, data, created_at) VALUES ('p1','Mine','{}',1)").run();
    db.query("INSERT INTO regex_scripts (id, name, created_at, preset_id) VALUES ('r1','Trim',1,'p1')").run();
    db.query("INSERT INTO extensions (id, name, created_at) VALUES ('e1','Dice tray',1)").run();

    const undo = (await (await ask("/api/lorebooks/b1", { method: "DELETE" })).json()) as any;
    expect(undo.undo).toEqual({ table: "lorebooks", ids: ["b1"] });
    await ask("/api/regex/r1", { method: "DELETE" });
    await ask("/api/extensions/e1", { method: "DELETE" });
    expect((await bin()).map((r) => [r.table, r.label]).sort())
      .toEqual([["extensions", "Dice tray"], ["lorebooks", "Old Oak"], ["regex_scripts", "Trim"]]);

    for (const [table, id] of [["lorebooks", "b1"], ["regex_scripts", "r1"], ["extensions", "e1"]]) {
      expect((await post("/api/undo", { table, ids: [id] })).status).toBe(200);
    }
    expect(await bin()).toEqual([]);
    // References come back with them: the book's binding, the script's preset.
    expect(db.query("SELECT target_id FROM lorebook_links WHERE book_id = 'b1'").get()).toEqual({ target_id: "c1" });
    expect(db.query("SELECT preset_id FROM regex_scripts WHERE id = 'r1'").get()).toEqual({ preset_id: "p1" });

    // Bulk deletes offer the same undo.
    expect(((await (await post("/api/regex/delete", { ids: ["r1"] })).json()) as any).undo.table).toBe("regex_scripts");
    await post("/api/lorebooks/delete", { ids: ["b1"] });
    await post("/api/bin/purge", { table: "lorebooks", ids: ["b1"] });
    expect(db.query("SELECT COUNT(*) AS n FROM lorebooks").get()).toEqual({ n: 0 });
    expect(db.query("SELECT COUNT(*) AS n FROM lorebook_links").get()).toEqual({ n: 0 });
    expect((await bin()).map((r) => r.table)).toEqual(["regex_scripts"]);
  });
});

describe("classes and races", () => {
  test("a built-in one: bin, restore as edited, or put back as it came", async () => {
    wipe();
    const human = (await kits("race")).find((k) => k.id === "human");
    await ask("/api/kits/human", { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ blurb: "Edited by me." }) });
    await ask("/api/kits/human", { method: "DELETE" });
    expect((await bin()).find((r) => r.id === "human")).toMatchObject({ table: "kits", kind: "race", resettable: true });
    expect((await kits("race")).some((k) => k.id === "human")).toBe(false);

    await post("/api/undo", { table: "kits", ids: ["human"] });
    expect((await kits("race")).find((k) => k.id === "human").blurb).toBe("Edited by me.");

    await ask("/api/kits/human", { method: "DELETE" });
    expect((await ask("/api/kits/human/reset", { method: "POST" })).status).toBe(200);
    const back = (await kits("race")).find((k) => k.id === "human");
    expect(back).toMatchObject({ blurb: human.blurb, builtin: true });
  });

  test("a built-in deleted for good stays gone across re-seeding, until reset", async () => {
    wipe();
    await kits("race");
    await ask("/api/kits/human", { method: "DELETE" });
    await post("/api/bin/purge", { all: true });
    expect(await bin()).toEqual([]);
    expect((await kits("race")).some((k) => k.id === "human")).toBe(false);   // kitsOf re-seeds; still gone
    expect((await post("/api/undo", { table: "kits", ids: ["human"] })).status).toBe(200);
    expect((await kits("race")).some((k) => k.id === "human")).toBe(false);   // undo cannot reach a marker
    await ask("/api/kits/human/reset", { method: "POST" });
    expect((await kits("race")).some((k) => k.id === "human")).toBe(true);
  });

  test("one of your own has no reset, and deleted for good is gone", async () => {
    wipe();
    const mine = (await (await post("/api/kits", { kind: "class", name: "Hedge Knight", blurb: "Sworn to nobody.",
      traits: ["Sleeps under hedges."] })).json()) as any;
    await ask(`/api/kits/${mine.id}`, { method: "DELETE" });
    const row = (await bin()).find((r) => r.id === mine.id);
    expect(row.resettable).toBeUndefined();
    expect((await ask(`/api/kits/${mine.id}/reset`, { method: "POST" })).status).toBe(404);
    await post("/api/bin/purge", { table: "kits", ids: [mine.id] });
    expect(db.query("SELECT COUNT(*) AS n FROM kits WHERE id = ?").get(mine.id)).toEqual({ n: 0 });
  });
});
