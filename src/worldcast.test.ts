/**
 * The running cast is the story's one list of people beyond the room: the npcs the narrator's [[npc:]] marks make,
 * and now the people the Steward finds the story naming too, in story mode as at the table. Not a second registry.
 * Someone only spoken of is known of, not met — part of the world, never counted in the room. What a reply brought in
 * goes with the reply; what the user wrote, edited or put away is theirs and nothing automatic touches it.
 *
 *   bun test src/worldcast.test.ts
 */

import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";

import { checkAnswer, parseAnswer, stewardSystem } from "./steward";
import { fallen, live } from "./chronicle";
import { db, setSettings, wipe } from "./test-support";

const { app, stewardTurn, forgetPresence, applyVerbs } = await import("./index");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => app.fetch(new Request(`http://home.test${path}`, init), HOME);
const send = (path: string, method: string, body?: unknown) =>
  ask(path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });
afterEach(() => { globalThis.fetch = realFetch; });

let sent: any[] = [];
let answers: string[] = [];
function provider() {
  sent = [];
  globalThis.fetch = (async (_url: any, init: any) => {
    sent.push(JSON.parse(init.body));
    const next = answers.shift() ?? "NONE";
    return new Response(JSON.stringify({ choices: [{ message: { content: next } }] }), { headers: { "content-type": "application/json" } });
  }) as any;
}
const promptOf = (body: any) => JSON.stringify(body.messages ?? body);

const LINES = [
  "Ser Arys checks the girth of the saddle. \"The Queen will want that letter, my lady. Cersei Lannister does not forgive.\"",
  "\"Then she will have to want it,\" Yvenna says, and rides on.",
  "At the gate of the Hightower a grey-bearded man waits: Lord Leyton Hightower, her father, lord of Oldtown.",
];

function seed() {
  wipe();
  forgetPresence();
  setSettings({ mode: "story", provider: "openrouter", key_openrouter: "sk-test", model: "story/model", steward_every: "3", scene_takes: "0", gossip_level: "off" });
  const t = Date.now() - 1_000_000;
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('arys', 'Ser Arys Oakheart', ?)").run(t);
  // Cersei has shared a chat with Arys before: her card is of this story.
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('cersei', 'Cersei Lannister', 'Queen Regent in King''s Landing.', ?)").run(t);
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES ('old', 'cersei', 'Court', ?, ?)").run(t, t);
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('om1', 'old', 'arys', 0)").run();
  // A Leyton from some other story in the same library, never in this one's company: not linked, never pulled in.
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('other', 'Lord Leyton Hightower', ?)").run(t);
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('stranger', 'Captain Vex', ?)").run(t);
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('yv', 'Yvenna Hightower', ?)").run(t);
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, persona_id) VALUES ('ch', 'arys', 'The Roseroad', ?, ?, 'yv')").run(t, t);
  for (let i = 0; i < 3; i++) {
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', ?, ?, ?, ?)")
      .run(`m${i + 1}`, i === 1 ? "user" : "assistant", i === 1 ? "" : "Ser Arys Oakheart", LINES[i], t + i * 1000);
  }
}
const cast = () => db.query("SELECT name, brief, source, message_id, seen, character_id, deleted_at FROM npcs WHERE chat_id = 'ch' AND parked = 0 ORDER BY created_at").all() as any[];
const MEET = [
  'PERSON | Cersei Lannister | the queen | away | "Cersei Lannister does not forgive"',
  'PERSON | Lord Leyton Hightower | her father, lord of Oldtown | here | "Lord Leyton Hightower, her father, lord of Oldtown"',
].join("\n");

beforeEach(() => { answers = []; provider(); });

