/**
 * The Steward in a chat: asked the right model in the right way, believed
 * only as far as the story bears it out, and taken back when the story
 * changes under it.
 *
 *   bun test src/stewardrun.test.ts
 */

import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";

import { db, wipe, setSettings } from "./test-support";

const { app, stewardTurn } = await import("./index");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) =>
  app.fetch(new Request(`http://home.test${path}`, init), HOME);
const send = (path: string, method: string, body?: unknown) =>
  ask(path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });
afterEach(() => { globalThis.fetch = realFetch; });

/** What the fake provider was sent, and what it will answer next. */
let sent: any[] = [];
let answers: (string | number)[] = [];
function provider() {
  sent = [];
  globalThis.fetch = (async (_url: any, init: any) => {
    // The census (src/census.ts, tested in census.test.ts) asks after a reading; it is not what these tests are
    // about, so it is answered NONE here and neither takes a queued answer nor counts as a reading.
    if (JSON.stringify(JSON.parse(init.body).messages ?? []).includes("list the people it names who matter")) {
      return new Response(JSON.stringify({ choices: [{ message: { content: "NONE" } }] }), { headers: { "content-type": "application/json" } });
    }
    sent.push(JSON.parse(init.body));
    const next = answers.shift() ?? "NONE";
    if (typeof next === "number") return new Response("upstream on fire", { status: next });
    return new Response(JSON.stringify({ choices: [{ message: { content: next } }] }), {
      headers: { "content-type": "application/json" },
    });
  }) as any;
}

const LINES = [
  "Loras came through the door at speed and stopped dead two steps inside. <status>Location: the stables</status>",
  "\"Well?\" Yvenna laughed, turning toward him. \"Have you nothing to say?\"",
  "Three days later, the court gathered in the Great Hall, and Jaime publicly affirmed his betrothal to Yvenna before the king.",
];

function seed(count = 3) {
  wipe();
  // The Steward on its own: what the people there make of it, and the rumours it starts, are src/scenetakes.test.ts's.
  setSettings({ mode: "story", provider: "openrouter", key_openrouter: "sk-test", model: "story/model", steward_every: "3", scene_takes: "0", gossip_level: "off" });
  const t = Date.now() - 1_000_000;
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('loras', 'Loras Tyrell', ?)").run(t);
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('jaime', 'Jaime Lannister', ?)").run(t);
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('yv', 'Yvenna Hightower', ?)").run(t);
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, persona_id, is_group) VALUES ('ch', 'loras', 'The Hand', ?, ?, 'yv', 1)").run(t, t);
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('a', 'ch', 'loras', 0), ('b', 'ch', 'jaime', 1)").run();
  for (let i = 0; i < count; i++) {
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', ?, ?, ?, ?)")
      .run(`m${i + 1}`, i === 1 ? "user" : "assistant", i === 1 ? "" : i === 0 ? "Loras Tyrell" : "Jaime Lannister", LINES[i % 3], t + i * 1000);
  }
}
const chronicle = async () => (await ask("/api/chats/ch/chronicle")).json();
const GOOD = [
  'TIME | 3 days | "Three days later, the court gathered in the Great Hall"',
  'EVENT | Jaime affirms the betrothal | 2, 3 | "Jaime publicly affirmed his betrothal to Yvenna"',
].join("\n");

beforeEach(() => { answers = []; provider(); });

describe("when it reads", () => {
  test("after enough new messages, and not before", async () => {
    seed(2);
    await stewardTurn("ch");
    expect(sent).toHaveLength(0);
    seed(3);
    answers = [GOOD];
    await stewardTurn("ch");
    expect(sent).toHaveLength(1);
    // And not again until there is something new.
    await stewardTurn("ch");
    expect(sent).toHaveLength(1);
  });

  test("never, when switched off", async () => {
    seed(3);
    setSettings({ steward_on: "0" });
    await stewardTurn("ch");
    expect(sent).toHaveLength(0);
  });
});

describe("a night passes, and the world offstage hears the day turn", () => {
  test("read as a night, the day turns — and the Offstage takes its turn in the same reading, not a reply later", async () => {
    seed(3);
    setSettings({ offstage_level: "balanced" });
    db.query("UPDATE chats SET offstage_day = 0 WHERE id = 'ch'").run();
    // Evening of the first day.
    db.query("INSERT INTO chronicle (id, chat_id, kind, span, title, source, created_at) VALUES ('t0', 'ch', 'time', ?, 'to evening', 'user', 1)").run(20 * 60);
    db.query("UPDATE messages SET content = 'They made camp in the wet, and slept the night through under one blanket.' WHERE id = 'm3'").run();
    answers = ['TIME | overnight | "slept the night through under one blanket"'];
    await stewardTurn("ch");
    const r = await chronicle();
    expect(r.now.day).toBe(1);
    expect(r.now.minute).toBeLessThan(12 * 60);
    const runs = db.query("SELECT kind FROM offstage_runs WHERE chat_id = 'ch'").all() as any[];
    expect(runs.map((x) => x.kind)).toEqual(["day"]);
    expect((db.query("SELECT offstage_day FROM chats WHERE id = 'ch'").get() as any).offstage_day).toBe(1);
  });
});

