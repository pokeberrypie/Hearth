/**
 * World Info with a SillyTavern preset (D-0054), against the reference; and what it must not disturb.
 *
 * `stwi.fixtures.json` holds what the pinned SillyTavern 1.20.1 sent (scratchpad probe s_wi, 21 Dec) for one book with
 * an entry at every position (before and after the character, the author's note's top and bottom, the examples' top
 * and bottom, at a depth with each role and three orders), keyed entries, and an author's note at depth 1; with the
 * preset's own in-chat prompts at the same depth ("roles"), and with ties of order ("tie"). Hearth imports the same
 * book, sets the same note, and must send the same requests. Hearth's own layout keeps its placement (the last block).
 */
import { beforeEach, describe, expect, test } from "bun:test";

import { db, setSettings, wipe } from "./test-support";
import { normaliseBook, toCharacterBook } from "./lore";
import FIXTURES from "./stwi.fixtures.json";

const { app } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => Promise.resolve(app.fetch(new Request(`http://hearth.test${path}`, init), HOME));
const json = (body: unknown, method = "POST"): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

type V = keyof typeof FIXTURES.variants;
/** The probe's book, as SillyTavern saves one. */
function BOOK(v: V) {
  const E = (uid: number, o: Record<string, unknown>) => ({ uid, key: [], keysecondary: [], comment: `E${uid}`, constant: true, selective: false,
    selectiveLogic: 0, order: 100, position: 0, disable: false, depth: 4, role: 0, probability: 100, useProbability: true,
    excludeRecursion: false, preventRecursion: false, addMemo: true, displayIndex: uid, group: "", scanDepth: null,
    caseSensitive: null, matchWholeWords: null, ...o });
  const list = [
    E(0, { content: "WI-BEFORE-100", position: 0, order: 100 }),
    E(1, { content: "WI-BEFORE-200", position: 0, order: 200 }),
    E(2, { content: "WI-AFTER", position: 1 }),
    E(3, { content: "WI-ANTOP", position: 2 }),
    E(4, { content: "WI-ANBOT", position: 3 }),
    E(5, { content: "WI-EMTOP", position: 5 }),
    E(6, { content: "WI-EMBOT", position: 6 }),
    E(7, { content: "WI-D1-SYS", position: 4, depth: 1, role: 0, order: 100 }),
    E(8, { content: "WI-D1-USER", position: 4, depth: 1, role: 1, order: 100 }),
    E(9, { content: "WI-D1-SYS-50", position: 4, depth: 1, role: 0, order: 50 }),
    E(10, { content: "WI-D0-ASST", position: 4, depth: 0, role: 2 }),
    E(11, { content: "WI-KEY-DRAGON", position: 1, constant: false, key: ["dragon"] }),
    E(12, { content: "WI-KEY-FIRST", position: 1, constant: false, key: ["first"] }),
    E(13, { content: "WI-D1-SYS-200", position: 4, depth: 1, role: 0, order: 200 }),
    ...(v === "tie" ? [E(15, { content: "WI-AFTER-CONST-15", position: 1 }), E(16, { content: "WI-BEFORE-KEY-16", position: 0, order: 100, constant: false, key: ["first"] })] : []),
    ...(v === "roles" ? [E(14, { content: "WI-D1-ASST", position: 4, depth: 1, role: 2 })] : []),
  ];
  return { entries: Object.fromEntries(list.map((e) => [e.uid, e])) };
}

