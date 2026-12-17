/**
 * A card that goes through Hearth comes out whole.
 *
 * It used not to: export rebuilt the card from Hearth's own columns, so the embedded lorebook, the creator's notes,
 * the version, other programs' `extensions` and every V3 field were gone; and the single-card import kept the book only
 * inside `raw_card`, where nothing reads it. These follow a real card in through the importer and back out through
 * the exporter, as JSON and as a PNG, with edits made in Hearth in between.
 */

import { describe, expect, test } from "bun:test";

import { db, wipe } from "./test-support";
import { readCard } from "./cards";
import { normaliseBook } from "./lore";

const { app } = await import("./index");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) =>
  Promise.resolve(app.fetch(new Request(`http://home.test${path}`, init), HOME));

/** A V2 card the way SillyTavern writes one: a book with ST's extras under `extensions`, notes, other apps' data. */
const CARD = {
  spec: "chara_card_v2",
  spec_version: "2.0",
  data: {
    name: "Arwyn",
    description: "Lady of Old Oak.",
    personality: "Steady.",
    scenario: "",
    first_mes: "You came.",
    mes_example: "",
    system_prompt: "",
    post_history_instructions: "",
    alternate_greetings: ["Late again."],
    tags: ["westeros-au"],
    creator: "someone",
    character_version: "1.4",
    creator_notes: "Play her guarded at first.",
    extensions: { talkativeness: "0.4", depth_prompt: { prompt: "She is tired.", depth: 4 }, some_other_app: { x: 1 } },
    character_book: {
      name: "Old Oak",
      entries: [
        {
          keys: ["Old Oak"], secondary_keys: ["harvest"], content: "The Oakhearts' seat.", comment: "Seat",
          enabled: true, insertion_order: 50, case_sensitive: true, selective: true, constant: false,
          position: "after_char",
          extensions: { position: 4, depth: 2, probability: 80, useProbability: true, selectiveLogic: 3, match_whole_words: false },
        },
        { keys: ["Arys"], content: "Her brother, in the Kingsguard.", enabled: true, insertion_order: 100, position: "before_char" },
      ],
    },
  },
};

async function importJson(card: unknown, name = "card.json") {
  const fd = new FormData();
  fd.append("files", new File([JSON.stringify(card)], name));
  const r = (await (await ask("/api/import/characters", { method: "POST", body: fd })).json()) as any;
  expect(r.failed).toEqual([]);
  return (db.query("SELECT id FROM characters ORDER BY created_at DESC LIMIT 1").get() as any).id as string;
}
const exportJson = async (id: string) => (await (await ask(`/api/characters/${id}/export?format=json`)).json()) as any;
const linkedBook = (id: string) => db.query(
  `SELECT lorebooks.id, lorebooks.name, lorebooks.entries FROM lorebook_links JOIN lorebooks ON lorebooks.id = lorebook_links.book_id
   WHERE scope = 'character' AND target_id = ?`).get(id) as any;

describe("importing a card", () => {
  test("brings its book in, bound to the character, with what SillyTavern keeps in extensions", async () => {
    wipe();
    const id = await importJson(CARD);
    const book = linkedBook(id);
    expect(book.name).toBe("Old Oak");
    const [seat, brother] = JSON.parse(book.entries);
    expect(seat).toMatchObject({
      keys: ["Old Oak"], secondary: ["harvest"], caseSensitive: true, order: 50, position: "at_depth", depth: 2,
      probability: 80, logic: "and_all", wholeWords: false, comment: "Seat",
    });
    expect(brother).toMatchObject({ keys: ["Arys"], position: "before_char", order: 100 });
  });
});