describe("the Steward reads people into the running cast", () => {
  test("PERSON is asked for with here or away, and read either way", () => {
    expect(stewardSystem()).toContain("PERSON | their name | who they are, in a few words | here or away |");
    const p = parseAnswer([
      'PERSON | A | x | here | "q"',
      'PERSON | B | y | away | "q"',
      'PERSON | C | z | "q"',
    ].join("\n")).people;
    expect(p.map((x) => [x.name, x.who, x.here])).toEqual([["A", "x", true], ["B", "y", false], ["C", "z", false]]);
    const passages = LINES.map((text, i) => ({ id: `m${i + 1}`, who: "x", text }));
    const r = checkAnswer('PERSON | Ser Arys Oakheart | a knight | here | "Ser Arys checks the girth"', passages,
      [{ name: "Ser Arys Oakheart", present: true }], { id: "undated", kind: "undated" } as any, { day: 0, minute: 0 });
    expect(r.dropped.map((d) => d.why)).toContain("already on the list");
  });

  test("in story mode, into the npcs table: no second registry, and nobody from the library by name alone", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    const c = cast();
    expect(c.map((x) => x.name)).toEqual(["Cersei Lannister", "Lord Leyton Hightower"]);
    expect(c.every((x) => x.source === "steward")).toBe(true);
    expect(c.find((x) => x.name === "Cersei Lannister")).toMatchObject({ seen: 0, message_id: "m1", character_id: null });
    // Same name as a card: never linked by itself (D-0018), only offered.
    expect(c.find((x) => x.name === "Lord Leyton Hightower")).toMatchObject({ seen: 1, message_id: "m3", character_id: null });
    // Nothing written as a chronicle trait: the cast is the list.
    expect(db.query("SELECT COUNT(*) n FROM chronicle WHERE chat_id = 'ch' AND kind = 'trait'").get()).toEqual({ n: 0 });
    // And nobody the story never named.
    expect(c.some((x) => x.name === "Captain Vex")).toBe(false);
  });

  test("the next reading lists someone known of as away, and met people as met", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    const t = Date.now();
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m4','ch','user','','We ride on.',?), ('m5','ch','assistant','Ser Arys Oakheart','They ride.',?), ('m6','ch','user','','And on.',?)")
      .run(t - 5000, t - 4000, t - 3000);
    answers = ["NONE"];
    await stewardTurn("ch");
    const p = promptOf(sent.at(-1));
    expect(p).toContain("Cersei Lannister (known of, not yet met, last known elsewhere: away from this scene)");
    expect(p).toContain("Lord Leyton Hightower (met in the story, here)");
  });

  test("someone known of who turns up is met", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    setSettings({ mode: "tabletop" });
    applyVerbs("ch", "The doors open. [[npc: Cersei Lannister, the queen in green]]");
    expect(cast().find((x) => x.name === "Cersei Lannister")!.seen).toBe(1);
  });
});

describe("what a reply brought in goes with it; what the user made is theirs", () => {
  test("an edit takes nobody back: the words are corrected, the story is the same take", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    await send("/api/messages/m1", "PUT", { content: "Ser Arys checks the girth of the saddle and says nothing." });
    expect(cast().map((x) => x.name)).toEqual(["Cersei Lannister", "Lord Leyton Hightower"]);
  });

  test("edited or hidden by the user, a person is never taken back, nor brought back", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    const [cersei, leyton] = db.query("SELECT id FROM npcs WHERE chat_id = 'ch' ORDER BY created_at").all() as any[];
    await send(`/api/npcs/${cersei.id}`, "PUT", { brief: "Queen Regent; hates Yvenna's family" });
    await send(`/api/npcs/${leyton.id}`, "DELETE");
    await send("/api/messages/m1", "PUT", { content: "Nothing about any queen." });
    await send("/api/messages/m3", "PUT", { content: "At the gate: Lord Leyton Hightower, her father." });
    const c = cast();
    expect(c.find((x) => x.name === "Cersei Lannister")).toMatchObject({ source: "user", deleted_at: null });
    // Read again, the Steward names Leyton again — and he stays put away.
    answers = ['PERSON | Lord Leyton Hightower | her father | here | "Lord Leyton Hightower, her father"'];
    db.query("UPDATE chats SET steward_at = 0 WHERE id = 'ch'").run();
    await stewardTurn("ch");
    const again = cast().filter((x) => x.name === "Lord Leyton Hightower");
    expect(again).toHaveLength(1);
    expect(again[0].deleted_at).not.toBeNull();
  });

  test("a narrator mark is tied to its reply, and a swipe away takes it", async () => {
    seed();
    setSettings({ mode: "tabletop" });
    const t0 = Date.now() - 10;
    applyVerbs("ch", "A woman looks up. [[npc: Marla, the ferrywoman]]");
    db.query("UPDATE npcs SET message_id = 'm3' WHERE chat_id = 'ch' AND source = 'narrator' AND message_id IS NULL AND created_at >= ?").run(t0);
    expect(cast()).toMatchObject([{ name: "Marla", source: "narrator", message_id: "m3" }]);
    db.query("UPDATE messages SET swipes = ?, swipe_index = 0 WHERE id = 'm3'").run(JSON.stringify([LINES[2], "Another telling."]));
    await send("/api/messages/m3/swipe", "POST", { index: 1 });
    expect(cast()).toEqual([]);
    // Chosen again, the take brings Marla back as she was, without a reading.
    const calls = sent.length;
    await send("/api/messages/m3/swipe", "POST", { index: 0 });
    expect(cast()).toMatchObject([{ name: "Marla", source: "narrator", message_id: "m3" }]);
    expect(sent.length).toBe(calls);
  });

  test("a swipe parks the take's people and chronicle; going back restores both, unread", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    db.query("INSERT INTO chronicle (id, chat_id, kind, title, source, message_id, created_at) VALUES ('k1','ch','event','The letter is sealed.','steward','m3',?)").run(Date.now());
    db.query("UPDATE messages SET swipes = ?, swipe_index = 0 WHERE id = 'm3'").run(JSON.stringify([LINES[2], "Nobody waits at the gate."]));
    await send("/api/messages/m3/swipe", "POST", { index: 1 });
    expect(cast().map((x) => x.name)).toEqual(["Cersei Lannister"]);
    expect(db.query("SELECT parked, undone_at IS NOT NULL u FROM chronicle WHERE id = 'k1'").get()).toEqual({ parked: 1, u: 1 });
    await send("/api/messages/m3/swipe", "POST", { index: 0 });
    expect(cast().map((x) => x.name)).toEqual(["Cersei Lannister", "Lord Leyton Hightower"]);
    expect(db.query("SELECT parked, undone_at FROM chronicle WHERE id = 'k1'").get()).toEqual({ parked: 0, undone_at: null });
  });
});