describe("who it is told is here", () => {
  test("someone of the cast the record has elsewhere is told as last known there, not as here", async () => {
    seed(3);
    const st = (id: string, who: string, where: string) => db.query(`INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, visibility, created_at) VALUES (?, 'ch', 'status', ?, 'location', ?, 'steward', 'table', 5)`).run(id, who, where);
    st("l1", "Yvenna Hightower", "the Great Hall, at the high table");
    st("l2", "Loras Tyrell", "the Great Hall, beside Yvenna");
    st("l3", "Jaime Lannister", "the Tower of the Hand, at his desk");
    answers = [GOOD];
    await stewardTurn("ch");
    const asked = sent.find((b) => JSON.stringify(b.messages).includes("You keep the records")).messages.map((m: any) => m.content).join("\n");
    expect(asked).toContain("Jaime Lannister (last known elsewhere: the Tower of the Hand, at his desk)");
    expect(asked).toContain("Loras Tyrell (here)");
  });
});

describe("whom it asks, and how", () => {
  test("the story's model when it has none of its own", async () => {
    seed(3);
    answers = [GOOD];
    await stewardTurn("ch");
    expect(sent[0].model).toBe("story/model");
    expect(sent[0].messages[0].role).toBe("system");
  });

  test("its own model when it has one; Gemma gets its instructions in the request", async () => {
    seed(3);
    setSettings({ steward_model: "google/gemma-3-27b-it" });
    answers = [GOOD];
    await stewardTurn("ch");
    expect(sent[0].model).toBe("google/gemma-3-27b-it");
    expect(sent[0].messages.some((m: any) => m.role === "system")).toBe(false);
    expect(sent[0].messages[0].content).toContain("You keep the records for a story");
  });

  test("shown the room by number and the story without its tracker blocks", async () => {
    seed(3);
    answers = [GOOD];
    await stewardTurn("ch");
    const prompt = JSON.stringify(sent[0].messages);
    // Before what it reads, nothing has placed them (A17): neither here nor away, and asked about.
    expect(prompt).toContain("1. Loras Tyrell (whereabouts not established)");
    expect(prompt).toContain("2. Jaime Lannister (whereabouts not established)");
    expect(prompt).toContain("WHO for each of these, once, by their number: Loras Tyrell, Jaime Lannister.");
    expect(prompt).toContain("3. Yvenna Hightower (the player, here)");
    expect(prompt).not.toContain("stables");
  });
});

describe("what it records", () => {
  test("time and events, in story order, tied to the message they quote", async () => {
    seed(3);
    answers = [GOOD];
    await stewardTurn("ch");
    const s = await chronicle();
    expect(s.now.day).toBe(3);
    expect(s.entries.map((e: any) => [e.kind, e.title, e.message_id, e.source])).toEqual([
      ["time", "3 days", "m3", "steward"],
      ["event", "Jaime affirms the betrothal", "m3", "steward"],
    ]);
    // The event happened after the three days, not before them.
    expect(s.entries[1]).toMatchObject({ day: 3, body: "With Jaime Lannister, Yvenna Hightower." });
    // And never in the message itself.
    expect((db.query("SELECT content FROM messages WHERE id = 'm3'").get() as any).content).toBe(LINES[2]);
  });

  test("a big jump waits for a person, and counts once accepted", async () => {
    seed(3);
    setSettings({ steward_ask_days: "2" });
    answers = [GOOD];
    await stewardTurn("ch");
    let s = await chronicle();
    expect(s.now.day).toBe(0);
    expect(s.proposals).toHaveLength(1);
    s = await (await send(`/api/chronicle/${s.proposals[0].id}/accept`, "POST")).json();
    expect(s.now.day).toBe(3);
    expect(s.proposals).toHaveLength(0);
  });

  test("an answer it cannot use changes nothing, and is logged", async () => {
    seed(3);
    answers = ["I think some time passed and maybe a wedding happened?"];
    await stewardTurn("ch");
    expect((await chronicle()).entries).toEqual([]);
    const runs = await (await ask("/api/chats/ch/steward")).json();
    // Prose, not lines: unreadable, and said so (I-W25) — not "every line failed the checks".
    expect(runs[0]).toMatchObject({ kept: 0, problem: "The answer had no lines in the expected form." });
  });

  test("a failed call keeps what was already recorded from those same messages", async () => {
    seed(3);
    answers = [GOOD];
    await stewardTurn("ch");
    answers = [500];
    const r = await (await send("/api/chats/ch/steward/history", "POST")).json();
    expect(r.failed).toBe(1);
    expect(r.now.day).toBe(3);
    expect(r.entries.map((e: any) => e.title)).toEqual(["3 days", "Jaime affirms the betrothal"]);
    const runs = await (await ask("/api/chats/ch/steward")).json();
    expect(runs[0].problem).toContain("500");
  });
});