describe("exporting it again", () => {
  test("keeps the notes, the version, other programs' extensions and the book", async () => {
    wipe();
    const id = await importJson(CARD);
    const out = await exportJson(id);
    expect(out.spec).toBe("chara_card_v2");
    expect(out.data.creator_notes).toBe("Play her guarded at first.");
    expect(out.data.character_version).toBe("1.4");
    expect(out.data.extensions).toEqual(CARD.data.extensions);
    expect(out.data.alternate_greetings).toEqual(["Late again."]);
    // The book survives the round trip, field for field as Hearth reads it.
    expect(normaliseBook(out.data.character_book).map(({ id, added_at, changed_at, ...e }) => e))
      .toEqual(normaliseBook(CARD.data.character_book).map(({ id, added_at, changed_at, ...e }) => e));
  });

  test("carries edits made in Hearth: to the character and to its book", async () => {
    wipe();
    const id = await importJson(CARD);
    db.query("UPDATE characters SET description = 'Lady of Old Oak, widowed.' WHERE id = ?").run(id);
    const book = linkedBook(id);
    const entries = JSON.parse(book.entries);
    entries[1].content = "Her brother Arys, sworn to the Kingsguard.";
    db.query("UPDATE lorebooks SET entries = ? WHERE id = ?").run(JSON.stringify(entries), book.id);
    const out = await exportJson(id);
    expect(out.data.description).toBe("Lady of Old Oak, widowed.");
    expect(out.data.creator_notes).toBe("Play her guarded at first.");
    expect(out.data.character_book.entries[1].content).toBe("Her brother Arys, sworn to the Kingsguard.");
  });

  test("a book the user deleted in Hearth stays deleted", async () => {
    wipe();
    const id = await importJson(CARD);
    db.query("UPDATE lorebooks SET deleted_at = 1 WHERE id = ?").run(linkedBook(id).id);
    expect((await exportJson(id)).data.character_book).toBeUndefined();
  });

  test("a V3 card stays V3, with its own fields", async () => {
    wipe();
    const v3 = { spec: "chara_card_v3", spec_version: "3.0",
      data: { ...CARD.data, nickname: "Wyn", group_only_greetings: ["All of you, then."], source: ["https://example.test/arwyn"] } };
    const out = await exportJson(await importJson(v3));
    expect(out.spec).toBe("chara_card_v3");
    expect(out.spec_version).toBe("3.0");
    expect(out.data.nickname).toBe("Wyn");
    expect(out.data.group_only_greetings).toEqual(["All of you, then."]);
    expect(out.data.source).toEqual(["https://example.test/arwyn"]);
  });

  test("a card made in Hearth exports as a plain V2 card", async () => {
    wipe();
    db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('h', 'Made Here', 'New.', 1)").run();
    const out = await exportJson("h");
    expect(out.spec).toBe("chara_card_v2");
    expect(out.data).toMatchObject({ name: "Made Here", description: "New.", creator_notes: "", extensions: {} });
    expect(out.data.character_book).toBeUndefined();
  });

  test("as a PNG, the card read back is the card written", async () => {
    wipe();
    const id = await importJson(CARD);
    // Give it a picture to write into: the importer keeps PNG bytes for a PNG card; for this JSON one, set one by hand.
    const { writeFileSync, mkdirSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { TEST_DIR } = await import("./test-support");
    const SIG = [137, 80, 78, 71, 13, 10, 26, 10];
    // The smallest PNG the writer accepts: signature, an IHDR, an IDAT and an IEND (CRCs are not checked on read).
    const chunk = (type: string, data: number[]) => [0, 0, 0, data.length, ...[...type].map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0];
    const bytes = new Uint8Array([...SIG, ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 0, 0, 0, 0]), ...chunk("IDAT", [1, 2, 3, 4]), ...chunk("IEND", [])]);
    mkdirSync(join(TEST_DIR, "uploads"), { recursive: true });
    writeFileSync(join(TEST_DIR, "uploads", "arwyn-test.png"), bytes);
    db.query("UPDATE characters SET avatar = '/uploads/arwyn-test.png' WHERE id = ?").run(id);
    const res = await ask(`/api/characters/${id}/export`);
    expect(res.headers.get("content-type")).toContain("image/png");
    const back = readCard(new Uint8Array(await res.arrayBuffer()), "arwyn.png") as any;
    expect(back.raw.data.creator_notes).toBe("Play her guarded at first.");
    expect(back.character_book?.entries?.length).toBe(2);
  });
});

