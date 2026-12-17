/**
 * A11: each background system on its own model if chosen, else inheriting; one read-only overview that resolves
 * them exactly as they are called.
 */
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { db, setSettings, wipe } from "./test-support";

const { app, modelsOverview, sceneTakes, takeNote, forgetPresence } = await import("./index");
const { getSettings } = await import("./db");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string) => app.fetch(new Request(`http://home.test${path}`), HOME);
const realFetch = globalThis.fetch;
let models: string[] = [];
beforeEach(() => {
  models = [];
  globalThis.fetch = (async (_u: any, init: any) => { models.push(JSON.parse(init.body).model); return Response.json({ choices: [{ message: { content: "" } }] }); }) as any;
});
afterEach(() => { globalThis.fetch = realFetch; });
afterAll(wipe);

const base = { provider: "openrouter", key_openrouter: "sk", model: "story/model", steward_provider: "", steward_model: "", offstage_provider: "", offstage_model: "",
  takes_provider: "", takes_model: "", notes_provider: "", notes_model: "" };
const view = () => Object.fromEntries(modelsOverview(getSettings()).map((m: any) => [m.id, [m.model, m.own ? "own" : m.inherits]]));

describe("the overview", () => {
  test("everything inherits down its chain when nothing is chosen", () => {
    wipe(); setSettings(base);
    expect(view()).toEqual({
      story: ["story/model", "own"], steward: ["story/model", "The storyteller"], offstage: ["story/model", "The Steward"],
      takes: ["story/model", "The Offstage"], notes: ["story/model", "The storyteller"], census: ["story/model", "The Steward"],
    });
  });
  test("a choice is its own, and those below inherit it", () => {
    wipe(); setSettings({ ...base, steward_model: "cheap/notes", takes_model: "voices/model", notes_model: "lore/model" });
    expect(view()).toMatchObject({ steward: ["cheap/notes", "own"], offstage: ["cheap/notes", "The Steward"], takes: ["voices/model", "own"], notes: ["lore/model", "own"] });
  });
  test("served to the host, beside (not over) the provider's model list", async () => {
    wipe(); setSettings(base);
    expect((await (await ask("/api/model-overview")).json()).models.length).toBe(6);
    // GET /api/models is the provider's own list for the Connection picker; the overview must not shadow it.
    globalThis.fetch = (async () => Response.json({ data: [{ id: "listed/one" }] })) as any;
    const listed = await (await ask("/api/models?provider=openrouter")).json();
    expect(JSON.stringify(listed)).toContain("listed/one");
  });
});

describe("the systems use what the overview says", () => {
  function seed(extra: Record<string, string>) {
    wipe(); forgetPresence();
    setSettings({ ...base, mode: "story", steward_on: "0", scene_takes: "1", auto_lore_every: "2", ...extra });
    db.query("INSERT INTO characters (id, name, created_at) VALUES ('a', 'Ser Arys Oakheart', 1)").run();
    db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES ('nb', 'notes', '[]', 1)").run();
    db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, auto_lore_book_id) VALUES ('ch', 'a', 'Roseroad', 1, 1, 'nb')").run();
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m1','ch','user','','We ride on.', 2), ('m2','ch','assistant','Ser Arys Oakheart','Arys mounts.', 3)").run();
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, source, visibility, created_at)
      VALUES ('e1', 'ch', 'm2', 'event', 'Arys mounts', 'With Ser Arys Oakheart.', 'steward', 'table', 5)`).run();
  }
  test("scene reactions on their own model, else the Offstage's", async () => {
    seed({ offstage_model: "deciding/model", takes_model: "voices/model" });
    await sceneTakes("ch");
    expect(models).toContain("voices/model");
    seed({ offstage_model: "deciding/model" });
    await sceneTakes("ch");
    expect(models.at(-1)).toBe("deciding/model");
  });
  test("auto-lore notes on their own model, else the storyteller's", async () => {
    seed({ notes_model: "lore/model" });
    await takeNote("ch");
    expect(models).toEqual(["lore/model"]);
    seed({});
    await takeNote("ch");
    expect(models.at(-1)).toBe("story/model");
  });
});