describe("when the story changes under it", () => {
  test("an edit takes back what it read in the old words, and they are read again", async () => {
    seed(3);
    answers = [GOOD];
    await stewardTurn("ch");
    await send("/api/messages/m3", "PUT", { content: "The court gathered that evening, and nothing was decided." });
    const s = await chronicle();
    expect(s.now.day).toBe(0);
    expect(s.entries).toEqual([]);
    expect((db.query("SELECT steward_at FROM chats WHERE id = 'ch'").get() as any).steward_at)
      .toBeLessThan((db.query("SELECT created_at FROM messages WHERE id = 'm3'").get() as any).created_at);
    // Taken back, not deleted.
    expect((db.query("SELECT COUNT(*) AS n FROM chronicle WHERE undone_at IS NOT NULL").get() as any).n).toBe(2);
  });

  test("switching to another swipe does the same", async () => {
    seed(3);
    db.query("UPDATE messages SET swipes = ?, swipe_index = 0 WHERE id = 'm3'").run(JSON.stringify([LINES[2], "Nothing happened for a while."]));
    answers = [GOOD];
    await stewardTurn("ch");
    await send("/api/messages/m3/swipe", "POST", { index: 1 });
    expect((await chronicle()).entries).toEqual([]);
  });

  test("a deleted message's events did not happen", async () => {
    seed(3);
    answers = [GOOD];
    await stewardTurn("ch");
    await send("/api/messages/m3", "DELETE");
    expect((await chronicle()).now.day).toBe(0);
  });

  test("what a person wrote by hand is never taken back with it", async () => {
    seed(3);
    await send("/api/chats/ch/chronicle", "POST", { kind: "event", title: "My own note" });
    await send("/api/messages/m3", "PUT", { content: "Changed." });
    expect((await chronicle()).entries.map((e: any) => e.title)).toEqual(["My own note"]);
  });
});

test("building from history reads the whole chat in order, and replaces only the Steward's own work", async () => {
  seed(3);
  await send("/api/chats/ch/chronicle", "POST", { kind: "event", title: "My own note" });
  answers = [GOOD];
  const r = await (await send("/api/chats/ch/steward/history", "POST")).json();
  expect(r).toMatchObject({ runs: 1, kept: 2, failed: 0, unread: 0 });
  expect(r.entries.map((e: any) => e.title)).toEqual(["My own note", "3 days", "Jaime affirms the betrothal"]);
  answers = [GOOD];
  const again = await (await send("/api/chats/ch/steward/history", "POST")).json();
  expect(again.entries.map((e: any) => e.title)).toEqual(["My own note", "3 days", "Jaime affirms the betrothal"]);
});

describe("the tracker, in a chat", () => {
  const TRACKED = [
    'TIME | 3 days | "Three days later, the court gathered in the Great Hall"',
    'STATUS | 2 | location | the Great Hall | "the court gathered in the Great Hall"',
    'STATUS | 1 | mental | stunned | "Loras came through the door at speed and stopped dead"',
  ].join("\n");
  const inspect = async () =>
    (await (await send("/api/chats/ch/inspect", "POST", {})).json()).sections as { label: string; content: string }[];
  const storyWorld = async () => (await inspect()).find((s) => s.label === "Story World")?.content;

  test("how everyone is goes into Story World, and into the story model's prompt", async () => {
    seed(3);
    answers = [TRACKED];
    await stewardTurn("ch");
    const s = await chronicle();
    expect(s.status["Jaime Lannister"].location).toMatchObject({ value: "the Great Hall", source: "steward" });
    expect(s.status["Loras Tyrell"].mental.value).toBe("stunned");
    const brief = await storyWorld();
    expect(brief).toContain("Today in the story: Day 4.");
    expect(brief).toContain("- Loras Tyrell — mental: stunned");
    expect(brief).toContain("- Jaime Lannister — location: the Great Hall");
  });

  test("a chat with no calendar and no time passed is not told the date", async () => {
    seed(3);
    expect(await storyWorld()).toBeUndefined();
  });

  test("when a preset keeps the tracker, Hearth's own is neither asked for nor sent", async () => {
    seed(3);
    setSettings({ tracker_source: "preset" });
    answers = [TRACKED];
    await stewardTurn("ch");
    expect(JSON.stringify(sent[0].messages)).not.toContain("STATUS |");
    expect((await chronicle()).status).toEqual({});
    const brief = await storyWorld();
    expect(brief).toContain("Today in the story");
    expect(brief).not.toContain("right now");
  });

  test("reading the same messages again keeps what was already true", async () => {
    seed(3);
    answers = [TRACKED, TRACKED];
    await send("/api/chats/ch/steward/history", "POST");
    const r = await (await send("/api/chats/ch/steward/history", "POST")).json();
    expect(r.status["Jaime Lannister"].location.value).toBe("the Great Hall");
    expect(r.now.day).toBe(3);
    // And the Steward was told the world as it stood before those messages, not after.
    expect(JSON.stringify(sent[1].messages)).not.toContain("location: the Great Hall");
  });

  test("an edit takes a status back, and the one before it shows through", async () => {
    seed(3);
    await send("/api/chats/ch/chronicle", "POST", { kind: "status", subject: "Jaime Lannister", field: "where", value: "the window seat" });
    answers = [TRACKED];
    await stewardTurn("ch");
    expect((await chronicle()).status["Jaime Lannister"].location.value).toBe("the Great Hall");
    await send("/api/messages/m3", "PUT", { content: "Nobody moved." });
    expect((await chronicle()).status["Jaime Lannister"].location).toMatchObject({ value: "the window seat", source: "user" });
  });

  test("someone muted is away: named, but not tracked", async () => {
    seed(3);
    db.query("UPDATE chat_members SET muted = 1 WHERE character_id = 'jaime'").run();
    answers = [TRACKED];
    await stewardTurn("ch");
    expect(JSON.stringify(sent[0].messages)).toContain("2. Jaime Lannister\\n");
    expect((await chronicle()).status["Jaime Lannister"]).toBeUndefined();
  });

  test("a status by hand needs who, what and how", async () => {
    seed(3);
    expect((await send("/api/chats/ch/chronicle", "POST", { kind: "status", subject: "Loras Tyrell", field: "ambition", value: "x" })).status).toBe(400);
  });
});