describe("someone only known of is not in the room", () => {
  test("the narrator is told a known-of person is elsewhere, and a met one is here", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    const t = Date.now();
    for (const [i, who] of [["s1", "Cersei Lannister"], ["s2", "Lord Leyton Hightower"]]) {
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, created_at) VALUES (?, 'ch', 'status', ?, 'mental', 'wary', 'steward', ?)").run(i, who, t);
    }
    forgetPresence();
    const all = JSON.stringify(await (await send("/api/chats/ch/inspect", "POST", {})).json());
    const here = all.slice(all.indexOf("How everyone here is right now"), all.indexOf("Elsewhere, as far as the record shows"));
    const away = all.slice(all.indexOf("Elsewhere, as far as the record shows"));
    expect(here).toContain("Lord Leyton Hightower — mental: wary");
    expect(here).not.toContain("Cersei");
    expect(away).toContain("Cersei Lannister — mental: wary");
  });

  test("at the table, the known-of are told apart from the met", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    setSettings({ mode: "tabletop" });
    const all = JSON.stringify(await (await send("/api/chats/ch/inspect", "POST", {})).json());
    expect(all).toContain("People met so far — keep them consistent:\\n- Lord Leyton Hightower");
    expect(all).toContain("Known of but not yet met — not here unless the story brings them:\\n- Cersei Lannister");
  });
});

describe("a branch takes the cast as it stood at the fork", () => {
  test("only who was brought in up to the fork, tied to the branch's own copies", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    const r = await (await send("/api/messages/m2/branch", "POST")).json();
    const id = r.id ?? r.chat?.id;
    const theirs = db.query("SELECT name, message_id FROM npcs WHERE chat_id = ?").all(id) as any[];
    expect(theirs.map((x) => x.name)).toEqual(["Cersei Lannister"]);
    const msg = db.query("SELECT content FROM messages WHERE id = ?").get(theirs[0].message_id) as any;
    expect(msg?.content).toBe(LINES[0]);
  });
});

test("a branch leaves out people set aside with a swiped-away take", async () => {
  seed();
  answers = [MEET];
  await stewardTurn("ch");
  db.query("UPDATE messages SET swipes = ?, swipe_index = 0 WHERE id = 'm3'").run(JSON.stringify([LINES[2], "Nobody waits at the gate."]));
  await send("/api/messages/m3/swipe", "POST", { index: 1 });
  const r = await (await send("/api/messages/m3/branch", "POST")).json();
  const id = r.id ?? r.chat?.id;
  expect((db.query("SELECT name FROM npcs WHERE chat_id = ?").all(id) as any[]).map((x) => x.name)).toEqual(["Cersei Lannister"]);
});

describe("the undo cascade", () => {
  const e = (id: string, kind: string, data: any = {}, undone = 0) =>
    ({ id, kind, data: JSON.stringify(data), undone_at: undone || null, proposed: 0, created_at: 1 } as any);

  test("something heard of two events falls only when both are taken back", () => {
    const a = e("a", "event", {}, 5), b = e("b", "event");
    const take = e("t", "take", { events: ["a", "b"] });
    expect(fallen([a, b, take]).has("t")).toBe(false);
    expect(fallen([a, { ...b, undone_at: 6 }, take]).has("t")).toBe(true);
  });

  test("put back by hand after falling, it stands on its own", () => {
    const a = e("a", "event", {}, 5);
    expect(live([a, e("k", "knows", { of: "a" })]).map((x) => x.id)).toEqual([]);
    expect(live([a, e("k", "knows", { of: "a", stands: true })]).map((x) => x.id)).toEqual(["k"]);
  });

  test("the restore route marks a fallen dependent as standing, and only a fallen one", async () => {
    seed();
    const t = Date.now();
    db.query("INSERT INTO chronicle (id, chat_id, kind, title, source, created_at, undone_at, data) VALUES ('ev','ch','event','A duel','steward',?,?,'{}')").run(t, t);
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, source, created_at, data) VALUES ('kn','ch','knows','Ser Arys Oakheart','the duel','steward',?,?)").run(t + 1, JSON.stringify({ of: "ev" }));
    await send("/api/chronicle/kn/restore", "POST");
    expect(JSON.parse((db.query("SELECT data FROM chronicle WHERE id = 'kn'").get() as any).data).stands).toBe(true);
    // Taken back by hand and put back: as it was, falling with its grounds again.
    await send("/api/chronicle/kn/undo", "POST");
    await send("/api/chronicle/kn/restore", "POST");
    const d = JSON.parse((db.query("SELECT data FROM chronicle WHERE id = 'kn'").get() as any).data);
    expect(d.stands).toBeUndefined();
  });
});

