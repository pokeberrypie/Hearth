/**
 * Whereabouts (I-W27; proposal-whereabouts-2026-12.md, approved with amendments 20 Dec).
 *
 * Unknown is neither near nor far. Telling in person needs both known to be in one place; a letter needs a named
 * writer, a named reader and somewhere to send it (where they are, else their home), and takes story days; in transit
 * it is held by nobody. A home is an address and a ground for what someone does on their own, never proof they are
 * there. A clue left nowhere the record can say is found by nobody. A named witness must be shown to be there.
 *
 *   bun test src/whereabouts.test.ts
 */
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";

import { gossipDay, inTransit, LETTER_DAYS, listenerWeight, routeTo, type GossipInput, type Knowing } from "./whispers";
import { readHomes, type Source } from "./census";
import { whereaboutsLine } from "./offstage";
import { db, setSettings, wipe } from "./test-support";

// ---- the rules, alone ------------------------------------------------------------------------------------------------

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const seen = (holder: string, at?: string): Knowing => ({ holder, version: "Ser Jaime kissed the Hightower girl in the godswood", of: "e1",
  source: "saw", from: "", distortion: 0, blames: "", spreads: true, day: 0, by: ["Jaime Lannister"], ...(at ? { at } : {}) });
const day = (o: Partial<GossipInput>): GossipInput => ({ level: "chaotic", distortion: 0, misinformation: false, decayDays: 10, day: 1,
  knowings: [], traces: [], people: [], player: "Yvenna Hightower", rng: () => 0.01, samePlace: same, juice: () => 3, ...o });

describe("who can be told, and how", () => {
  test("a washerwoman at the Red Keep cannot tell a lord the record places nowhere (the Emeric record)", () => {
    const out = gossipDay(day({ knowings: [seen("a washerwoman", "the Red Keep")], people: ["Emeric Hightower"], where: () => "" }));
    expect(out.filter((k) => k.holder === "Emeric Hightower")).toEqual([]);
    expect(routeTo("a washerwoman", "the Red Keep", "Emeric Hightower", { where: () => "", samePlace: same })).toEqual({ how: "none" });
  });

  test("with his home on record: still no washerwoman's letter, but Lancel, close to him, can write — and it takes days", () => {
    const o = { where: (w: string) => (w === "Lancel Lannister" ? "the Red Keep" : ""), samePlace: same, home: (w: string) => (w === "Emeric Hightower" ? "Wrenhollow" : "") };
    expect(routeTo("a washerwoman", "the Red Keep", "Emeric Hightower", o)).toEqual({ how: "none" });
    expect(routeTo("Lancel Lannister", "the Red Keep", "Emeric Hightower", o)).toEqual({ how: "letter", days: LETTER_DAYS });
    const out = gossipDay(day({ ...o, knowings: [{ ...seen("Lancel Lannister"), source: "saw" }], people: ["Lancel Lannister", "Emeric Hightower"],
      closeness: (a: string, b: string) => (a === "Lancel Lannister" && b === "Emeric Hightower" ? 80 : 50) }));
    const letter = out.find((k) => k.holder === "Emeric Hightower");
    expect(letter).toMatchObject({ source: "told", from: "Lancel Lannister", sent: 1, arrives: 1 + LETTER_DAYS });
  });

  test("a home never outranks where the record has him: at the Red Keep, he hears it there, in person", () => {
    const o = { where: () => "the Red Keep", samePlace: same, home: () => "Wrenhollow" };
    expect(routeTo("a washerwoman", "the Red Keep", "Emeric Hightower", o)).toEqual({ how: "near" });
    expect(routeTo("Lancel Lannister", "the Red Keep", "Emeric Hightower", o)).toEqual({ how: "near" });
  });

  test("a teller placed nowhere tells only by letter, and only to somewhere known", () => {
    const o = { where: (w: string) => (w === "Emeric Hightower" ? "Wrenhollow" : ""), samePlace: same };
    expect(routeTo("Lancel Lannister", "", "Emeric Hightower", o)).toEqual({ how: "letter", days: LETTER_DAYS });
    expect(routeTo("Lancel Lannister", "", "Arys Oakheart", o)).toEqual({ how: "none" });
    expect(routeTo("Lancel Lannister", "", "a stableboy", o)).toEqual({ how: "none" }); // the household of nowhere
  });

  test("correspondence is not rank: a named steward of his own side writes to him; an unnamed servant writes to no one", () => {
    const o = { closeness: () => 40, together: () => true };
    expect(listenerWeight("Maester Ormund", "Emeric Hightower", o, true)).toBeGreaterThan(0);
    expect(listenerWeight("a steward", "Emeric Hightower", o, true)).toBe(0);
    // Not on his side and not close: no letter.
    expect(listenerWeight("Maester Ormund", "Emeric Hightower", { closeness: () => 40, together: () => false }, true)).toBe(0);
  });

  test("the Offstage's own reckoning of how long word takes is used where it exists; three days otherwise", () => {
    const o = { where: (w: string) => (w === "Yvenna Hightower" ? "Oldtown" : "the Red Keep"), samePlace: same,
      travelDays: (_f: string, t: string) => (t === "Yvenna Hightower" ? 6 : undefined) };
    expect(routeTo("Lancel Lannister", "the Red Keep", "Yvenna Hightower", o)).toEqual({ how: "letter", days: 6 });
    expect(routeTo("Lancel Lannister", "the Red Keep", "Emeric Hightower", { ...o, where: (w: string) => (w === "Emeric Hightower" ? "Oldtown" : "the Red Keep") }))
      .toEqual({ how: "letter", days: LETTER_DAYS });
  });

  test("a letter in transit is held by nobody: not told on until it lands, by the story's day", () => {
    const letter: Knowing = { ...seen("Emeric Hightower"), source: "told", from: "Lancel Lannister", sent: 1, arrives: 4 };
    expect(inTransit(letter, 3)).toBe(true);
    expect(inTransit(letter, 4)).toBe(false);
    const o = { where: () => "Wrenhollow", samePlace: same, people: ["Emeric Hightower", "Leyton Hightower"], knowings: [letter],
      closeness: (a: string, b: string) => (b === "Jaime Lannister" ? 50 : 90) };
    expect(gossipDay(day({ ...o, day: 3 }))).toEqual([]);
    expect(gossipDay(day({ ...o, day: 4 })).length).toBeGreaterThan(0);
  });

  test("a clue left nowhere the record can say is found by nobody — not even a servant; left at a house, its household finds it", () => {
    const trace = { id: "h1", text: "a Lannister pin", by: ["Cersei Lannister"], day: 1 };
    const nowhere = gossipDay(day({ traces: [trace], people: ["Arys Oakheart"], where: () => "", rng: () => 0 }));
    expect(nowhere).toEqual([]);
    const atHouse = gossipDay(day({ traces: [{ ...trace, at: "Wrenhollow" }], people: ["Arys Oakheart"], where: () => "", rng: () => 0 }));
    expect(atHouse.length).toBe(1);
    expect(atHouse[0]).toMatchObject({ source: "found", at: "Wrenhollow" });
    expect(atHouse[0].holder).not.toBe("Arys Oakheart"); // he is not known to be there
  });
});