describe("bonds and factions, in a chat", () => {
  const FACTION_LINE = 'FACTION | The Royal Court | the king and those about him | crown | "the court gathered in the Great Hall"';
  const BONDS = [
    'BOND | 2 | 3 | + | betrothed | "Jaime publicly affirmed his betrothal to Yvenna"',
    'BOND | 2 | 3 | +++ | "Jaime publicly affirmed his betrothal to Yvenna"',
    FACTION_LINE,
  ].join("\n");

  test("a bond moves one step, one way round, with its evidence", async () => {
    seed(3);
    answers = [BONDS];
    await stewardTurn("ch");
    const s = await chronicle();
    expect(s.bonds).toEqual([{ from: "Jaime Lannister", to: "Yvenna Hightower", score: 55, label: "betrothed",
      memory: "Jaime publicly affirmed his betrothal to Yvenna", changes: 1 }]);
  });

  test("a faction waits to be accepted, then exists with arms drawn from its emblem", async () => {
    seed(3);
    answers = [BONDS];
    await stewardTurn("ch");
    let s = await chronicle();
    expect(s.factions).toEqual([]);
    const prop = s.proposals.find((p: any) => p.kind === "faction");
    expect(prop.title).toBe("The Royal Court");
    expect(JSON.parse(prop.data).arms.charge.type).toBe("crown");
    s = await (await send(`/api/chronicle/${prop.id}/accept`, "POST")).json();
    expect(s.factions).toHaveLength(1);
    expect(s.factions[0]).toMatchObject({ name: "The Royal Court", description: "the king and those about him", standing: 0 });
    const svg = await (await ask(`/api/chats/ch/factions/${s.factions[0].key}/arms.svg`)).text();
    expect(svg).toContain('aria-label="Arms of The Royal Court"');
    expect(svg).toContain("M6 6H94");
  });

  test("a faction already known or already waiting is not put forward again", async () => {
    seed(3);
    answers = [BONDS, FACTION_LINE];
    await stewardTurn("ch");
    // Something new to read, so the next run is not a re-reading of the same words.
    setSettings({ steward_every: "1" });
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m4', 'ch', 'assistant', 'Loras Tyrell', ?, ?)")
      .run("The court gathered in the Great Hall again that evening, and the king said nothing.", Date.now());
    await stewardTurn("ch");
    expect(JSON.stringify(sent[1].messages)).toContain("Factions already known: The Royal Court");
    expect((await chronicle()).proposals.filter((p: any) => p.kind === "faction")).toHaveLength(1);
  });

  test("factions by hand: made, given arms, renamed, and gone", async () => {
    seed(3);
    let s = await (await send("/api/chats/ch/chronicle", "POST", { kind: "faction", name: "House Hightower",
      arms: { field: { colours: ["silver"] }, charge: { type: "tower", colour: "gold" } }, members: ["Yvenna Hightower"] })).json();
    const key = s.factions[0].key;
    // Gold on silver breaks the rule of tincture, and is corrected rather than refused.
    expect(s.factions[0].arms.charge).toEqual({ type: "tower", colour: "gules", count: 1 });
    expect(s.factions[0].members).toEqual(["Yvenna Hightower"]);
    s = await (await send("/api/chats/ch/chronicle", "POST", { kind: "faction", key, name: "The Hightowers of Oldtown" })).json();
    expect(s.factions[0]).toMatchObject({ key, name: "The Hightowers of Oldtown", members: ["Yvenna Hightower"] });
    expect(s.factions[0].arms.charge.type).toBe("tower");
    s = await (await send("/api/chats/ch/chronicle", "POST", { kind: "standing", key, amount: -20 })).json();
    expect(s.factions[0].standing).toBe(-20);
    s = await (await send("/api/chats/ch/chronicle", "POST", { kind: "faction", key, gone: true })).json();
    expect(s.factions).toEqual([]);
    expect((await send("/api/chats/ch/chronicle", "POST", { kind: "standing", key: "nope", amount: 5 })).status).toBe(404);
  });

  test("with the rule switched off, arms are drawn as chosen", async () => {
    seed(3);
    setSettings({ heraldry_contrast: "0" });
    const s = await (await send("/api/chats/ch/chronicle", "POST", { kind: "faction", name: "Gilt",
      arms: { field: { colours: ["silver"] }, charge: { type: "tower", colour: "gold" } } })).json();
    expect(s.factions[0].arms.charge.colour).toBe("or");
  });

  test("a story on the modern calendar gets badges, not shields", async () => {
    seed(3);
    await send("/api/chats/ch/calendar", "PUT", { id: "modern" });
    const s = await (await send("/api/chats/ch/chronicle", "POST", { kind: "faction", name: "Hightower Holdings" })).json();
    const svg = await (await ask(`/api/chats/ch/factions/${s.factions[0].key}/arms.svg`)).text();
    expect(svg).toContain("A46 46");
  });

  test("a bond by hand can be set outright", async () => {
    seed(3);
    const s = await (await send("/api/chats/ch/chronicle", "POST", { kind: "bond", from: "Cersei Lannister", to: "Yvenna Hightower", score: 0, label: "open enmity" })).json();
    expect(s.bonds[0]).toMatchObject({ score: 0, label: "open enmity" });
    expect((await send("/api/chats/ch/chronicle", "POST", { kind: "bond", from: "Cersei", to: "Cersei" })).status).toBe(400);
  });

  test("a branch takes its bonds and factions with it", async () => {
    seed(3);
    answers = [BONDS];
    await stewardTurn("ch");
    await send("/api/chats/ch/chronicle", "POST", { kind: "faction", name: "House Hightower" });
    const branch = await (await ask("/api/messages/m3/branch", { method: "POST" })).json();
    const s = await (await ask(`/api/chats/${branch.id}/chronicle`)).json();
    expect(s.bonds[0].score).toBe(55);
    expect(s.factions.map((f: any) => f.name)).toEqual(["House Hightower"]);
  });
});

