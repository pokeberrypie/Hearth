/**
 * One understanding of physical presence across Hearth (A17, D-0036), in Story and Tabletop mode alike.
 *
 * The scene: Jaime and Arys spoke on the road; then "Yvenna steps into the taproom … with Arys" — so Arys is here,
 * Jaime (left outside) is confirmed elsewhere, and Brienne, of the chat but never in the story, is unknown. Every
 * system that asks who is present is checked against that one state: the reply's lists, the turn order, aims,
 * gossip, Discretion, recall, what is witnessed, private takes and who the Offstage may move. Then the Steward and
 * the Offstage, each on and off, correcting it; and the table's own rules — the founding card as narrator.
 *
 *   bun test src/presence.test.ts
 */
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { db, setSettings, wipe } from "./test-support";

const { app, nextSpeaker, presenceOf, sceneTakes, stewardTurn, offstageTurn, witnessScene, forgetPresence } = await import("./index");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => app.fetch(new Request(`http://home.test${path}`, init), HOME);
const post = (path: string, body: unknown) => ask(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const realFetch = globalThis.fetch;
let sent: any[] = [];
let stewardAnswer = "";
let presenceAnswer = "";
let takesAnswer = "";
beforeEach(() => {
  sent = []; stewardAnswer = ""; presenceAnswer = ""; takesAnswer = "";
  globalThis.fetch = (async (_u: any, init: any) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    const all = JSON.stringify(body.messages);
    const say = (content: string) => Response.json({ choices: [{ message: { content } }] });
    if (all.includes("say who is physically there")) return say(presenceAnswer);
    if (all.includes("You keep the records")) return say(stewardAnswer);
    if (all.includes("privately makes of what just happened")) return say(takesAnswer);
    if (all.includes("You are deciding for:")) return say("CHOOSE | NOTHING | a quiet day\nACT | rests | easy | none");
    return say("");
  }) as any;
});
afterAll(() => { globalThis.fetch = realFetch; });

const CH = "ch";
const INN = "the taproom of the inn at the Honeywine ford";
const J = "Ser Jaime Lannister", A = "Ser Arys Oakheart", B = "Brienne of Tarth", G = "The Gamekeeper";
let t = 100;

