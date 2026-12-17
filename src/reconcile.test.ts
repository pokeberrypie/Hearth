/**
 * D-0007 (R5): what the cast says about someone is reconciled with the user's own material before anything else.
 * The case that prompted it: across readings the Steward called Arwyn Oakheart both Arys's sister and his mother.
 */
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { kinIn, reconcileBrief, sentencesNaming } from "./reconcile";
import { db, setSettings, wipe } from "./test-support";

const { applyVerbs } = await import("./index");

const CARD = "Ser Arys Oakheart is a knight of the Kingsguard. His sister Arwyn holds Old Oak while he serves in King's Landing.";

describe("the ruling", () => {
  test("kinship words are read, plurals folded", () => {
    expect([...kinIn("Arys's sister, and mother of two sons")].sort()).toEqual(["mother", "sister", "son"]);
  });
  test("sentences are found by full or first name, titles skipped", () => {
    expect(sentencesNaming("Lady Arwyn Oakheart", [CARD])).toEqual(["His sister Arwyn holds Old Oak while he serves in King's Landing."]);
  });
  test("the sources settle sister against mother, whichever came first", () => {
    expect(reconcileBrief("Arwyn Oakheart", "Arys's mother", "Arys's sister", [CARD])).toEqual({ brief: "Arys's sister", because: "sources" });
    expect(reconcileBrief("Arwyn Oakheart", "Arys's sister", "Arys's mother, a stern widow", [CARD], true).brief).toBe("Arys's sister");
  });
  test("a new description the sources contradict gives way to the sources' own words", () => {
    expect(reconcileBrief("Arwyn Oakheart", "", "Arys's mother", [CARD]).brief).toBe("His sister Arwyn holds Old Oak while he serves in King's Landing.");
  });
  test("with nothing in the sources, the first description stands against a contradiction (uncertainty kept)", () => {
    expect(reconcileBrief("Marla", "the ferryman's wife", "the ferryman's daughter", [CARD], true)).toEqual({ brief: "the ferryman's wife", because: "kept" });
  });
  test("leaving the kinship out is not contradicting it", () => {
    expect(reconcileBrief("Marla", "the ferryman's wife", "a woman who keeps the ferry and knows every current", [CARD], true).brief)
      .toBe("a woman who keeps the ferry and knows every current");
    expect(reconcileBrief("Marla", "the ferryman's wife", "ferrywoman", [CARD], true).brief).toBe("the ferryman's wife");
  });
  test("other facts are left as they were: an agreeing, longer reading still replaces", () => {
    expect(reconcileBrief("Arwyn Oakheart", "Arys's sister", "Arys's sister, lady of Old Oak", [CARD], true).brief).toBe("Arys's sister, lady of Old Oak");
  });
});

describe("in the running story", () => {
  beforeEach(() => {
    wipe();
    const t = Date.now();
    db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('arys', 'Ser Arys Oakheart', ?, ?)").run(CARD, t);
    db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES ('ch', 'arys', 'The Roseroad', ?, ?)").run(t, t);
    setSettings({ mode: "tabletop", story_world: "1" });
  });
  afterAll(wipe);
  const brief = () => (db.query("SELECT brief FROM npcs WHERE chat_id = 'ch' AND name = 'Arwyn Oakheart'").get() as any)?.brief;

  test("a narrator who makes Arwyn his mother is corrected by the card", () => {
    applyVerbs("ch", "A rider brings a letter. [[npc: Arwyn Oakheart, Arys's mother]]");
    expect(brief()).toContain("sister");
    expect(brief()).not.toContain("mother");
  });
  test("a later contradiction does not overwrite the card-backed description", () => {
    applyVerbs("ch", "[[npc: Arwyn Oakheart, Arys's sister]]");
    applyVerbs("ch", "[[npc: Arwyn Oakheart, Arys's mother, the dowager of Old Oak and keeper of its keys]]");
    expect(brief()).toBe("Arys's sister");
  });
});
