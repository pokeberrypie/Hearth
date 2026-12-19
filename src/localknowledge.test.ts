/**
 * Where people are, for what they come to know (I-W13), and who counts as an unnamed local.
 *
 *   bun test src/localknowledge.test.ts
 */
import { beforeEach, describe, expect, test } from "bun:test";
import { db, setSettings, wipe } from "./test-support";
import { isRole } from "./whispers";

const { placeFinder, forgetPresence } = await import("./index");

const INN = "the taproom of the inn at the Honeywine ford";
let n = 10;
const say = (name: string, content: string) =>
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', 'assistant', ?, ?, ?)").run(`m${n}`, name, content, n++);
const chat = () => db.query("SELECT * FROM chats WHERE id = 'ch'").get() as any;

beforeEach(() => {
  wipe();
  forgetPresence();
  setSettings({ mode: "story" });
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('j', 'Jaime Lannister', 1), ('a', 'Arys Oakheart', 1), ('m', 'Melda Florent', 1)").run();
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, persona_id, location, created_at, updated_at) VALUES ('ch', 'm', 'Roseroad', 'y', ?, 1, 1)").run(INN);
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('x1', 'ch', 'j', 0, 0), ('x2', 'ch', 'a', 1, 0), ('x3', 'ch', 'm', 2, 0)").run();
});

describe("where someone is", () => {
  test("a member is not where the scene is for being a member, for having no place, or for being asked after", () => {
    say("Melda Florent", "Melda sets the cups down.");
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('q', 'ch', 'user', 'Yvenna Hightower', 'Has anyone heard from Jaime? Or from Ser Arys?', 99)").run();
    const where = placeFinder(chat(), []);
    // Asked after is not here: where Jaime is stays unknown.
    expect(where("Jaime Lannister")).toBe("");
    expect(where("Arys Oakheart")).toBe("");
    // Speaking in the scene is being in it; the player always is.
    expect(where("Melda Florent")).toBe(INN);
    expect(where("Yvenna Hightower")).toBe(INN);
  });

  test("someone's own place on record wins over the scene's", () => {
    say("Melda Florent", "Jaime Lannister drinks alone.");
    const status = [{ id: "s", chat_id: "ch", kind: "status", subject: "Jaime Lannister", field: "location", title: "the road to Bitterbridge", created_at: 1 } as any];
    expect(placeFinder(chat(), status)("Jaime Lannister")).toBe("the road to Bitterbridge");
  });

  test("with no place for the scene, nobody is put anywhere by it", () => {
    db.query("UPDATE chats SET location = '' WHERE id = 'ch'").run();
    say("Melda Florent", "Melda wipes the bar.");
    expect(placeFinder(chat(), [])("Melda Florent")).toBe("");
  });
});

describe("an unnamed local", () => {
  test("a description the Offstage gives is a role; a name, an epithet or a title is a person", () => {
    for (const r of ["a maid", "the inn's stableboy", "a kitchen maid", "a Tyrell outrider", "one of the grooms", "some fishermen"]) expect(isRole(r)).toBe(true);
    for (const p of ["Jaime Lannister", "the Hound", "the Queen", "Pod", "the High Septon"]) expect(isRole(p)).toBe(false);
  });
});