describe("reading the same words again", () => {
  test("never unmakes someone it found there, even when this reading passes them over", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    db.query("UPDATE chats SET steward_at = 0 WHERE id = 'ch'").run();
    answers = ["NONE"];
    await stewardTurn("ch");
    expect(cast().map((x) => x.name)).toEqual(["Cersei Lannister", "Lord Leyton Hightower"]);
  });
});

describe("an edit is not a new take", () => {
  test("someone the edited words still name stays", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    await send("/api/messages/m1", "PUT", { content: "Ser Arys checks the girth. \"Cersei Lannister forgives nothing, my lady.\"" });
    expect(cast().map((x) => x.name)).toEqual(["Cersei Lannister", "Lord Leyton Hightower"]);
  });
});

describe("identity comes from the story's evidence, never a name alone (D-0019)", () => {
  const linkOf = (n: string) => (db.query("SELECT character_id FROM npcs WHERE chat_id = 'ch' AND name = ?").get(n) as any)?.character_id;

  test("a name plus one earlier shared chat is not enough; a room card naming her as well is", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    expect(linkOf("Cersei Lannister")).toBeNull();
    db.query("DELETE FROM npcs").run();
    db.query("UPDATE characters SET description = 'Kingsguard, sworn to Queen Cersei Lannister.' WHERE id = 'arys'").run();
    answers = [MEET];
    db.query("UPDATE chats SET steward_at = 0 WHERE id = 'ch'").run();
    await stewardTurn("ch");
    expect(linkOf("Cersei Lannister")).toBe("cersei");
    expect(linkOf("Lord Leyton Hightower")).toBeNull();
  });

  test("a card bound to this story's lorebook is of this world; two such cards are a conflict and neither is used", async () => {
    seed();
    db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES ('reach', 'The Reach', '[]', 1)").run();
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES ('l1','reach','chat','ch'), ('l2','reach','character','other')").run();
    answers = [MEET];
    await stewardTurn("ch");
    expect(linkOf("Lord Leyton Hightower")).toBe("other");

    seed();
    db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES ('reach', 'The Reach', '[]', 1)").run();
    db.query("INSERT INTO characters (id, name, created_at) VALUES ('other2', 'Lord Leyton Hightower', 1)").run();
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES ('l1','reach','chat','ch'), ('l2','reach','character','other'), ('l3','reach','character','other2')").run();
    answers = [MEET];
    await stewardTurn("ch");
    expect(linkOf("Lord Leyton Hightower")).toBeNull();
  });

  test("the scene card carries no suggestions; the card editor links and unlinks, and an unlink is kept", async () => {
    seed();
    answers = [MEET];
    await stewardTurn("ch");
    const scene = await (await ask("/api/chats/ch/npcs")).json() as any;
    expect(scene.npcs.every((n: any) => !("suggest" in n))).toBe(true);
    const people = await (await ask("/api/characters/other/people")).json() as any;
    expect(people.linked).toEqual([]);
    expect(people.candidates[0]).toMatchObject({ name: "Lord Leyton Hightower", chat_title: "The Roseroad" });
    const id = people.candidates[0].id;
    expect((await (await send(`/api/npcs/${id}`, "PUT", { character_id: "other" })).json() as any).character_id).toBe("other");
    expect((await (await ask("/api/characters/other/people")).json() as any).linked).toHaveLength(1);
    expect((await send(`/api/npcs/${id}`, "PUT", { character_id: "nobody" })).status).toBe(400);
    await send(`/api/npcs/${id}`, "PUT", { character_id: null });
    expect(linkOf("Lord Leyton Hightower")).toBe("");
    // Evidence arriving later does not override the user's "not them".
    db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES ('reach', 'The Reach', '[]', 1)").run();
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES ('l1','reach','chat','ch'), ('l2','reach','character','other')").run();
    db.query("UPDATE chats SET steward_at = 0 WHERE id = 'ch'").run();
    answers = [MEET];
    await stewardTurn("ch");
    expect(linkOf("Lord Leyton Hightower")).toBe("");
  });
});