describe("the census reads a home only where a source says someone lives there", () => {
  const src: Source = { key: "persona", kind: "card", label: "who Yvenna is",
    text: "Yvenna Hightower, betrothed to Lord Emeric Hightower of Wrenhollow. Emeric keeps house at Wrenhollow with his mother. Arys was born in Oldtown." };
  test("a stated residence is kept; a title, a birthplace and a quote not in the source are not", () => {
    const homes = readHomes([
      'HOME | Emeric Hightower | Wrenhollow | "Emeric keeps house at Wrenhollow with his mother"',
      'HOME | Emeric Hightower | Wrenhollow | "Lord Emeric Hightower of Wrenhollow"',
      'HOME | Arys Oakheart | Oldtown | "Arys was born in Oldtown"',
      'HOME | Leyton Hightower | the Hightower | "Leyton lives in the Hightower"',
    ].join("\n"), [src]);
    expect(homes.map((h) => [h.name, h.place])).toEqual([["Emeric Hightower", "Wrenhollow"]]);
  });
});

describe("the Offstage is told where someone is, three ways", () => {
  const base = { player: "Yvenna Hightower", today: "3rd Day of the First Moon" };
  test("at a place, last known some days ago, home only, and unknown", () => {
    expect(whereaboutsLine({ ...base, whereabouts: { at: "the Red Keep", since: base.today } })).toContain("Where they are: at the Red Keep.");
    const old = whereaboutsLine({ ...base, whereabouts: { at: "the Red Keep", since: "1st Day of the First Moon" } });
    expect(old).toContain("last known at the Red Keep, as of 1st Day of the First Moon");
    expect(old).toContain("not certain");
    const home = whereaboutsLine({ ...base, whereabouts: { home: "Wrenhollow" } });
    expect(home).toContain("They live at Wrenhollow");
    expect(home).toContain("not proof they are there");
    const none = whereaboutsLine({ ...base, whereabouts: {} });
    expect(none).toContain("unknown");
    expect(none).toContain("Do not place them, or anyone of theirs, near Yvenna Hightower");
  });
});