test("the server finds the charges wherever a build keeps them", async () => {
  const { readAssetsWith } = await import("./index");
  seed(3);
  const files: Record<string, string> = {
    "/charges/manifest.json": JSON.stringify({ assets: [{ id: "only_one", svg: "x/only_one.svg" }] }),
    "/charges/x/only_one.svg": '<svg viewBox="0 0 100 100"><path fill="currentColor" d="M10,10 90,10 90,90Z"/></svg>',
  };
  readAssetsWith(async (p) => files[p] ?? null);
  try {
    const s = await (await send("/api/chats/ch/chronicle", "POST", { kind: "faction", name: "Anyone" })).json();
    expect(s.factions[0].arms.charge.type).toBe("only_one");
  } finally {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    readAssetsWith(async (p) => { try { return readFileSync(join("public", p), "utf8"); } catch { return null; } });
  }
});

describe("threads", () => {
  const inspect = async () =>
    (await (await send("/api/chats/ch/inspect", "POST", {})).json()).sections as { label: string; content: string }[];
  const storyWorld = async () => (await inspect()).find((s) => s.label === "Story World")?.content ?? "";

  test("the Steward opens one the story leaves hanging, and settles it by its name later", async () => {
    seed(3);
    answers = ['THREAD | open | The unspoken thing | "Have you nothing to say?"'];
    await stewardTurn("ch");
    let s = await chronicle();
    expect(s.threads).toMatchObject([{ title: "The unspoken thing", open: true }]);
    expect(await storyWorld()).toContain("Threads still open, to pick up when it fits: The unspoken thing.");
    // The next reading is told it is open, and may only settle it — not open it twice.
    for (let i = 4; i <= 6; i++) {
      db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', 'assistant', 'Loras Tyrell', ?, ?)")
        .run(`m${i}`, i === 6 ? "At last Loras said it, plainly, before them all: he would stand as her champion." : "They waited.", Date.now() + i * 1000);
    }
    answers = ['THREAD | open | the unspoken thing | "At last Loras said it, plainly"\nTHREAD | settled | THE UNSPOKEN THING | "At last Loras said it, plainly, before them all"'];
    await stewardTurn("ch");
    expect(JSON.stringify(sent.at(-1))).toContain("Open threads: The unspoken thing");
    s = await chronicle();
    expect(s.threads).toMatchObject([{ title: "The unspoken thing", open: false }]);
    expect(await storyWorld()).not.toContain("Threads still open");
  });

  test("one that is not open cannot be settled, and a quote not in the story keeps nothing", async () => {
    seed(3);
    answers = ['THREAD | settled | A debt to the Iron Bank | "Have you nothing to say?"\nTHREAD | open | A secret | "words that are nowhere in it"'];
    await stewardTurn("ch");
    expect((await chronicle()).threads).toEqual([]);
  });

  test("a person adds one, settles it, and reopens it", async () => {
    seed(3);
    await send("/api/chats/ch/chronicle", "POST", { kind: "thread", name: "Cersei's letter to the Faith" });
    let s = await chronicle();
    const key = s.threads[0].key;
    expect(s.threads[0]).toMatchObject({ title: "Cersei's letter to the Faith", open: true });
    await send("/api/chats/ch/chronicle", "POST", { kind: "thread", key, open: false });
    expect((await chronicle()).threads[0].open).toBe(false);
    await send("/api/chats/ch/chronicle", "POST", { kind: "thread", key, open: true });
    s = await chronicle();
    expect(s.threads).toHaveLength(1);
    expect(s.threads[0].open).toBe(true);
    expect((await send("/api/chats/ch/chronicle", "POST", { kind: "thread", name: "" })).status).toBe(400);
  });
});