function PRESET(v: V) {
  const order = ["main", "worldInfoBefore", "charDescription", "worldInfoAfter", "dialogueExamples", "chatHistory", "jailbreak",
    ...(v === "roles" ? ["pd1s", "pd1u", "pd1a"] : [])];
  const inChat = (identifier: string, content: string, role: string) =>
    ({ identifier, name: identifier, system_prompt: false, content, role, injection_position: 1, injection_depth: 1, injection_order: 100 });
  return {
    temperature: 1,
    prompts: [
      { identifier: "main", name: "Main Prompt", system_prompt: true, role: "system", content: "MAIN" },
      { identifier: "jailbreak", name: "Post-History Instructions", system_prompt: true, role: "system", content: "JB" },
      ...["worldInfoBefore", "charDescription", "worldInfoAfter", "dialogueExamples", "chatHistory"].map((identifier) => ({ identifier, name: identifier, system_prompt: true, marker: true })),
      ...(v === "roles" ? [inChat("pd1s", "P-D1-SYS", "system"), inChat("pd1u", "P-D1-USER", "user"), inChat("pd1a", "P-D1-ASST", "assistant")] : []),
    ],
    prompt_order: [{ character_id: 100001, order: order.map((identifier) => ({ identifier, enabled: true })) }],
    new_chat_prompt: "[Start a new Chat]", new_example_chat_prompt: "[Example Chat]", wi_format: "{0}", names_behavior: 0, squash_system_messages: false,
  };
}

async function usePreset(preset: unknown) {
  const fd = new FormData();
  fd.append("files", new File([JSON.stringify(preset)], "wi.json"));
  expect((await ask("/api/import/presets", { method: "POST", body: fd })).status).toBe(200);
  const id = (db.query("SELECT id FROM presets ORDER BY created_at DESC LIMIT 1").get() as any).id;
  await ask(`/api/presets/${id}/activate`, { method: "POST" });
}
async function useBook(book: unknown, name = "probe-wi") {
  // As the page sends an imported file: the whole file as `entries`.
  const { id } = (await (await ask("/api/lorebooks", json({ name, entries: book }))).json()) as any;
  await ask(`/api/lorebooks/${id}/link`, json({ scope: "global", on: true }));
  return id as string;
}

/** The chat up to the nth user message, as the reference had it when it sent its nth request. */
function seed(upTo: 1 | 2) {
  const rows: [string, string][] = [["assistant", "GREET User g=1"], ["user", "first user"], ...(upTo === 2 ? [["assistant", "REPLY"], ["user", "second user"]] as [string, string][] : [])];
  rows.forEach(([role, content], i) =>
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 't1', ?, ?, ?, ?)").run(`m${i}`, role, role === "user" ? "User" : "Arwyn", content, 10 + i));
}

beforeEach(() => {
  wipe();
  db.query("INSERT INTO characters (id, name, description, mes_example, created_at) VALUES ('c1','Arwyn','DESC',?,1)").run("<START>\n{{char}}: EXC1");
  db.query("INSERT INTO personas (id, name, description, created_at) VALUES ('p1','User','',1)").run();
  db.query("INSERT INTO chats (id, character_id, persona_id, title, author_note, note_depth, created_at, updated_at) VALUES ('t1','c1','p1','A chat','AUTHNOTE',1,1,1)").run();
  // Upstream's default scan depth is 2 (a global World Info setting, not the preset's); Hearth's is its own setting.
  setSettings({ mode: "story", story_world: "0", recall: "0", provider: "openrouter", key_openrouter: "sk-proxy", model: "test/model", lore_scan_depth: "2", use_default_note: "0" });
});

const sent = async () => ((await (await ask("/api/chats/t1/inspect", json({ mode: "reply", content: "" }))).json()) as any).messages
  .map((m: any) => ({ role: m.role, ...(m.name ? { name: m.name } : {}), content: m.content }));

describe("World Info placed as the reference placed it", () => {
  for (const v of ["base", "roles", "tie"] as V[]) {
    for (const n of [1, 2] as const) {
      test(`${v}, request ${n}`, async () => {
        seed(n);
        await useBook(BOOK(v));
        await usePreset(PRESET(v));
        expect(await sent()).toEqual(FIXTURES.variants[v][n - 1]);
      });
    }
  }
});