/** The scene, in the given mode. The Gamekeeper founds the chat: at the table, its narrator. */
function seed(mode: "story" | "tabletop", more: Record<string, string> = {}) {
  wipe();
  forgetPresence();
  t = 100;
  setSettings({ mode, story_world: "1", steward_on: "0", offstage_level: "off", scene_takes: "0", gossip_level: "court",
    provider: "openrouter", key_openrouter: "sk-proxy", model: "story/model", ...more });
  for (const [id, name, d] of [["g", G, "Runs the table."], ["j", J, "Lord Commander, one-handed."], ["a", A, "A gentle knight."], ["b", B, "A knight of Tarth."]])
    db.query("INSERT INTO characters (id, name, description, created_at) VALUES (?, ?, ?, 1)").run(id, name, d);
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, is_group, turn_order, persona_id, location) VALUES (?, 'g', 'The Roseroad', 1, 1, 1, '', 'y', ?)").run(CH, INN);
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('x0', ?, 'g', 0, 0), ('x1', ?, 'j', 1, 0), ('x2', ?, 'a', 2, 0), ('x3', ?, 'b', 3, 0)").run(CH, CH, CH, CH);
  reply("j", J, "*Jaime grins at the gate.* Bitterbridge by dark.");
  reply("a", A, "*Arys checks the horses.* They'll hold, my lady.");
  player("*Yvenna steps into the taproom of the inn at the Honeywine ford with Arys.*");
  reply("a", A, "*Arys takes the door, watching the room.*", "rDoor");
  player("I take the key.");
}
function player(content: string, id = `u${t}`) {
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, ?, 'user', 'Yvenna Hightower', ?, ?)").run(id, CH, content, ++t);
}
function reply(characterId: string | null, name: string, content: string, id = `r${t}`) {
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at, character_id, swipes, swipe_index) VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, 0)")
    .run(id, CH, name, content, ++t, characterId, JSON.stringify([content]));
}
const chat = () => db.query("SELECT * FROM chats WHERE id = ?").get(CH) as any;
const entries = () => db.query("SELECT * FROM chronicle WHERE chat_id = ?").all(CH) as any[];
const where = (): Record<string, string> => { const w = presenceOf(chat(), entries()); return { [J]: w(J), [A]: w(A), [B]: w(B) }; };
const next = () => nextSpeaker(chat(), undefined, () => 0)?.name;
const prompt = async (speaker = "") => JSON.stringify(await (await post(`/api/chats/${CH}/inspect`, { mode: "reply", guide: "", content: "", speaker })).json()).replace(/\\n/g, "\n");
const section = (text: string, head: string) => (text.split(head)[1] ?? "").split(/\n\n|\n# /)[0];
const ESTABLISHED = { [J]: "away", [A]: "here", [B]: "unknown" };

for (const mode of ["story", "tabletop"] as const) describe(`${mode} mode`, () => {
  test("one state: Arys here, Jaime confirmed elsewhere, Brienne unknown — and the same after switching modes", () => {
    seed(mode);
    expect(where()).toEqual(ESTABLISHED);
    setSettings({ mode: mode === "story" ? "tabletop" : "story" });
    expect(where()).toEqual(ESTABLISHED);
  });

  test("the reply's lists and the turn order agree with it", async () => {
    seed(mode);
    const p = await prompt("g");
    const also = section(p, "# Also in the scene");
    expect(also).toContain(`**${A}**`);
    expect(also).not.toContain(J);
    expect(also).not.toContain(B);
    expect(section(p, "not known to be here")).toContain(`**${B}**`);
    // Never a card that is away or unknown, for want of anyone else.
    for (let i = 0; i < 4; i++) expect([J, B]).not.toContain(nextSpeaker(chat(), undefined, () => i / 4)?.name);
  });

  test("aims, gossip, Discretion and recall read the same state", async () => {
    seed(mode);
    for (const [n, aim] of [[J, "win back the Queen's favour"], [A, "keep Yvenna's letter safe"], [B, "find Lady Sansa"]])
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, source, visibility, created_at) VALUES (?, ?, 'agenda', ?, ?, 'offstage', 'private', 2)").run(`g-${n}`, CH, n, aim);
    for (const [n, heard] of [[J, "the Tyrells are raising levies"], [A, "a rider went north with a sealed letter"], [B, "the Hound was seen at the Trident"]]) {
      db.query("INSERT INTO chronicle (id, chat_id, kind, title, source, visibility, created_at, day) VALUES (?, ?, 'event', ?, 'offstage', 'private', 1, 0)").run(`ev-${n}`, CH, heard);
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, data, source, visibility, created_at, day) VALUES (?, ?, 'gossip', '', '', ?, 'offstage', 'private', 2, 0)").run(`gj-${n}`, CH, JSON.stringify({ of: `ev-${n}`, juice: 3 }));
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, data, source, visibility, created_at, day) VALUES (?, ?, 'knows', ?, ?, ?, 'offstage', 'private', 3, 0)")
        .run(`k-${n}`, CH, n, heard, JSON.stringify({ of: `ev-${n}`, source: "told", from: "a carter", distortion: 0, blames: "", spreads: true, day: 0, by: ["a carter"], at: "King's Landing" }));
    }
    for (const n of [J, A, B]) await post(`/api/chats/${CH}/offstage/trait`, { who: n, candour: "guarded" });
    for (const [n, i] of [[J, 1], [A, 2]] as const) for (const k of [1, 2])
      db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, subject, object, amount, title, source, visibility, created_at) VALUES (?, ?, 'rDoor', 'bond', ?, 'Yvenna Hightower', 5, ?, 'steward', 'table', ?)")
        .run(`b-${i}-${k}`, CH, n, k === 1 ? "sworn to her" : "trusts her more", 10 + i * 2 + k);
    const p = await prompt("g");
    // Story: the Gamekeeper is a card of its own, played here, and named as speaking; at the table it narrates.
    expect(p).toContain(mode === "story" ? "What drives The Gamekeeper, who is speaking now, and the people in the scene" : "What drives the people in the scene");
    const drives = section(p, "What drives");
    expect(drives).toContain("keep Yvenna's letter safe");
    expect(drives).not.toContain("Queen's favour");
    expect(drives).not.toContain("Lady Sansa");
    expect(p).toContain("a rider went north with a sealed letter");
    expect(p).not.toContain("raising levies");
    expect(p).not.toContain("the Hound was seen");
    const freely = section(p, "How freely some of the people here share");
    expect(freely).toContain(A);
    expect(freely).not.toContain(J);
    expect(freely).not.toContain(B);
    const feel = section(p, "How the people here feel about each other");
    expect(feel).toContain(A);
    expect(feel).not.toContain(J);
  });

  test("what is witnessed, and who makes something of it privately (D-0031 kept)", async () => {
    seed(mode);
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at) VALUES ('e1', ?, 'rDoor', 'event', 'Arys bars the taproom door', 'steward', 'table', 50), ('e2', ?, 'rDoor', 'event', 'Jaime throws dice at the gate', 'steward', 'table', 51)").run(CH, CH);
    witnessScene(chat(), entries().filter((e) => e.id === "e1" || e.id === "e2"), { gossip_level: "court" });
    const holders = (db.query("SELECT subject FROM chronicle WHERE chat_id = ? AND kind = 'knows'").all(CH) as any[]).map((r) => r.subject);
    expect(holders).toContain(A);     // did it, and is here
    expect(holders).not.toContain(J); // did it, but is not here: no one in the scene saw him
    setSettings({ scene_takes: "1" });
    takesAnswer = `TAKE | ${A} | The door holds; good.`;
    await sceneTakes(CH);
    const asked = JSON.stringify(sent.filter((b) => JSON.stringify(b.messages).includes("privately makes of what just happened")).at(-1)?.messages ?? "");
    expect(asked).toContain(A);
    expect(asked).not.toContain("A knight of Tarth");
    expect(asked).not.toContain("Lord Commander, one-handed");
  });

  test("the Offstage may move only someone confirmed elsewhere — not those here, not a member whose whereabouts are unknown", async () => {
    seed(mode, { offstage_level: "balanced" });
    await post(`/api/chats/${CH}/offstage/run`, {});
    const decided = sent.map((b) => JSON.stringify(b.messages)).filter((m) => m.includes("You are deciding for:")).map((m) => /deciding for: ([^.\\]+)/.exec(m)?.[1] ?? "");
    expect(decided.some((d) => d.startsWith(J))).toBe(true);
    expect(decided.some((d) => d.startsWith(A) || d.startsWith(B))).toBe(false);
  });

  test("ordinary conversation needs neither the Steward nor the Offstage: with both off, the state is the same", async () => {
    seed(mode);
    await stewardTurn(CH);
    await offstageTurn(CH);
    expect(sent.filter((b) => !b.stream)).toEqual([]);
    expect(where()).toEqual(ESTABLISHED);
  });

  test("the Steward on: its assessment supersedes what was inferred; whoever it leaves out keeps their state", async () => {
    seed(mode, { steward_on: "1", steward_every: "1" });
    reply(null, "The narrator", "Brienne of Tarth ducks under the lintel and shakes the rain from her cloak.", "rB");
    stewardAnswer = [`WHO | ${B} | here | "Brienne of Tarth ducks under the lintel"`, `WHO | ${A} | unsure`].join("\n");
    await stewardTurn(CH);
    const asked = JSON.stringify(sent.find((b) => JSON.stringify(b.messages).includes("You keep the records"))?.messages ?? "");
    expect(asked).toContain("WHO for each of these");
    // At the table the founding card is asked about as the character it also is, with narrating set apart (D-0038).
    expect(asked).toMatch(/WHO for each of these[^.]*The Gamekeeper/);
    if (mode === "tabletop") expect(asked).toContain("The Gamekeeper also narrates this story");
    else expect(asked).not.toContain("also narrates");
    // Brienne in; Arys back to unknown (not away); Jaime, left out of it, still elsewhere.
    expect(where()).toEqual({ [J]: "away", [A]: "unknown", [B]: "here" });
    const row = entries().find((e) => e.kind === "presence");
    expect(JSON.parse(row.data)).toMatchObject({ here: [B], unsure: [A], complete: false });
  });

  test("the Offstage on: its reading corrects an inference, at the message it read", async () => {
    seed(mode, { offstage_level: "balanced" });
    presenceAnswer = `AWAY | ${A} | the stables\nHERE | ${B}`;
    await post(`/api/chats/${CH}/offstage/run`, {});
    expect(where()).toEqual({ [J]: "away", [A]: "away", [B]: "here" });
    // Off, nothing is read and nothing changes.
    seed(mode);
    presenceAnswer = `AWAY | ${A} | the stables`;
    await offstageTurn(CH);
    expect(where()).toEqual(ESTABLISHED);
  });

  test("remote communication, letters and possessives establish nothing; a silent companion stays", async () => {
    seed(mode);
    for (const line of [
      "*She writes to Brienne at Tarth, and seals it.*",
      "*She calls up the stairs:* \"Jaime! Are the horses fed?\"",
      "*She reads Brienne's letter by the fire.*",
      "*She leaves Arys a coin for the stableboy.*",
      "*She slips out without Jaime noticing.*",
    ]) player(line);
    // Arys has said nothing since he took the door, and is still here.
    expect(where()).toEqual(ESTABLISHED);
  });
});