describe("a planned scene, over", () => {
  const BOOK = "# The Hand\nA betrothal.\n## The Court\n### The Affirmation\nSetting: the Great Hall\nPurpose: Jaime makes it public\nEnding: Jaime affirms the betrothal before the king\n### The Feast\nSetting: the gardens";
  async function follow() {
    const imp = await (await send("/api/apocrypha/import", "POST", { text: BOOK })).json();
    await send("/api/chats/ch/apocrypha", "PUT", { book: imp.books[0].id });
    return imp.books[0].id;
  }
  const tale = async () => (await (await ask("/api/chats/ch/apocrypha")).json());
  const sceneTitle = async () => { const t = await tale(); return t.book.chapters[0].scenes.find((s: any) => s.id === t.mark.scene)?.title; };

  test("the Steward is told the scene; its \"done\" waits for a yes, and yes moves the story on", async () => {
    seed(3);
    db.query("DELETE FROM apocrypha").run();
    await follow();
    answers = ['SCENE | done | "Jaime publicly affirmed his betrothal to Yvenna before the king"'];
    await stewardTurn("ch");
    expect(JSON.stringify(sent.at(-1))).toContain("The planned scene now: The Affirmation — it ends when: Jaime affirms the betrothal before the king");
    let s = await chronicle();
    const ask1 = s.proposals.find((p: any) => p.kind === "scene");
    expect(ask1).toMatchObject({ title: "The Affirmation" });
    expect(await sceneTitle()).toBe("The Affirmation");
    s = await (await send(`/api/chronicle/${ask1.id}/accept`, "POST")).json();
    expect(s.proposals.filter((p: any) => p.kind === "scene")).toEqual([]);
    expect(await sceneTitle()).toBe("The Feast");
    expect(s.entries.some((e: any) => e.kind === "event" && e.title === "The Affirmation")).toBe(true);
  });

  test("no leaves the story where it is; a quote not in the story asks nothing; the tray's button answers it", async () => {
    seed(3);
    db.query("DELETE FROM apocrypha").run();
    await follow();
    answers = ['SCENE | done | "and so the scene was over at last"'];
    await stewardTurn("ch");
    expect((await chronicle()).proposals).toEqual([]);

    seed(3);
    db.query("DELETE FROM apocrypha").run();
    await follow();
    answers = ['SCENE | done | "Jaime publicly affirmed his betrothal to Yvenna before the king"'];
    await stewardTurn("ch");
    const q = (await chronicle()).proposals.find((p: any) => p.kind === "scene");
    await send(`/api/chronicle/${q.id}/undo`, "POST");
    expect(await sceneTitle()).toBe("The Affirmation");

    seed(3);
    db.query("DELETE FROM apocrypha").run();
    await follow();
    answers = ['SCENE | done | "Jaime publicly affirmed his betrothal to Yvenna before the king"'];
    await stewardTurn("ch");
    await send("/api/chats/ch/apocrypha/advance", "POST", { how: "done" });
    expect((await chronicle()).proposals).toEqual([]);
    expect(await sceneTitle()).toBe("The Feast");
  });
});

describe("finding where the story is", () => {
  const BOOK = "# The Hand\n## Act One\n### The Arrival\nSetting: the gates\n### The Feast\nSetting: the gardens\n## Act Two\n### Tyrion Taken\nSetting: the Great Hall\nEnding: Jaime learns of it\n### The Ride South\nSetting: the kingsroad";
  async function follow() {
    db.query("DELETE FROM apocrypha").run();
    const imp = await (await send("/api/apocrypha/import", "POST", { text: BOOK })).json();
    await send("/api/chats/ch/apocrypha", "PUT", { book: imp.books[0].id, scene: undefined });
    await new Promise((r) => setTimeout(r, 30)); // the automatic look, if any, has had its turn
  }
  const tale = async () => (await (await ask("/api/chats/ch/apocrypha")).json());
  const current = async () => { const t = await tale(); return t.book.chapters.flatMap((c: any) => c.scenes).find((s: any) => s.id === t.mark.scene)?.title; };
  const sceneQ = async () => (await chronicle()).proposals.find((p: any) => p.kind === "scene");

  test("asked, it finds a later scene; yes jumps there and counts the ones before it as happened", async () => {
    seed(3);
    answers = ["NONE"];
    await follow();
    expect(await current()).toBe("The Arrival");
    answers = ['SCENE | 3 | "the court gathered in the Great Hall"'];
    const r = await (await send("/api/chats/ch/apocrypha/locate", "POST")).json();
    expect(r.asked).toBe(true);
    expect(JSON.stringify(sent.at(-1))).toContain("3. Tyrion Taken (the Great Hall)");
    const q = await sceneQ();
    expect(JSON.parse(q.data)).toMatchObject({ toTitle: "Tyrion Taken" });
    await send(`/api/chronicle/${q.id}/accept`, "POST");
    expect(await current()).toBe("Tyrion Taken");
    // Finishing it carries on forward, not back to the Arrival.
    await send("/api/chats/ch/apocrypha/advance", "POST", { how: "done" });
    expect(await current()).toBe("The Ride South");
  });

  test("a number that is not on the list, or a quote that is not in the story, asks nothing", async () => {
    seed(3);
    answers = ["NONE"];
    await follow();
    answers = ['SCENE | 9 | "the court gathered in the Great Hall"'];
    expect((await (await send("/api/chats/ch/apocrypha/locate", "POST")).json()).asked).toBe(false);
    answers = ['SCENE | 3 | "Tyrion was dragged in chains"'];
    expect((await (await send("/api/chats/ch/apocrypha/locate", "POST")).json()).asked).toBe(false);
    expect(await sceneQ()).toBeUndefined();
  });

  test("picked by hand: later catches up and answers the question; earlier reopens", async () => {
    seed(3);
    answers = ["NONE"];
    await follow();
    answers = ['SCENE | 2 | "the court gathered in the Great Hall"'];
    await send("/api/chats/ch/apocrypha/locate", "POST");
    expect(await sceneQ()).toBeTruthy();
    const t = await tale();
    const ids = Object.fromEntries(t.book.chapters.flatMap((c: any) => c.scenes).map((s: any) => [s.title, s.id]));
    await send("/api/chats/ch/apocrypha", "PUT", { book: t.book.id, scene: ids["Tyrion Taken"] });
    expect(await current()).toBe("Tyrion Taken");
    expect(await sceneQ()).toBeUndefined();
    let m = (await tale()).mark;
    expect(m.done.sort()).toEqual([ids["The Arrival"], ids["The Feast"]].sort());
    await send("/api/chats/ch/apocrypha", "PUT", { book: t.book.id, scene: ids["The Feast"] });
    m = (await tale()).mark;
    expect(await current()).toBe("The Feast");
    expect(m.done).toEqual([ids["The Arrival"]]);
  });

  test("the Steward, reading as usual, can say the story has moved on to a scene ahead", async () => {
    seed(3);
    answers = ["NONE"];
    await follow();
    db.query("UPDATE chats SET steward_at = 0 WHERE id = 'ch'").run();
    answers = ['SCENE | 2 | "the court gathered in the Great Hall"'];
    await stewardTurn("ch");
    expect(JSON.stringify(sent.at(-1))).toContain("Scenes planned after it:\\n1. The Feast (the gardens)\\n2. Tyrion Taken (the Great Hall)");
    expect(JSON.parse((await sceneQ()).data).toTitle).toBe("Tyrion Taken");
  });
});

