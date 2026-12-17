/**
 * The census (D-0006, A4): people the story's sources name join the cast as known of, read once per change.
 *   bun test src/census.test.ts
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { changed, fingerprint, readCensus, type Source } from "./census";
import { db, setSettings, wipe } from "./test-support";

const { app, censusTurn, forgetPresence } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const realFetch = globalThis.fetch;
let asked: string[] = [];
let answers: string[] = [];
beforeEach(() => {
  asked = []; answers = [];
  globalThis.fetch = (async (_u: any, init: any) => {
    const body = JSON.parse(init.body);
    asked.push(JSON.stringify(body.messages));
    return Response.json({ choices: [{ message: { content: answers.shift() ?? "NONE" } }] });
  }) as any;
});
afterEach(() => { globalThis.fetch = realFetch; });

const CARD: Source = { key: "card:a", kind: "card", label: "who Arys is", text: "Ser Arys Oakheart of the Kingsguard. His sister Arwyn holds Old Oak; his father Lord Oakheart died at the Blackwater." };

describe("reading an answer", () => {
  test("keeps a person whose quoted words are in a source and name them", () => {
    const f = readCensus('PERSON | Arwyn Oakheart | his sister, Lady of Old Oak | "His sister Arwyn holds Old Oak"', [CARD], [], "Yvenna");
    expect(f).toMatchObject([{ name: "Arwyn Oakheart", from: { kind: "card" } }]);
  });
  test("drops invented quotes, quotes that name someone else, the known, and the player", () => {
    const answer = [
      'PERSON | Cersei Lannister | the queen | "the queen rules from the Red Keep"',
      'PERSON | Loras Tyrell | a knight | "His sister Arwyn holds Old Oak"',
      'PERSON | Ser Arys Oakheart | himself | "Ser Arys Oakheart of the Kingsguard"',
      'PERSON | Yvenna Hightower | the player | "His sister Arwyn"',
      "PERSON | NONE | | ",
    ].join("\n");
    expect(readCensus(answer, [CARD], ["Ser Arys Oakheart"], "Yvenna Hightower")).toEqual([]);
  });
  test("a title does not stand in for a name in the quote", () => {
    expect(readCensus('PERSON | Lord Oakheart | his late father | "his father Lord Oakheart died"', [CARD], [], "")).toHaveLength(1);
  });
  test("only changed sources are read again", () => {
    expect(changed([CARD], {})).toHaveLength(1);
    expect(changed([CARD], { "card:a": fingerprint(CARD.text) })).toHaveLength(0);
    expect(changed([{ ...CARD, text: CARD.text + " More." }], { "card:a": fingerprint(CARD.text) })).toHaveLength(1);
  });
});

function seed() {
  wipe();
  forgetPresence();
  setSettings({ mode: "story", provider: "openrouter", key_openrouter: "sk-proxy", model: "m", steward_on: "1", story_world: "1" });
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('a', 'Ser Arys Oakheart', ?, 1)").run(CARD.text);
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, persona_id) VALUES ('ch', 'a', 'Road', 1, 1, 'y')").run();
}
const cast = () => db.query("SELECT name, brief, source, seen, message_id FROM npcs WHERE chat_id = 'ch' ORDER BY created_at").all() as any[];

describe("the census in a chat", () => {
  test("the card's people join the cast as known of, from the card, and are not read again until it changes", async () => {
    seed();
    answers = ['PERSON | Arwyn Oakheart | his sister, Lady of Old Oak | "His sister Arwyn holds Old Oak"'];
    expect(await censusTurn("ch")).toMatchObject({ found: 1, read: 1 });
    expect(cast()).toEqual([{ name: "Arwyn Oakheart", brief: "his sister, Lady of Old Oak", source: "card", seen: 0, message_id: null }]);
    expect(await censusTurn("ch")).toMatchObject({ read: 0 });
    expect(asked).toHaveLength(1);
    // Not a speaker: nobody was added to the room.
    expect(db.query("SELECT COUNT(*) n FROM chat_members WHERE chat_id = 'ch'").get()).toEqual({ n: 0 });
  });

  test("lore bound to the chat is read; a change to it is read again, and the known are not added twice", async () => {
    seed();
    db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES ('lb', 'The Reach', ?, 1)")
      .run(JSON.stringify([{ keys: ["Highgarden"], content: "Highgarden is ruled by Lord Mace Tyrell; his mother Olenna steers him." }]));
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES ('l1', 'lb', 'chat', 'ch')").run();
    answers = ['PERSON | Mace Tyrell | Lord of Highgarden | "ruled by Lord Mace Tyrell"\nPERSON | Olenna Tyrell | his mother | "his mother Olenna steers him"'];
    await censusTurn("ch");
    expect(cast().map((n) => [n.name, n.source])).toEqual([["Mace Tyrell", "lore"], ["Olenna Tyrell", "lore"]]);
    expect(asked[0]).toContain("Highgarden is ruled by Lord Mace Tyrell");
    db.query("UPDATE lorebooks SET entries = ? WHERE id = 'lb'")
      .run(JSON.stringify([{ keys: ["Highgarden"], content: "Highgarden is ruled by Lord Mace Tyrell; his mother Olenna steers him. Willas is his heir." }]));
    answers = ['PERSON | Olenna Tyrell | his mother | "his mother Olenna steers him"\nPERSON | Willas Tyrell | the heir | "Willas is his heir"'];
    const r = await censusTurn("ch");
    expect(r.read).toBe(1);
    expect(cast().map((n) => n.name)).toEqual(["Mace Tyrell", "Olenna Tyrell", "Willas Tyrell"]);
    // The prompt said who is already known.
    expect(asked[1]).toContain("Olenna Tyrell");
  });

  test("only the Apocrypha scene the story is in now, never one ahead", async () => {
    seed();
    const chapters = [{ id: "c1", title: "One", scenes: [
      { id: "s1", title: "The gate", setting: "Oldtown", cast: "Lord Leyton Hightower, her father", purpose: "", beats: "", ending: "" },
      { id: "s2", title: "Later", setting: "King's Landing", cast: "Queen Cersei, who will betray her", purpose: "", beats: "", ending: "" },
    ] }];
    db.query("INSERT INTO apocrypha (id, name, chapters, created_at, updated_at) VALUES ('b', 'Plan', ?, 1, 1)").run(JSON.stringify(chapters));
    db.query(`UPDATE chats SET apocrypha = '{"book":"b","scene":"s1","done":[]}' WHERE id = 'ch'`).run();
    db.query("UPDATE characters SET description = '' WHERE id = 'a'").run();
    await censusTurn("ch");
    expect(asked[0]).toContain("Lord Leyton Hightower");
    expect(asked[0]).not.toContain("Cersei");
  });

  test("off with the Steward, and the Steward's reading runs it", async () => {
    seed();
    setSettings({ steward_on: "0" });
    expect(await censusTurn("ch")).toEqual({ found: 0, read: 0 });
    expect(asked).toHaveLength(0);
  });
});

import { unknownNamesIn } from "./census";
test("relation lines count only when they name someone not yet known", () => {
  const known = ["Ser Arys Oakheart", "Yvenna Hightower", "Locke"];
  expect(unknownNamesIn([
    "Locke wants: make Yvenna regret the slap",
    "Ser Arys Oakheart thinks: The Queen will hear of this by morning.",
    "Locke wants: win back Lady Olenna's favour",
  ], known)).toEqual(["Locke wants: win back Lady Olenna's favour"]);
});

test("a real answer that left out the PERSON label is still read, and the quote still has to be the source's", () => {
  const source: Source = { key: "card:a", kind: "card", label: "who Arys is", text: "He was knighted by Ser Barristan Selmy, whom he still reveres. As a boy he loved the songs of Florian the Fool and Jonquil. He is secretly in love with Princess Myrcella's mother's handmaiden, Senelle, though he has told no one." };
  // Verbatim from a live call (the Steward's model, December 2026).
  const answer = "Senelle | handmaiden to Princess Myrcella's mother, whom Ser Arys secretly loves | \"he is secretly in love with Princess Myrcella's mother's handmaiden, Senelle\"\nPrincess Myrcella | the princess whose mother's handmaiden Senelle is | \"Princess Myrcella's mother's handmaiden\"\nSer Barristan Selmy | the knight who made Arys a knight, still revered by him | \"He was knighted by Ser Barristan Selmy\"";
  expect(readCensus(answer, [source], ["Ser Arys Oakheart"], "Yvenna").map((f) => f.name)).toEqual(["Senelle", "Princess Myrcella", "Ser Barristan Selmy"]);
  expect(readCensus('Florian | a fool | "the fool of legend"', [source], [], "")).toEqual([]);
});