describe("the table's own rules (Tabletop)", () => {
  test("a card spoken to keeps its turn, and a follow-up stays with them, as in a story", () => {
    for (const mode of ["story", "tabletop"] as const) {
      seed(mode);
      player("\"Arys, the door.\"");
      expect(next()).toBe(A);
      seed(mode);
      player("\"Arys, what news from the road?\"");
      reply("a", A, "None good, my lady.");
      player("*She frowns.* \"How bad?\"");
      expect(next()).toBe(A);
    }
  });

  test("someone with no card is the narrator's: the storyteller in a story, the founding card at the table", () => {
    seed("story");
    player("*She asks the innkeeper for a room.*");
    expect(next()).toBe("The narrator");
    seed("tabletop");
    player("*She asks the innkeeper for a room.*");
    expect(next()).toBe(G);
  });

  test("with no card present, no absent card is chosen: the narrator answers", () => {
    for (const mode of ["story", "tabletop"] as const) {
      seed(mode);
      player("*Yvenna steps upstairs to her room alone.*");
      expect(where()[A]).toBe("away");
      for (let i = 0; i < 4; i++) {
        const who = nextSpeaker(chat(), undefined, () => i / 4)?.name;
        expect(who).toBe(mode === "story" ? "The narrator" : G);
      }
    }
  });

  test("the founding card narrating is not that character in the room", () => {
    seed("tabletop");
    reply("g", G, "The fire gutters; the innkeeper sets down two cups.");
    expect(presenceOf(chat(), entries())(G)).toBe("unknown");
    // In a story, the same card speaking is that character, there.
    setSettings({ mode: "story" });
    expect(presenceOf(chat(), entries())(G)).toBe("here");
  });
});

describe("one walk per reading of the world", () => {
  test("asked again with the same entries, the walk is kept — and dropped the moment anything it reads changes", () => {
    seed("story");
    const list = entries();
    const first = presenceOf(chat(), list);
    expect(presenceOf(chat(), list)).toBe(first);
    // A new message, with the same entries: read again.
    player("*Yvenna leaves Arys downstairs and goes up alone.*");
    expect(presenceOf(chat(), list)(A)).toBe("away");
    // The place moved by hand, the mode switched, a member muted: each read again.
    const before = presenceOf(chat(), list);
    db.query("UPDATE chats SET location = 'the hayloft' WHERE id = ?").run(CH);
    expect(presenceOf(chat(), list)).not.toBe(before);
    const again = presenceOf(chat(), list);
    setSettings({ mode: "tabletop" });
    expect(presenceOf(chat(), list)).not.toBe(again);
    db.query("UPDATE chat_members SET muted = 1 WHERE id = 'x1'").run();
    expect(presenceOf(chat(), list)(J)).toBe("away");
  });
});