describe("after a failed reading", () => {
  test("it waits the usual count before trying again, rather than asking after every reply", async () => {
    seed(3);
    provider();
    setSettings({ steward_every: "3" });
    answers = [""];                      // an empty answer: a failed reading
    await stewardTurn("ch");
    expect(sent.length).toBe(1);
    // One more message: the three it failed on are still unread, but it does not ask again yet.
    db.query("INSERT INTO messages (id, chat_id, role, content, created_at) VALUES ('m9', 'ch', 'assistant', 'Later.', ?)").run(Date.now() + 10);
    await stewardTurn("ch");
    expect(sent.length).toBe(1);
    // Three after the failure: it tries again, and reads all of them.
    for (const n of [10, 11]) db.query("INSERT INTO messages (id, chat_id, role, content, created_at) VALUES (?, 'ch', 'assistant', 'Later still.', ?)").run(`m${n}`, Date.now() + 20 + n);
    answers = ["NONE"];
    await stewardTurn("ch");
    expect(sent.length).toBe(2);
  });
});

describe("a branch, and where its Steward had read to", () => {
  test("a new branch keeps the parent's place, never past the fork — the copied messages are not unread", async () => {
    seed(3);
    provider();
    // The parent's Steward has read all three.
    db.query("UPDATE chats SET steward_at = (SELECT MAX(created_at) FROM messages WHERE chat_id = 'ch') WHERE id = 'ch'").run();
    const r = await (await send("/api/messages/m2/branch", "POST")).json();
    const branch = db.query("SELECT steward_at FROM chats WHERE id = ?").get(r.id) as any;
    const fork = (db.query("SELECT created_at FROM messages WHERE id = 'm2'").get() as any).created_at;
    expect(branch.steward_at).toBe(fork);
    const health = (await (await ask(`/api/chats/${r.id}/chronicle`)).json()).steward;
    expect(health.unread).toBe(0);
  });

  test("a branch made before that is repaired at the next start", async () => {
    seed(3);
    db.query("UPDATE chats SET steward_at = (SELECT MAX(created_at) FROM messages WHERE chat_id = 'ch') WHERE id = 'ch'").run();
    const r = await (await send("/api/messages/m3/branch", "POST")).json();
    db.query("UPDATE chats SET steward_at = 0 WHERE id = ?").run(r.id);       // as an older Hearth left it
    const { ensureStarterCharacter } = await import("./index");
    ensureStarterCharacter();
    expect((db.query("SELECT steward_at FROM chats WHERE id = ?").get(r.id) as any).steward_at).toBeGreaterThan(0);
    expect((await (await ask(`/api/chats/${r.id}/chronicle`)).json()).steward.unread).toBe(0);
  });
});

describe("Read now", () => {
  test("reads everything unread, oldest first, in stretches — not just the latest, with the rest skipped", async () => {
    seed(3);
    provider();
    const t = Date.now() - 500_000;
    for (let i = 0; i < 45; i++) {
      db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', 'assistant', 'Jaime Lannister', ?, ?)")
        .run(`n${i}`, `Line ${i} of a long evening.`, t + i);
    }
    const r = await (await send("/api/chats/ch/steward/now", "POST", {})).json();
    expect(r.read.read).toBe(48);
    expect(r.read.left).toBe(0);
    expect(sent.length).toBe(3);                    // 20 + 20 + 8
    expect(JSON.stringify(sent[0].messages)).toContain("Loras came through the door");
    expect(r.steward.unread).toBe(0);
  });
});