// ---- through the app ------------------------------------------------------------------------------------------------

const { app, censusTurn } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const send = (path: string, method: string, body?: unknown) =>
  app.fetch(new Request(`http://home.test${path}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), HOME);
const ledger = async () => (await send("/api/chats/ch/offstage", "GET")).json() as Promise<any>;

const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });
let sent: any[] = [];
let answers: string[] = [];
beforeEach(() => {
  sent = []; answers = [];
  globalThis.fetch = (async (_u: any, init: any) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    return Response.json({ choices: [{ message: { content: answers.shift() ?? "NONE" } }] });
  }) as any;
});
afterEach(() => { globalThis.fetch = realFetch; });

function seed() {
  wipe();
  setSettings({ mode: "story", provider: "openrouter", key_openrouter: "sk-proxy", model: "story/model", steward_on: "1", story_world: "1",
    offstage_level: "balanced", offstage_per_day: "2", gossip_level: "court" });
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('c', 'Cersei Lannister', 'Queen.', 1)").run();
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('j', 'Jaime Lannister', 1)").run();
  db.query("INSERT INTO personas (id, name, description, created_at) VALUES ('y', 'Yvenna Hightower', 'Betrothed to Lord Emeric Hightower of Wrenhollow. Emeric keeps house at Wrenhollow with his mother.', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, persona_id) VALUES ('ch', 'j', 'The Hand', 1, 1, 'y')").run();
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m1', 'ch', 'assistant', 'Jaime Lannister', 'The court gathered.', 2)").run();
}
const row = (id: string, kind: string, subject: string, extra: Record<string, unknown>) => {
  const cols = ["id", "chat_id", "kind", "subject", "source", "visibility", "created_at", ...Object.keys(extra)];
  db.query(`INSERT INTO chronicle (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`)
    .run(id, "ch", kind, subject, String(extra.source ?? "steward"), String(extra.visibility ?? "private"), Number(extra.created_at ?? 5), ...Object.values(extra) as any[]);
};

describe("in the app", () => {
  beforeEach(seed);

  test("the rumour audit flags the washerwoman's telling to an unplaced lord, without removing it", async () => {
    row("k1", "knows", "a washerwoman", { title: "Jaime kissed her", data: JSON.stringify({ of: "e1", source: "saw", spreads: true, day: 0, by: ["Jaime Lannister"], at: "the Red Keep" }) });
    row("k2", "knows", "Emeric Hightower", { title: "Jaime kissed her", data: JSON.stringify({ of: "e1", source: "told", from: "a washerwoman", spreads: true, day: 0, by: ["Jaime Lannister"] }) });
    const l = await ledger();
    expect(l.untold).toBe(1);
    expect(l.whispers.map((k: any) => k.holder).sort()).toEqual(["Emeric Hightower", "a washerwoman"]); // flagged, still there
  });

  test("a letter on its way shows in the ledger, but is in nobody's brief until it lands", async () => {
    row("t0", "set", "", { day: 1, created_at: 1, visibility: "table" });
    row("k3", "knows", "Cersei Lannister", { title: "Jaime kissed the Hightower girl", data: JSON.stringify({ of: "e1", source: "told", from: "Lancel Lannister", spreads: true, day: 1, by: ["Jaime Lannister"], sent: 1, arrives: 4 }) });
    const l = await ledger();
    expect(l.whispers.find((k: any) => k.holder === "Cersei Lannister")).toMatchObject({ sent: 1, arrives: 4 });
    await send("/api/chats/ch/offstage/goal", "POST", { who: "Cersei Lannister", goal: "learn what Jaime does" });
    answers = ["CHOOSE | NOTHING | quiet\nACT | reads | easy | none", "CHOOSE | NOTHING | quiet\nACT | reads | easy | none"];
    await send("/api/chats/ch/offstage/run", "POST");
    const asked = sent.map((b) => JSON.stringify(b.messages)).find((m) => m.includes("You are deciding for: Cersei Lannister"));
    expect(asked).toBeTruthy();
    expect(asked).not.toContain("Jaime kissed the Hightower girl");
  });

  test("the Offstage is told an unplaced person's whereabouts are unknown", async () => {
    await send("/api/chats/ch/offstage/goal", "POST", { who: "Cersei Lannister", goal: "learn what Jaime does" });
    answers = ["CHOOSE | NOTHING | quiet\nACT | reads | easy | none", "CHOOSE | NOTHING | quiet\nACT | reads | easy | none"];
    await send("/api/chats/ch/offstage/run", "POST");
    const cersei = sent.map((b) => JSON.stringify(b.messages)).find((m) => m.includes("You are deciding for: Cersei Lannister"));
    expect(cersei).toContain("Where they are: unknown");
  });

  test("a named witness to a deed by someone placed nowhere is not recorded", async () => {
    row("s2", "status", "Pod", { field: "location", title: "the queen's solar", visibility: "table" });
    db.query("INSERT INTO npcs (id, chat_id, name, created_at) VALUES ('n1', 'ch', 'Pod', 1)").run();
    await send("/api/chats/ch/offstage/goal", "POST", { who: "Cersei Lannister", goal: "get the contract" });
    const roll = Math.random;
    try {
      Math.random = (() => { const q = [0.99, 0, 0.9]; return () => q.shift() ?? 0.99; })();
      answers = ["CHOOSE | it | x\nACT | takes the contract | hard | none\nCLUE | a pin\nWITNESS | Pod | a cloaked woman leaving"];
      await send("/api/chats/ch/offstage/run", "POST");
    } finally { Math.random = roll; }
    expect((await ledger()).whispers.filter((k: any) => k.holder === "Pod")).toEqual([]);
  });

  test("the census records a stated home; withdrawn from the source, that home goes — a story location and the author's own home stay", async () => {
    answers = ['HOME | Emeric Hightower | Wrenhollow | "Emeric keeps house at Wrenhollow with his mother"'];
    await censusTurn("ch");
    const homes = () => db.query("SELECT title, source, data FROM chronicle WHERE kind = 'status' AND field = 'home' AND undone_at IS NULL ORDER BY created_at").all() as any[];
    expect(homes().map((h) => h.title)).toEqual(["Wrenhollow"]);
    row("s3", "status", "Emeric Hightower", { field: "location", title: "Oldtown", visibility: "table", created_at: 9e15 });
    row("s4", "status", "Arys Oakheart", { field: "home", title: "the Oakheart lodge", source: "user", visibility: "table", created_at: 9e15 });
    db.query("UPDATE personas SET description = 'Betrothed to Lord Emeric Hightower of Wrenhollow.' WHERE id = 'y'").run();
    await censusTurn("ch");
    expect(homes().map((h) => h.title)).toEqual(["the Oakheart lodge"]);
    expect((db.query("SELECT COUNT(*) n FROM chronicle WHERE id = 's3' AND undone_at IS NULL").get() as any).n).toBe(1);
    // Kept as history: undone, not deleted.
    expect((db.query("SELECT COUNT(*) n FROM chronicle WHERE field = 'home' AND title = 'Wrenhollow'").get() as any).n).toBe(1);
  });

  test("the census never reruns unbidden; Build from this chat's history reads the background again", async () => {
    answers = ["NONE"];
    await censusTurn("ch");
    const asks = () => sent.filter((b) => JSON.stringify(b.messages).includes("background material of a story")).length;
    const first = asks();
    await censusTurn("ch");
    expect(asks()).toBe(first); // nothing changed: not read again
    await send("/api/chats/ch/steward/history", "POST", {});
    expect(asks()).toBeGreaterThan(first);
  });
});

describe("a home the author gives", () => {
  beforeEach(seed);
  test("is shown in Character settings and outlives the reply it was set after", async () => {
    await send("/api/chats/ch/chronicle", "POST", { kind: "status", subject: "Cersei Lannister", field: "home", value: "Maegor's Holdfast" });
    const t = await (await send("/api/chats/ch/offstage/traits", "GET")).json() as any;
    expect(t.people.find((p: any) => p.who === "Cersei Lannister").home).toEqual({ value: "Maegor's Holdfast", from: "you" });
    await send("/api/messages/m1", "DELETE");
    expect((db.query("SELECT COUNT(*) n FROM chronicle WHERE field = 'home' AND undone_at IS NULL").get() as any).n).toBe(1);
  });
});