describe("one placement, no duplicates", () => {
  test("the same entries through two books (a card's book also imported on its own) are sent once", async () => {
    seed(1);
    await useBook(BOOK("base"), "one");
    await useBook(BOOK("base"), "two");
    await usePreset(PRESET("base"));
    expect(await sent()).toEqual(FIXTURES.variants.base[0]);
  });

  test("Hearth's own layout keeps its own placement: lore after the character, at depth as a bracketed turn, the note likewise", async () => {
    seed(2);
    await useBook(BOOK("base"));
    const r = (await (await ask("/api/chats/t1/inspect", json({ mode: "reply", content: "" }))).json()) as any;
    expect(r.layout).toBe("hearth");
    expect(r.system).toContain("WI-AFTER");
    const turns = r.messages.map((m: any) => m.content);
    expect(turns).toContain("[AUTHNOTE]");
    expect(turns).toContain("[WI-D1-SYS]");
    expect(r.messages.every((m: any) => m.role === "user" || m.role === "assistant")).toBe(true);
  });
});

describe("what Hearth keeps but does not do is said at import", () => {
  test("inclusion groups and timed effects are named with their counts; a plain book says nothing", async () => {
    const book = BOOK("base");
    (book.entries as any)[0].group = "weather"; (book.entries as any)[1].group = "weather"; (book.entries as any)[2].sticky = 3;
    const r = (await (await ask("/api/lorebooks", json({ name: "g", entries: book }))).json()) as any;
    expect(r.unhonoured).toEqual(["inclusion groups (2 entries)", "timed effects: sticky, cooldown or delay (1 entry)"]);
    const plain = (await (await ask("/api/lorebooks", json({ name: "p", entries: BOOK("base") }))).json()) as any;
    expect(plain.unhonoured).toEqual([]);
  });
});

describe("a SillyTavern book comes back as it went in", () => {
  test("export keeps every position, the role and the fields Hearth does not use; an entry moved in Hearth exports where it is", async () => {
    const book = BOOK("roles");
    (book.entries as any)[3].sticky = 2; (book.entries as any)[3].group = "weather";
    const id = await useBook(book);
    const out = (await (await ask(`/api/lorebooks/${id}/export`)).json()) as any;
    const byContent = (c: string) => Object.values(out.entries).find((e: any) => e.content === c) as any;
    for (const e of Object.values(book.entries) as any[]) {
      const back = byContent(e.content);
      expect({ position: back.position, depth: back.depth, order: back.order, role: back.role ?? 0 }).toEqual({ position: e.position, depth: e.depth, order: e.order, role: e.role });
    }
    expect(byContent("WI-ANTOP")).toMatchObject({ sticky: 2, group: "weather", addMemo: true });
    // Moved in Hearth's editor from the author's note to before the character: it is exported where it now is.
    const stored = normaliseBook(JSON.parse((db.query("SELECT entries FROM lorebooks WHERE id = ?").get(id) as any).entries));
    stored.find((e) => e.content === "WI-ANTOP")!.position = "before_char";
    await ask(`/api/lorebooks/${id}`, json({ entries: stored }, "PUT"));
    expect(byContent.call(null, "WI-ANTOP") && ((await (await ask(`/api/lorebooks/${id}/export`)).json()) as any)).toBeTruthy();
    const again = (await (await ask(`/api/lorebooks/${id}/export`)).json()) as any;
    expect((Object.values(again.entries).find((e: any) => e.content === "WI-ANTOP") as any).position).toBe(0);
  });

  test("a card's book keeps the same, under extensions", () => {
    const entries = normaliseBook(BOOK("roles"));
    const card = toCharacterBook("b", entries);
    const top = card.entries.find((e) => e.content === "WI-ANTOP")!;
    expect(top.extensions).toMatchObject({ position: 2, addMemo: true });
    expect(normaliseBook(card).map((e) => [e.content, e.stPosition, e.role]))
      .toEqual(entries.map((e) => [e.content, e.stPosition, e.role]));
  });
});