describe("a reading the model can hold", () => {
  test("forty long replies are read in what fits the Context size, oldest first — and the rest the next time, not never", async () => {
    const { wipe: w, setSettings: set, db: d } = await import("./test-support");
    w();
    set({ mode: "story", provider: "openrouter", key_openrouter: "sk", model: "m", steward_on: "1", steward_every: "1", story_world: "1", context_tokens: "16000" });
    d.query("INSERT INTO characters (id, name, created_at) VALUES ('j', 'Jaime Lannister', 1)").run();
    d.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES ('ch', 'j', 'The Road', 1, 1)").run();
    for (let i = 0; i < 40; i++) d.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', 'assistant', 'Jaime Lannister', ?, ?)")
      .run(`r${i}`, `Reply ${i}. ${"The road ran on through the rain, and nobody spoke of what had happened. ".repeat(30)}`, 10 + i);
    const sizes: number[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (async (_u: any, init: any) => {
      const b = JSON.parse(init.body);
      sizes.push(b.messages.reduce((n: number, m: any) => n + String(m.content).length, 0));
      return Response.json({ choices: [{ message: { content: "NONE" } }] });
    }) as any;
    try {
      const { stewardTurn } = await import("./index");
      await stewardTurn("ch");
      const at = (d.query("SELECT steward_at FROM chats WHERE id = 'ch'").get() as any).steward_at;
      // What it sent, with the 4,000 it keeps for the answer, fits in 16,000.
      expect(Math.ceil(sizes[0] / 4) + 4000).toBeLessThanOrEqual(16000);
      // It read from the oldest, and stopped where the room ran out — the rest still to read.
      expect(at).toBeGreaterThanOrEqual(10);
      expect(at).toBeLessThan(49);
      await stewardTurn("ch");
      expect((d.query("SELECT steward_at FROM chats WHERE id = 'ch'").get() as any).steward_at).toBeGreaterThan(at);
    } finally { globalThis.fetch = real; }
  });
});

describe("what a reading spent (A15 item 7)", () => {
  test("the provider's reported usage is kept on the run, and shown with it", async () => {
    seed(3);
    answers = [GOOD];
    const inner = globalThis.fetch;
    globalThis.fetch = (async (u: any, init: any) => {
      const r = await (inner as any)(u, init);
      const j = await r.json();
      return Response.json({ ...j, usage: { completion_tokens: 37, prompt_tokens: 912 } });
    }) as any;
    await stewardTurn("ch");
    const runs = await (await ask("/api/chats/ch/steward")).json();
    expect(runs[0]).toMatchObject({ tokens: 37, read_tokens: 912 });
  });

  test("a provider that does not say leaves it at 0, not a guess", async () => {
    seed(3);
    answers = [GOOD];
    await stewardTurn("ch");
    const runs = await (await ask("/api/chats/ch/steward")).json();
    expect(runs[0]).toMatchObject({ tokens: 0, read_tokens: 0 });
  });
});

describe("the running cast it is asked about (D-0044)", () => {
  test("a met NPC the passages name is asked WHO about, and found here by the story's words; one only remembered is not asked", async () => {
    seed(3);
    const t = Date.now() - 1_000_000;
    db.query("INSERT INTO npcs (id, chat_id, name, created_at, seen) VALUES ('n1', 'ch', 'Lord Gyles', ?, 1), ('n2', 'ch', 'Ser Balon', ?, 1)").run(t, t);
    db.query("UPDATE messages SET content = 'Lord Gyles coughed into his sleeve by the hearth. Three days later, the court gathered in the Great Hall, and Jaime publicly affirmed his betrothal to Yvenna before the king.' WHERE id = 'm3'").run();
    answers = [`${GOOD}\nWHO | 3 | here | "Lord Gyles coughed into his sleeve by the hearth"`];
    await stewardTurn("ch");
    const prompt = JSON.stringify(sent[0].messages);
    expect(prompt).toContain("WHO for each of these, once, by their number: Loras Tyrell, Jaime Lannister, Lord Gyles.");
    expect(prompt).not.toMatch(/WHO for each of these[^.]*Ser Balon/);
    expect(prompt).toContain("3. Lord Gyles");
    const presence = db.query("SELECT data FROM chronicle WHERE kind = 'presence' AND undone_at IS NULL").all() as any[];
    expect(presence.map((p) => JSON.parse(p.data))).toContainEqual(expect.objectContaining({ here: ["Lord Gyles"], complete: false }));
  });
});

describe("a described NPC, as the story tells them (D-0044)", () => {
  test("'the thin man in grey' is asked about where the story says 'the thin man'; a lone word like 'courier' is not enough", async () => {
    seed(3);
    const t = Date.now() - 1_000_000;
    db.query("INSERT INTO npcs (id, chat_id, name, created_at, seen) VALUES ('n1', 'ch', 'the thin man in grey', ?, 1), ('n2', 'ch', 'the courier', ?, 1)").run(t, t);
    db.query("UPDATE messages SET content = 'The thin man bowed to a passing courier''s horse. Three days later, the court gathered in the Great Hall, and Jaime publicly affirmed his betrothal to Yvenna before the king.' WHERE id = 'm3'").run();
    answers = [GOOD];
    await stewardTurn("ch");
    const prompt = JSON.stringify(sent[0].messages);
    expect(prompt).toContain("WHO for each of these, once, by their number: Loras Tyrell, Jaime Lannister, the thin man in grey.");
    expect(prompt).toContain('2 | 3, a page |');
  });
});