describe("a book that never came in", () => {
  /** A card imported one at a time before the importer brought books in: the book only in raw_card. */
  function before() {
    wipe();
    db.query("INSERT INTO characters (id, name, raw_card, created_at) VALUES ('old', 'Arwyn', ?, 1)").run(JSON.stringify(CARD));
  }

  test("is offered, not added", async () => {
    before();
    const got = (await (await ask("/api/characters/old")).json()) as any;
    expect(got.card_book_waiting).toEqual({ name: "Old Oak", entries: 2 });
    expect(linkedBook("old")).toBeNull();
  });

  test("comes in once when asked, and is not offered again", async () => {
    before();
    expect((await ask("/api/characters/old/card-book", { method: "POST" })).status).toBe(200);
    expect(JSON.parse(linkedBook("old").entries)).toHaveLength(2);
    expect((await ask("/api/characters/old/card-book", { method: "POST" })).status).toBe(409);
    expect(((await (await ask("/api/characters/old")).json()) as any).card_book_waiting).toBeNull();
    expect((db.query("SELECT COUNT(*) AS n FROM lorebooks").get() as any).n).toBe(1);
  });

  test("is not offered once the user has deleted the book it became", async () => {
    before();
    await ask("/api/characters/old/card-book", { method: "POST" });
    db.query("UPDATE lorebooks SET deleted_at = 1").run();
    expect(((await (await ask("/api/characters/old")).json()) as any).card_book_waiting).toBeNull();
  });

  test("is not offered again once in, however the book is let go: unbound on the shelf, or purged", async () => {
    before();
    await ask("/api/characters/old/card-book", { method: "POST" });
    const bookId = linkedBook("old").id;
    // Unbound with the shelf's own control: the link row goes.
    await ask(`/api/lorebooks/${bookId}/link`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ scope: "character", target_id: "old", on: false }),
    });
    expect(db.query("SELECT COUNT(*) AS n FROM lorebook_links").get()).toEqual({ n: 0 });
    expect(((await (await ask("/api/characters/old")).json()) as any).card_book_waiting).toBeNull();
    // And the export does not slip the original back in: the user let it go.
    expect((await exportJson("old")).data.character_book).toBeUndefined();
    // Gone for good, too: no book row, no link.
    db.query("DELETE FROM lorebooks").run();
    expect(((await (await ask("/api/characters/old")).json()) as any).card_book_waiting).toBeNull();
    expect((await exportJson("old")).data.character_book).toBeUndefined();
  });

  test("a book brought in before the marker (the folder import) is marked at start, so unbinding it does not re-offer it", async () => {
    before();
    db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES ('fb', 'Old Oak', '[]', 1)").run();
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES ('fl', 'fb', 'character', 'old')").run();
    // A card with no book of its own, linked to a shelf book by hand: not a card book, not marked.
    db.query("INSERT INTO characters (id, name, raw_card, created_at) VALUES ('plain', 'Plain', '{}', 1)").run();
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES ('pl', 'fb', 'character', 'plain')").run();
    const { markCardBooksIn } = await import("./index");
    expect(markCardBooksIn()).toBe(1);
    expect(markCardBooksIn()).toBe(0);
    expect(db.query("SELECT id, card_book_at FROM characters ORDER BY id").all())
      .toEqual([{ id: "old", card_book_at: 1 }, { id: "plain", card_book_at: null }]);
    db.query("DELETE FROM lorebook_links WHERE id = 'fl'").run();
    expect(((await (await ask("/api/characters/old")).json()) as any).card_book_waiting).toBeNull();
  });

  test("a card imported now is marked as having its book in", async () => {
    wipe();
    const id = await importJson(CARD);
    expect((db.query("SELECT card_book_at FROM characters WHERE id = ?").get(id) as any).card_book_at).toBeGreaterThan(0);
    // And the marker is Hearth's own: it does not leave with the card.
    expect(JSON.stringify(await exportJson(id))).not.toContain("card_book_at");
  });

  test("still leaves with the card when exported, though it never came in", async () => {
    before();
    expect((await exportJson("old")).data.character_book.name).toBe("Old Oak");
  });
});
