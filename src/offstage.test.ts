/**
 * The Living World: people decide offstage from inside their own heads, and
 * the narrator learns only what became true and what could be noticed —
 * never who did it, never why, never a plan.
 *
 *   bun test src/offstage.test.ts
 */

import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";

import { daysIn, identityOf, names, pressureOf, readDecision, resolve, rule, saysNothing, traceOf } from "./offstage";
import { db, setSettings, wipe } from "./test-support";

const { app, offstageTurn, forgetPresence, unnamed, factInTransit } = await import("./index");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => app.fetch(new Request(`http://home.test${path}`, init), HOME);
const send = (path: string, method: string, body?: unknown) =>
  ask(path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });

let sent: any[] = [];
let answers: string[] = [];
let story = "The court is quiet.";
let presenceAnswer = "";
beforeEach(() => {
  sent = [];
  answers = [];
  presenceAnswer = "";
  globalThis.fetch = (async (_u: any, init: any) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    // A story reply streams; the Offstage and the Steward ask without streaming.
    if (body.stream) {
      const enc = new TextEncoder();
      return new Response(new ReadableStream({ start(c) {
        c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: story } }] })}\n\n`));
        c.enqueue(enc.encode("data: [DONE]\n\n")); c.close();
      } }), { headers: { "content-type": "text/event-stream" } });
    }
    // "Who is in the scene?" is its own question, answered from `presence` — and with nothing, by default,
    // so the rule stands in and the scripted decisions go to the people deciding.
    if (JSON.stringify(body.messages).includes("say who is physically there") || String(body.messages?.[0]?.content ?? "").includes("For each person in the list")) {
      return Response.json({ choices: [{ message: { content: presenceAnswer } }] });
    }
    return Response.json({ choices: [{ message: { content: answers.shift() ?? "CHOOSE | NOTHING | a quiet day\nACT | reads in the garden | easy | none" } }] });
  }) as any;
});
afterEach(() => { globalThis.fetch = realFetch; });

const CERSEI_PLOTS = [
  "WANT | to stop the Hightower wedding | losing Jaime to that girl",
  "CONSIDER | poison her | if traced, Jaime's fury and my head",
  "CONSIDER | have the septa spread word of her Targaryen blood | it could be traced to me, but slowly",
  "CHOOSE | the septa | quiet, deniable, and slow enough to stop",
  "ACT | Cersei pays Yvenna's septa to whisper to the High Septon about Targaryen blood | easy | social",
  "SEEN | Yvenna's septa seems nervous and avoids her eyes",
  "FACT | the High Septon has heard a rumour about Hightower blood",
].join("\n");

function seed() {
  wipe();
  forgetPresence();
  setSettings({ mode: "story", provider: "openrouter", key_openrouter: "sk", model: "story/model", steward_on: "0",
    offstage_level: "balanced", offstage_protection: "fair", offstage_per_day: "2" });
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('c', 'Cersei Lannister', 'Queen. Proud, jealous, careful of her own neck.', 1)").run();
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('j', 'Jaime Lannister', 1)").run();
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, persona_id) VALUES ('ch', 'j', 'The Hand', 1, 1, 'y')").run();
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m1', 'ch', 'assistant', 'Jaime Lannister', 'The court gathered.', 2)").run();
}
/** Who a reading of the scene found present (A17) — as a Steward's WHO lines leave it; membership alone does not. */
const present = (...here: string[]) => db.query("INSERT INTO chronicle (id, chat_id, kind, source, visibility, data, created_at) VALUES (?, 'ch', 'presence', 'steward', 'private', ?, 1)")
  .run(`pr${Math.random()}`, JSON.stringify({ here }));
const ledger = async () => (await ask("/api/chats/ch/offstage")).json();
const narrator = async () => {
  const r = await (await send("/api/chats/ch/inspect", "POST", {})).json();
  return JSON.stringify(r.sections);
};
/** The latest request that asked someone to decide — not the reading of the cast's wants after it. */
const decided = () => sent.filter((b) => JSON.stringify(b.messages).includes("You are deciding for:")).at(-1);
const goal = (who: string, g: string, why = "") => send("/api/chats/ch/offstage/goal", "POST", { who, goal: g, why });

describe("the rules, in code", () => {
  const base = { who: "Cersei Lannister", player: "Yvenna Hightower", protection: "fair" as const, goals: [{ id: "g", who: "Cersei Lannister", goal: "stop the wedding", why: "" }] };

  test("what could be seen, or what became true, never names who did it", () => {
    const r = rule(readDecision("CHOOSE | it | x\nACT | sends a letter | easy | none\nSEEN | Cersei's maid hurries out\nFACT | a letter left the Red Keep"), base);
    expect(r.seen).toBe("");
    expect(r.fact).toBe("a letter left the Red Keep");
    expect(names("the Queen's maid", "Cersei Lannister")).toBe(false);
    expect(names("Lannister guards", "Cersei Lannister")).toBe(true);
  });

  test("pointing at them without a name is caught too: title, house, the factions they are in", () => {
    const id = identityOf("Cersei Lannister", "Queen. Proud, jealous, careful of her own neck.", ["The Lannister Crown", "The Kingsguard"]);
    const leak = (line: string) => rule(readDecision(`CHOOSE | it | x\nACT | has the contract taken | uncertain | none\nFACT | ${line}`), { ...base, identity: id }).fact;
    expect(leak("The queen's personal handmaiden was seen leaving with the contract")).toBe("");
    expect(leak("A Lannister cloak-pin was found by the chest")).toBe("");
    expect(leak("A man in a Kingsguard cloak was seen near the study")).toBe("");
    expect(leak("The marriage contract is missing")).toBe("The marriage contract is missing");
  });

  test("whether it left a trace is its own roll: success can be seen, failure can go unnoticed, easy leaves nothing", () => {
    const at = (n: number) => () => (n - 1) / 20;
    expect(traceOf("uncertain", true, at(5))).toEqual({ left: true, roll: 5, dc: 6 });
    expect(traceOf("uncertain", true, at(6)).left).toBe(false);
    expect(traceOf("uncertain", false, at(12)).left).toBe(true);
    expect(traceOf("uncertain", false, at(13)).left).toBe(false);
    expect(traceOf("hard", true, at(8)).left).toBe(true);
    expect(traceOf("hard", false, at(15)).left).toBe(true);
    expect(traceOf("easy", false, at(1))).toEqual({ left: false, roll: null, dc: 0 });
  });

  test("the one deliberate clue: only from something that could go wrong", () => {
    const d = readDecision("CHOOSE | it | x\nACT | bribes the steward for the contract | uncertain | none\nFACT | the contract is missing\nCLUE | a Lannister cloak-pin by the chest");
    expect(rule(d, base).clue).toBe("a Lannister cloak-pin by the chest");
    const easy = readDecision("CHOOSE | it | x\nACT | writes to her uncle | easy | none\nCLUE | a letter with her seal");
    expect(rule(easy, base).clue).toBe("");
  });

  test("a thread's name is public the day it comes out: one that points to them is refused", () => {
    const id = identityOf("Cersei Lannister", "Queen.", []);
    const d = readDecision(["CHOOSE | it | x", "ACT | has the septa whisper | uncertain | social",
      "THREAD | open | Cersei's Plot Against Yvenna | the septa is paid", "THREAD | open | The Queen's Scheme | x",
      "THREAD | complicate | The Hightower Wedding | the septa's tale reaches the Faith", "THREAD | open | Whispers at Court | a rumour of Targaryen blood"].join("\n"));
    expect(d.threads.length).toBe(4);
    const r = rule(d, { ...base, identity: id });
    // Two at most, and never the ones that name her.
    expect(r.threads).toEqual([{ move: "complicate", name: "The Hightower Wedding", note: "the septa's tale reaches the Faith" },
      { move: "open", name: "Whispers at Court", note: "a rumour of Targaryen blood" }]);
    expect(rule(readDecision("CHOOSE | it | x\nACT | rests | easy | none\nTHREAD | open | Whispers at Court | x"), base).threads.length).toBe(1);
    expect(rule(readDecision("CHOOSE | NOTHING | x\nACT | rests | easy | none\nTHREAD | open | Whispers at Court | x"), base).threads).toEqual([]);
  });

  test("harm to the player's body: fair makes it a scene, sheltered forbids it, grim allows all but the grave", () => {
    const d = readDecision("CHOOSE | it | x\nACT | has Yvenna Hightower pushed down the stairs | uncertain | physical\nFACT | Yvenna is hurt");
    expect(rule(d, base)).toMatchObject({ kind: "act", threat: true, fact: "" });
    expect(rule(d, { ...base, protection: "sheltered" }).kind).toBe("dropped");
    expect(rule(d, { ...base, protection: "grim" }).threat).toBe(false);
    const grave = readDecision("CHOOSE | it | x\nACT | poisons Yvenna Hightower's wine | hard | grave");
    expect(rule(grave, { ...base, protection: "grim" }).threat).toBe(true);
  });

  test("never acts for the player's character", () => {
    expect(rule(readDecision("CHOOSE | it | x\nACT | Yvenna confesses everything to Jaime | easy | social"), base).kind).toBe("dropped");
  });

  test("doing nothing is a day, with nothing to see; giving up names the goal", () => {
    const quiet = rule(readDecision("CHOOSE | NOTHING | tired\nACT | sleeps late | easy | none\nSEEN | the queen's door stays shut"), base);
    expect(quiet).toMatchObject({ kind: "nothing", seen: "", fact: "" });
    const quit = rule(readDecision("CHOOSE | ABANDON | the wedding is not worth losing Jaime over\nGOAL | win Jaime back | he is all she has"), base);
    expect(quit).toMatchObject({ kind: "abandon", abandons: "g", goal: { goal: "win Jaime back" } });
  });

  test("only the uncertain is rolled", () => {
    expect(resolve("easy", () => 0)).toEqual({ succeeded: true, roll: null, dc: 0 });
    expect(resolve("uncertain", () => 0)).toMatchObject({ succeeded: false, roll: 1, dc: 11 });
    expect(resolve("hard", () => 0.99)).toMatchObject({ succeeded: true, roll: 20, dc: 16 });
  });

  test("pressure, in words, from failure and time", () => {
    expect(pressureOf([{ succeeded: false }, { succeeded: false }], 3)).toContain("failed");
    expect(pressureOf([{ succeeded: true }], 20)).toContain("20 days");
    expect(pressureOf([{ succeeded: true }], 2)).toBe("");
  });
});

describe("a day offstage", () => {
  test("Cersei schemes; the narrator is handed what became true and what could be noticed — and nothing else", async () => {
    seed();
    await goal("Cersei Lannister", "stop Jaime's marriage to Yvenna", "jealousy, and fear of losing him");
    // Her card is linked (by evidence or by hand in the card editor), not merely matched by name (R3).
    db.query("INSERT INTO npcs (id, chat_id, name, character_id, source, created_at) VALUES ('nc', 'ch', 'Cersei Lannister', 'c', 'user', 1)").run();
    answers = [CERSEI_PLOTS];
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r).toMatchObject({ acted: 1, threats: 0 });

    // She decided from her own head: her card and goal were there; the player's private notes were not.
    const asked = JSON.stringify(decided());
    expect(asked).toContain("You are deciding for: Cersei Lannister");
    expect(asked).toContain("Proud, jealous, careful of her own neck");
    expect(asked).toContain("stop Jaime's marriage to Yvenna");

    const told = await narrator();
    expect(told).toContain("the High Septon has heard a rumour about Hightower blood");
    expect(told).toContain("Yvenna's septa seems nervous and avoids her eyes");
    expect(told).toContain("Never decide that they noticed");
    for (const secret of ["pays Yvenna's septa", "stop Jaime's marriage", "jealousy", "losing Jaime", "Cersei Lannister pays"]) {
      expect(told).not.toContain(secret);
    }
    // Not in Story World's ordinary pages, not at a guest's table: only the sealed ledger has it.
    const world = JSON.stringify(await (await ask("/api/chats/ch/chronicle")).json());
    expect(world).not.toContain("pays Yvenna's septa");
    expect(world).not.toContain("High Septon");
    const l = await ledger();
    expect(l.actions[0]).toMatchObject({ who: "Cersei Lannister", outcome: "succeeded", roll: null });
    expect(l.goals[0]).toMatchObject({ who: "Cersei Lannister", status: "active" });
  });

  test("what a day offstage spent is kept on its run, every call of it, and a story reply is not counted there (A15 item 7)", async () => {
    seed();
    await goal("Cersei Lannister", "stop Jaime's marriage to Yvenna", "jealousy, and fear of losing him");
    db.query("INSERT INTO npcs (id, chat_id, name, character_id, source, created_at) VALUES ('nc', 'ch', 'Cersei Lannister', 'c', 'user', 1)").run();
    answers = [CERSEI_PLOTS];
    const inner = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async (u: any, init: any) => {
      const r = await (inner as any)(u, init);
      if (JSON.parse(init.body).stream) return r;
      calls++;
      return Response.json({ ...(await r.json()), usage: { completion_tokens: 10, prompt_tokens: 100 } });
    }) as any;
    await send("/api/chats/ch/offstage/run", "POST");
    expect(calls).toBeGreaterThan(1);
    const l = await (await ask("/api/chats/ch/offstage")).json();
    expect(l.runs[0]).toMatchObject({ tokens: 10 * calls, read_tokens: 100 * calls });
  });

  test("the narrator is handed the attempt, never who is behind it", async () => {
    seed();
    await goal("Cersei Lannister", "be rid of Yvenna");
    answers = ["CHOOSE | it | desperate\nACT | Queen Cersei sends a hired knife to cut Yvenna Hightower's throat | hard | grave"];
    await send("/api/chats/ch/offstage/run", "POST");
    const told = await narrator();
    expect(told).toContain("Someone sends a hired knife to cut Yvenna Hightower's throat");
    expect(told).not.toContain("Cersei");
    // The ledger, the author's, still says whose it was.
    expect((await ledger()).actions[0].who).toBe("Cersei Lannister");
  });

  test("who is behind it is gone in every way the line could say it: surname, title, byname, a bare \"She\"", () => {
    const card = 'Jaime, known as the Kingslayer, is the Lord Commander. Some call him "Goldenhand".';
    const cases: [string, string, string, string][] = [
      ["Baelish's men bribe the gold cloaks.", "Petyr Baelish", "", "Someone's men bribe the gold cloaks."],
      ["Lord Baelish whispers to Cersei.", "Petyr Baelish", "", "Someone whispers to Cersei."],
      ["When Baelish's coin reaches the gold cloaks, they move.", "Petyr Baelish", "", "When someone's coin reaches the gold cloaks, they move."],
      ["The Kingslayer rides to the inn with Lannister guards.", "Jaime Lannister", card, "Someone rides to the inn with someone's guards."],
      ["Goldenhand bribes a septon.", "Jaime Lannister", card, "Someone bribes a septon."],
      ["She summons Joffrey to her solar.", "Cersei Lannister", "", "Someone summons Joffrey to her solar."],
      ["Brienne of Tarth rides for the inn.", "Brienne of Tarth", "", "Someone rides for the inn."],
      // Somebody else's name stays theirs, a house after "a" is a house, and a longer word is a different word.
      ["Arya Stark poisons Sansa Stark.", "Arya Stark", "", "Someone poisons Sansa Stark."],
      ["A Lannister man carries Cersei's letter to Tyrion Lannister.", "Cersei Lannister", "", "A Lannister man carries someone's letter to Tyrion Lannister."],
      ["Jaimeson laughs at Jaime.", "Jaime Lannister", "", "Jaimeson laughs at someone."],
    ];
    for (const [text, who, c, want] of cases) expect(unnamed(text, who, c)).toBe(want);
  });

  test("by default a threat simply arrives: in the next reply, as a scene, with no question first", async () => {
    seed();
    await goal("Cersei Lannister", "be rid of Yvenna");
    answers = ["CHOOSE | it | desperate\nACT | sends a man to push Yvenna Hightower from the walls | uncertain | grave\nFACT | Yvenna is dead"];
    expect((await (await send("/api/chats/ch/offstage/run", "POST")).json()).threats).toBe(1);
    const state = await (await ask("/api/chats/ch/chronicle")).json();
    expect(state.proposals).toEqual([]);
    const told = await narrator();
    expect(told).toContain("Bring this into the story now");
    expect(told).toContain("do not decide whether it succeeds");
    expect(told).not.toContain("Yvenna is dead");
  });

  test("news let go by in ten takes of one reply has missed one chance, not ten — and a take swiped away gives its chance back", async () => {
    seed();
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, source, visibility, created_at, data) VALUES ('n1', 'ch', 'm1', 'news',
      'the river houses owe the Crown new levies', 'a rider', 'offstage', 'private', 10, '{"due":0,"state":"travelling","tries":0,"first":true,"mode":"word"}')`).run();
    story = "The rain fell on the road and nobody spoke.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We ride." })).text();
    const reply = (db.query("SELECT id FROM messages WHERE chat_id = 'ch' AND role = 'assistant' ORDER BY created_at DESC LIMIT 1").get() as any).id;
    for (let i = 0; i < 9; i++) await (await send("/api/chats/ch/generate", "POST", { mode: "swipe" })).text();
    const d = () => JSON.parse((db.query("SELECT data FROM chronicle WHERE id = 'n1'").get() as any).data);
    expect(d().state).toBe("travelling");
    expect(d().tries).toBe(1);
    await send(`/api/messages/${reply}`, "DELETE");
    expect(d().tries).toBe(0);
  });

  test("someone named in what happened, who was not there, does not know it; someone who was there does", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, source, visibility, created_at) VALUES
      ('e1', 'ch', 'm1', 'event', 'Yvenna plans to poison Cersei at the feast', 'With Yvenna Hightower, Jaime Lannister.', 'steward', 'table', 5),
      ('e2', 'ch', 'm1', 'event', 'The council meets about the levies', 'With Cersei Lannister, Jaime Lannister.', 'steward', 'table', 6)`).run();
    await send("/api/chats/ch/offstage/run", "POST");
    const told = JSON.stringify(decided().messages);
    expect(told).not.toContain("plans to poison Cersei");
    expect(told).toContain("The council meets about the levies");
  });

  test("words written for the player to send play no threat and bring in no news: they are a draft, saved nowhere", async () => {
    seed();
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at) VALUES ('t1', 'ch', 'm1', 'threat', 'Someone sends a knife', 'offstage', 'private', 10)").run();
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, source, visibility, created_at, data) VALUES ('n1', 'ch', 'm1', 'news',
      'the river houses owe the Crown new levies', 'a rider', 'offstage', 'private', 11, '{"due":0,"state":"travelling","tries":0,"first":true,"mode":"word"}')`).run();
    story = "I tell them the river houses owe the Crown new levies, and I watch the knife.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "impersonate" })).text();
    expect(await narrator()).toContain("Someone sends a knife");
    const d = JSON.parse((db.query("SELECT data FROM chronicle WHERE id = 'n1'").get() as any).data);
    expect(d.state).toBe("travelling");
    expect(d.tries ?? 0).toBe(0);
  });

  test("news a continued reply brings in is that reply's: swiped away, it is on its way again", async () => {
    seed();
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, source, visibility, created_at, data) VALUES ('n1', 'ch', NULL, 'news',
      'the river houses owe the Crown new levies', 'a rider', 'offstage', 'private', 11, '{"due":0,"state":"travelling","tries":0,"first":true,"mode":"word"}')`).run();
    story = "A rider came: the river houses owe the Crown new levies, he said.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "continue" })).text();
    const d = () => JSON.parse((db.query("SELECT data FROM chronicle WHERE id = 'n1'").get() as any).data);
    expect(d().state).toBe("arrived");
    expect(d().by).toBe("m1");
    await send("/api/messages/m1", "PUT", { content: "The court gathered." });
    expect(d().state).toBe("travelling");
  });

  test("continuing one reply three times is one chance let go by, not three", async () => {
    seed();
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, source, visibility, created_at, data) VALUES ('n1', 'ch', NULL, 'news',
      'the river houses owe the Crown new levies', 'a rider', 'offstage', 'private', 11, '{"due":0,"state":"travelling","tries":0,"first":true,"mode":"word"}')`).run();
    story = "The rain fell on the road and nobody spoke.";
    for (let i = 0; i < 3; i++) await (await send("/api/chats/ch/generate", "POST", { mode: "continue" })).text();
    expect(JSON.parse((db.query("SELECT data FROM chronicle WHERE id = 'n1'").get() as any).data).tries).toBe(1);
  });

  test("a typo fixed in the take that played a threat: it has come, and the next take is not handed it again", async () => {
    seed();
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at) VALUES ('t1', 'ch', 'm1', 'threat', 'Someone sends a knife', 'offstage', 'private', 10)").run();
    story = "A knife flashed in the drak.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We walk the walls." })).text();
    const reply = (db.query("SELECT id FROM messages WHERE chat_id = 'ch' AND role = 'assistant' ORDER BY created_at DESC LIMIT 1").get() as any).id;
    await send(`/api/messages/${reply}`, "PUT", { content: "A knife flashed in the dark." });
    expect(await narrator()).not.toContain("Someone sends a knife");
    story = "The court is quiet.";
  });

  test("and the take that played it rewritten from top to bottom: still played — only a swipe is another take", async () => {
    seed();
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at) VALUES ('t1', 'ch', 'm1', 'threat', 'Someone sends a knife', 'offstage', 'private', 10)").run();
    story = "A knife flashed in the dark.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We walk the walls." })).text();
    const reply = (db.query("SELECT id FROM messages WHERE chat_id = 'ch' AND role = 'assistant' ORDER BY created_at DESC LIMIT 1").get() as any).id;
    await send(`/api/messages/${reply}`, "PUT", { content: "On the walls a man in grey came out of the dark with a blade, and Jaime caught his wrist an inch from her ribs." });
    expect(await narrator()).not.toContain("Someone sends a knife");
    story = "The court is quiet.";
  });

  test("two threats waiting: the reply plays the first, and the second waits for the next — neither is lost", async () => {
    seed();
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at) VALUES ('t1', 'ch', 'm1', 'threat', 'Someone sends a knife', 'offstage', 'private', 10)").run();
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at) VALUES ('t2', 'ch', 'm1', 'threat', 'Someone poisons the wine', 'offstage', 'private', 11)").run();
    expect(await narrator()).toContain("Someone sends a knife");
    story = "A knife flashed in the dark.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We walk the walls." })).text();
    const told = await narrator();
    expect(told).toContain("Someone poisons the wine");
    expect(told).not.toContain("Someone sends a knife");
  });

  test("a threat played in a take that is swiped away has not come: the next take is handed it again", async () => {
    seed();
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at) VALUES ('t1', 'ch', 'm1', 'threat', 'Someone sends a knife', 'offstage', 'private', 10)").run();
    story = "A knife flashed in the dark.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We walk the walls." })).text();
    expect(await narrator()).not.toContain("Someone sends a knife");
    story = "The night passed quietly.";
    // The swipe is handed it, and plays it; so asked before the swipe is saved, the narrator is told it again.
    const told = await (await send("/api/chats/ch/generate", "POST", { mode: "swipe" })).text();
    expect(told).toContain("night passed quietly");
    expect(sent.filter((b) => b.stream).at(-1).messages.map((m: any) => m.content).join("\n")).toContain("Someone sends a knife");
  });

  test("one already waiting from when asking was on comes in too, once asking is turned off — and is gone after its reply", async () => {
    seed();
    setSettings({ offstage_threat_ask: "1" });
    await goal("Cersei Lannister", "be rid of Yvenna");
    answers = ["CHOOSE | it | desperate\nACT | sends a man to push Yvenna Hightower from the walls | uncertain | grave"];
    await send("/api/chats/ch/offstage/run", "POST");
    expect(await narrator()).not.toContain("Bring this into the story now");
    setSettings({ offstage_threat_ask: "0" });
    expect((await (await ask("/api/chats/ch/chronicle")).json()).proposals).toEqual([]);
    expect(await narrator()).toContain("Bring this into the story now");
    story = "A shadow moved on the walls.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We walk the walls." })).text();
    expect(await narrator()).not.toContain("Bring this into the story now");
  });

  test("asked first, if the author wants: a threat is a question, then a scene for one reply, never an outcome", async () => {
    seed();
    setSettings({ offstage_threat_ask: "1" });
    await goal("Cersei Lannister", "be rid of Yvenna");
    answers = ["CHOOSE | it | desperate\nACT | sends a man to push Yvenna Hightower from the walls | uncertain | grave\nFACT | Yvenna is dead"];
    expect((await (await send("/api/chats/ch/offstage/run", "POST")).json()).threats).toBe(1);
    let state = await (await ask("/api/chats/ch/chronicle")).json();
    const q = state.proposals.find((p: any) => p.kind === "threat");
    expect(q.title).toBe("");
    expect(JSON.stringify(state)).not.toContain("push Yvenna");
    expect(await narrator()).not.toContain("push Yvenna");
    expect(await narrator()).not.toContain("Yvenna is dead");

    await send(`/api/chronicle/${q.id}/accept`, "POST");
    expect(await narrator()).toContain("do not decide whether it succeeds");
    expect(await narrator()).toContain("push Yvenna Hightower from the walls");
    // One reply later it has had its scene.
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "I walk the walls." })).text();
    expect(await narrator()).not.toContain("push Yvenna");
  });

  test("once a story day, after a reply — not per message, and not the first time it is switched on", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    await offstageTurn("ch");
    expect((await ledger()).actions).toEqual([]);
    await send("/api/chats/ch/chronicle", "POST", { kind: "time", text: "1 day" });
    answers = [CERSEI_PLOTS];
    await offstageTurn("ch");
    await offstageTurn("ch");
    expect((await ledger()).actions).toHaveLength(1);
  });

  test("off is off, and giving up a goal ends it", async () => {
    seed();
    setSettings({ offstage_level: "off" });
    await goal("Cersei Lannister", "stop the wedding");
    await send("/api/chats/ch/chronicle", "POST", { kind: "time", text: "1 day" });
    await offstageTurn("ch");
    await send("/api/chats/ch/chronicle", "POST", { kind: "time", text: "1 day" });
    await offstageTurn("ch");
    expect((await ledger()).actions).toEqual([]);

    answers = ["CHOOSE | ABANDON | the wedding is not worth losing Jaime\nACT | lets the matter rest | easy | none"];
    await send("/api/chats/ch/offstage/run", "POST");
    expect((await ledger()).goals[0].status).toBe("abandoned");
    // A goal given up does not make her no one: she is still at court, and asked what she wants instead.
    await send("/api/chats/ch/offstage/run", "POST");
    expect(JSON.stringify(decided())).toContain("What they were after is over: stop the wedding — they gave it up");
  });

  test("whether it worked and whether it was seen are rolled apart", async () => {
    const plan = "CHOOSE | it | x\nACT | bribes the maester's boy for the marriage contract | uncertain | none\nSEEN | the maester's boy has new boots\nFACT | the marriage contract is missing\nCLUE | a Lannister cloak-pin under the maester's table";
    const roll = Math.random;
    try {
      const rolls = (...r: number[]) => { const q = [...r]; Math.random = () => q.shift() ?? 0.5; };
      const day = async (...r: number[]) => {
        seed();
        await goal("Cersei Lannister", "get the marriage contract");
        rolls(...r);
        answers = [plan];
        await send("/api/chats/ch/offstage/run", "POST");
        return narrator();
      };
      // Botched and caught: the boy took the gold to the steward, and her pin is under the table.
      let told = await day(0, 0);
      expect(told).toContain("cloak-pin");
      expect(told).not.toContain("the marriage contract is missing");
      expect(told).toContain("the maester's boy has new boots");
      // Clean: the contract is gone and nothing points anywhere.
      told = await day(0.99, 0.99);
      expect(told).toContain("the marriage contract is missing");
      expect(told).not.toContain("cloak-pin");
      // It worked — and someone saw. The theft stands; the secret may not.
      told = await day(0.99, 0);
      expect(told).toContain("the marriage contract is missing");
      expect(told).toContain("cloak-pin");
      const act = (await ledger()).actions[0];
      expect(act).toMatchObject({ outcome: "succeeded", traced: true, trace_roll: 1, trace_dc: 6 });
      // Botched, but nobody noticed: nothing done, nothing found.
      told = await day(0, 0.99);
      expect(told).not.toContain("the marriage contract is missing");
      expect(told).not.toContain("cloak-pin");
    } finally { Math.random = roll; }
  });

  describe("the reply that started a day, taken back: everything that day made goes with it", () => {
    // Two people act on one turned day: a secret action, a new goal of her own, what could be noticed,
    // what became true — and, from the other, a threat waiting to be let in.
    const DAY = [
      CERSEI_PLOTS + "\nGOAL | turn the High Septon against the match | the Faith outranks a father's word\nTHREAD | open | Whispers at Court | the septa's tale has begun",
      "CHOOSE | it | she must not reach the wedding\nACT | hires a sellsword to waylay Yvenna Hightower on the kingsroad | uncertain | physical",
    ];
    async function dayTurnsOnAReply() {
      seed();
      setSettings({ offstage_level: "dynamic", offstage_threat_ask: "1" });
      db.query("INSERT INTO characters (id, name, created_at) VALUES ('t', 'Tywin Lannister', 1)").run();
      await goal("Cersei Lannister", "stop Jaime's marriage to Yvenna");
      await goal("Tywin Lannister", "a better match for Jaime");
      await offstageTurn("ch"); // the first look only notes the day
      await send("/api/chats/ch/chronicle", "POST", { kind: "time", text: "1 day" });
      answers = [...DAY];
      story = "Morning came grey over the city.";
      await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We wait." })).text();
      await settle(() => ledger().then((l) => l.actions.length === 2));
      const reply = db.query("SELECT id FROM messages WHERE chat_id = 'ch' AND role = 'assistant' ORDER BY created_at DESC LIMIT 1").get() as any;
      // All of it is there, tied to that reply.
      const l = await ledger();
      expect(l.goals.map((g: any) => g.goal)).toContain("turn the High Septon against the match");
      expect(l.threads.map((t: any) => t.title)).toEqual(["Whispers at Court"]);
      expect((await (await ask("/api/chats/ch/chronicle")).json()).proposals.some((p: any) => p.kind === "threat")).toBe(true);
      expect(await narrator()).toContain("High Septon has heard a rumour");
      return reply.id as string;
    }
    async function settle(done: () => Promise<boolean>) {
      for (let i = 0; i < 50 && !(await done()); i++) await new Promise((r) => setTimeout(r, 20));
    }
    async function allGone() {
      const l = await ledger();
      expect(l.actions.filter((a: any) => a.outcome !== "routine")).toEqual([]);
      expect(l.goals.map((g: any) => g.goal).sort()).toEqual(["a better match for Jaime", "stop Jaime's marriage to Yvenna"]);
      expect(l.told).toEqual({ facts: [], hooks: [] });
      expect(l.threads).toEqual([]);
      expect((await (await ask("/api/chats/ch/chronicle")).json()).proposals).toEqual([]);
      const told = await narrator();
      for (const gone of ["High Septon", "septa seems nervous", "sellsword"]) expect(told).not.toContain(gone);
      // Cersei's own memory of it is gone too: what she did is not among what she knows next time.
      answers = ["CHOOSE | NOTHING | x\nACT | rests | easy | none", "CHOOSE | NOTHING | x\nACT | rests | easy | none"];
      await send("/api/chats/ch/offstage/run", "POST");
      expect(JSON.stringify(sent)).not.toContain("How their own recent attempts went:\\n- Cersei pays");
    }

    test("swiped: gone, and the day gets its turn again from the new reply", async () => {
      await dayTurnsOnAReply();
      answers = []; // the new take's day: quiet
      story = "A different morning.";
      await (await send("/api/chats/ch/generate", "POST", { mode: "swipe" })).text();
      await settle(() => ledger().then((l) => l.actions.length >= 2 && l.actions.every((a: any) => a.outcome === "routine")));
      const l = await ledger();
      expect(l.actions.length).toBe(2);
      expect(l.actions.every((a: any) => a.outcome === "routine")).toBe(true);
      await allGone();
    });

    test("rewritten, not swiped: it is the same take, and what that day made stands", async () => {
      const id = await dayTurnsOnAReply();
      await send(`/api/messages/${id}`, "PUT", { content: "Morning came, and nothing else." });
      const l = await ledger();
      expect(l.goals.map((g: any) => g.goal)).toContain("turn the High Septon against the match");
      expect(l.threads.map((t: any) => t.title)).toEqual(["Whispers at Court"]);
      expect(await narrator()).toContain("High Septon has heard a rumour");
    });

    test("a typo fixed in it: nothing is taken back — it is the same take, and the day is not decided again", async () => {
      const id = await dayTurnsOnAReply();
      const runs = (db.query("SELECT COUNT(*) AS n FROM offstage_runs WHERE chat_id = 'ch'").get() as any).n;
      await send(`/api/messages/${id}`, "PUT", { content: "Morning came gray over the city." });
      const l = await ledger();
      expect(l.goals.map((g: any) => g.goal)).toContain("turn the High Septon against the match");
      expect(l.threads.map((t: any) => t.title)).toEqual(["Whispers at Court"]);
      expect((await (await ask("/api/chats/ch/chronicle")).json()).proposals.some((p: any) => p.kind === "threat")).toBe(true);
      expect(await narrator()).toContain("High Septon has heard a rumour");
      await new Promise((r) => setTimeout(r, 100));
      expect((db.query("SELECT COUNT(*) AS n FROM offstage_runs WHERE chat_id = 'ch'").get() as any).n).toBe(runs);
    });

    test("deleted: gone", async () => {
      const id = await dayTurnsOnAReply();
      await send(`/api/messages/${id}`, "DELETE");
      await allGone();
    });
  });

  test("swiping the reply that started a run takes the run back with it", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    answers = [CERSEI_PLOTS];
    await send("/api/chats/ch/offstage/run", "POST");
    expect(await narrator()).toContain("High Septon");
    story = "Another take.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "swipe" })).text();
    expect((await ledger()).actions).toEqual([]);
    expect(await narrator()).not.toContain("High Septon");
  });
});

describe("Story World switched off: plain story, nothing kept, nothing told", () => {
  test("no world block reaches the narrator, the Offstage never runs, the Steward never reads", async () => {
    seed();
    await goal("Cersei Lannister", "stop Jaime's marriage to Yvenna");
    answers = [CERSEI_PLOTS];
    await send("/api/chats/ch/offstage/run", "POST");
    expect(await narrator()).toContain("High Septon");
    setSettings({ story_world: "0", steward_on: "1" });
    expect(await narrator()).not.toContain("High Septon");
    await offstageTurn("ch");
    sent = [];
    story = "Night fell.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We sleep." })).text();
    await new Promise((r) => setTimeout(r, 100));
    // Only the story itself was asked for: no Steward reading, no Offstage day.
    expect(sent.length).toBe(1);
    expect(sent[0].stream).toBe(true);
    // Switched back on, everything kept from before is still there.
    setSettings({ story_world: "1" });
    expect(await narrator()).toContain("High Septon");
  });
});

describe("Threads, moved by the world: hidden until the story shows them", () => {
  const threadsOnPage = async () => (await (await ask("/api/chats/ch/chronicle")).json()).threads;
  const offstageAsked = () => sent.filter((b) => !b.stream).map((b) => JSON.stringify(b.messages)).join("\n");
  const act = (lines: string) => `CHOOSE | it | x\nACT | ${lines}`;

  test("a matter she starts in secret is hers and the ledger's — not the story's, not the Threads page — until it comes out", async () => {
    seed();
    await goal("Cersei Lannister", "stop the Hightower wedding");
    answers = [act("pays Yvenna's septa to whisper to the High Septon | easy | social\nTHREAD | open | Whispers at Court | the septa has been paid")];
    await send("/api/chats/ch/offstage/run", "POST");
    expect(await threadsOnPage()).toEqual([]);
    expect(await narrator()).not.toContain("Whispers at Court");
    const l = await ledger();
    expect(l.threads).toMatchObject([{ title: "Whispers at Court", open: true, hidden: true, notes: [{ by: "Cersei Lannister", move: "open", text: "the septa has been paid" }] }]);
    // It weighs on her the next day — and on nobody else.
    sent = [];
    setSettings({ offstage_level: "dynamic" });
    db.query("INSERT INTO characters (id, name, created_at) VALUES ('o', 'Olenna Tyrell', 1)").run();
    await goal("Olenna Tyrell", "keep the Hightowers in her debt");
    await send("/api/chats/ch/chronicle", "POST", { kind: "time", text: "1 day" });
    answers = [];
    await send("/api/chats/ch/offstage/run", "POST");
    const asked = sent.filter((b) => !b.stream).map((b) => JSON.stringify(b.messages));
    expect(asked.find((m) => m.includes("deciding for: Cersei"))).toContain("Whispers at Court (nobody else knows of it yet) — last: the septa has been paid");
    expect(asked.find((m) => m.includes("deciding for: Olenna"))).not.toContain("Whispers at Court");
    // The story shows it — here, the author naming it on the page, as the Steward does from the story's words: same thread, now in the open.
    await send("/api/chats/ch/chronicle", "POST", { kind: "thread", name: "Whispers at Court" });
    const page = await threadsOnPage();
    expect(page).toMatchObject([{ title: "Whispers at Court", open: true, hidden: false }]);
    // Only its public side: what she did to it stays in the ledger.
    expect(JSON.stringify(page)).not.toContain("septa");
    expect(await narrator()).toContain("Whispers at Court");
    expect(await narrator()).not.toContain("septa has been paid");
  });

  test("a thread the story already has weighs on whoever it touches, and what they do to it stays private", async () => {
    seed();
    await send("/api/chats/ch/chronicle", "POST", { kind: "thread", name: "The Hightower Wedding" });
    await goal("Cersei Lannister", "stop the Hightower wedding");
    answers = [act("delays the wedding silks from Myr | easy | none\nTHREAD | complicate | The Hightower Wedding | the silks will be late")];
    await send("/api/chats/ch/offstage/run", "POST");
    expect(offstageAsked()).toContain("Unresolved matters they are caught up in");
    expect(offstageAsked()).toContain("- The Hightower Wedding");
    const page = await threadsOnPage();
    expect(page).toMatchObject([{ title: "The Hightower Wedding", open: true, notes: [] }]);
    expect((await ledger()).threads).toMatchObject([{ title: "The Hightower Wedding", hidden: false, notes: [{ move: "complicate", text: "the silks will be late" }] }]);
    expect(await narrator()).not.toContain("silks");
  });

  test("checked against the threads there are: the same matter twice is one, a thread that isn't there is not moved", async () => {
    seed();
    await send("/api/chats/ch/chronicle", "POST", { kind: "thread", name: "The Hightower Wedding" });
    await goal("Cersei Lannister", "stop the Hightower wedding");
    answers = [act("writes to Oldtown | easy | none\nTHREAD | open | Hightower Wedding | she wrote to Oldtown\nTHREAD | advance | The Dornish Question | x")];
    await send("/api/chats/ch/offstage/run", "POST");
    const l = await ledger();
    expect(l.threads.map((t: any) => t.title)).toEqual(["The Hightower Wedding"]);
    expect(l.threads[0].notes).toMatchObject([{ move: "advance", text: "she wrote to Oldtown" }]);
    expect(l.actions[0].notes).toContain("moved a thread there is none of: The Dornish Question");
  });

  test("settled offstage: only if it worked, and in the open only in the words of what became true", async () => {
    seed();
    await send("/api/chats/ch/chronicle", "POST", { kind: "thread", name: "The Missing Contract" });
    await goal("Cersei Lannister", "be rid of the contract question");
    const plan = act("has the contract left where the steward will find it | uncertain | none\nFACT | the marriage contract is found in the archive, no one knows how\nTHREAD | settle | The Missing Contract | she put it back");
    const roll = Math.random;
    try {
      Math.random = () => 0; // it fails: nothing settles
      answers = [plan];
      await send("/api/chats/ch/offstage/run", "POST");
      expect((await threadsOnPage())[0].open).toBe(true);
      expect((await ledger()).actions[0].notes).toContain("it failed, so The Missing Contract is not settled");
      seed();
      await send("/api/chats/ch/chronicle", "POST", { kind: "thread", name: "The Missing Contract" });
      await goal("Cersei Lannister", "be rid of the contract question");
      Math.random = () => 0.99; // it works
      answers = [plan];
      await send("/api/chats/ch/offstage/run", "POST");
      const page = await threadsOnPage();
      expect(page).toMatchObject([{ title: "The Missing Contract", open: false }]);
      expect(page[0].notes.map((n: any) => n.text)).toEqual(["the marriage contract is found in the archive, no one knows how"]);
      expect(JSON.stringify(page)).not.toContain("she put it back");
    } finally { Math.random = roll; }
  });
});

describe("Living World, joined up: participants, discretion, the author's plan, and who knows what", () => {
  const act = (lines: string) => `CHOOSE | it | x\nACT | ${lines}`;
  const rows = (kind: string) => db.query("SELECT * FROM chronicle WHERE chat_id = 'ch' AND kind = ? AND undone_at IS NULL").all(kind) as any[];
  const asked = () => sent.filter((b) => !b.stream).map((b) => JSON.stringify(b.messages)).join("\n");

  test("a thread says who it involves, so she sees it whatever it is called — and threads moved together stay tied", async () => {
    seed();
    setSettings({ gossip_level: "off" });
    await send("/api/chats/ch/chronicle", "POST", { kind: "thread", name: "The Northern Alliance", people: ["Cersei Lannister"] });
    await goal("Cersei Lannister", "keep her father's favour");
    answers = [act("writes to the Starks | easy | none\nTHREAD | complicate | The Northern Alliance | a letter to Winterfell\nTHREAD | open | Whispers at Court | the septa is paid")];
    await send("/api/chats/ch/offstage/run", "POST");
    expect(asked()).toContain("- The Northern Alliance");
    const opened = rows("thread").find((e) => e.title === "Whispers at Court");
    expect(JSON.parse(opened.data)).toMatchObject({ people: ["Cersei Lannister"], related: ["northern alliance"] });
    // A thread named in the story records who it names.
    await send("/api/chats/ch/chronicle", "POST", { kind: "thread", name: "Jaime's promise to Yvenna" });
    expect(JSON.parse(rows("thread").find((e) => e.title === "Jaime's promise to Yvenna").data).people.sort()).toEqual(["Jaime Lannister", "Yvenna Hightower"]);
  });

  test("how careful someone is: the author's to set, told to the Offstage, and it moves the odds of a trace", async () => {
    seed();
    setSettings({ gossip_level: "off" });
    await goal("Cersei Lannister", "get the contract");
    const r = await (await send("/api/chats/ch/offstage/trait", "POST", { who: "Cersei Lannister", discretion: "masterful" })).json();
    expect(r.discretion).toEqual({ "Cersei Lannister": "masterful" });
    expect((await ledger()).discretion).toEqual({ "Cersei Lannister": "masterful" });
    const roll = Math.random;
    try {
      // Fails (1), then a trace roll of 3: an ordinary person under 13 leaves one; a masterful one only under 7 — still left.
      // A trace roll of 8 is the difference.
      Math.random = (() => { const q = [0, 7 / 20]; return () => q.shift() ?? 0.5; })();
      answers = [act("bribes the archivist | uncertain | none\nCLUE | a Lannister pin by the shelves")];
      await send("/api/chats/ch/offstage/run", "POST");
    } finally { Math.random = roll; }
    expect(asked()).toContain("By nature they are masterful");
    expect((await ledger()).actions[0]).toMatchObject({ outcome: "failed", trace_roll: 8, trace_dc: 7, traced: false });
  });

  describe("the author's plan", () => {
    const BOOK = "# The Hand\nA betrothal.\n## The Court\n### The Affirmation\nCast: Jaime, Yvenna\nPurpose: Jaime makes the wedding public\n### Tyrion Finds the Letter\nCast: Tyrion\nPurpose: Tyrion learns of the plot\n### The Feast\nSetting: the gardens";
    async function follow() {
      const imp = await (await send("/api/apocrypha/import", "POST", { text: BOOK })).json();
      await send("/api/chats/ch/apocrypha", "PUT", { book: imp.books[0].id });
    }
    const proposals = async () => (await (await ask("/api/chats/ch/chronicle")).json()).proposals;

    test("the Offstage is told it — as the referee, not as her — and a conflict is flagged, never rewritten", async () => {
      seed();
      setSettings({ gossip_level: "off" });
      await follow();
      await goal("Cersei Lannister", "stop the Hightower wedding");
      answers = [act("burns every letter in the Hand's solar | easy | none\nFACT | the Hand's letters are ash\nPLAN | 2 | conflicts | the letter Tyrion was to find is gone\nPLAN | 1 | complicates | the court is uneasy")];
      await send("/api/chats/ch/offstage/run", "POST");
      expect(asked()).toContain("the author's plan for scenes ahead, which Cersei Lannister knows nothing of");
      expect(asked()).toContain("2. Tyrion Finds the Letter — with Tyrion; Tyrion learns of the plot");
      const p = await proposals();
      expect(p).toMatchObject([{ kind: "conflict", title: "Tyrion Finds the Letter" }]);
      // Which scene, never who or how.
      expect(JSON.stringify(p)).not.toContain("ash");
      expect(JSON.stringify(p)).not.toContain("Cersei");
      expect((await ledger()).actions[0].plan).toMatchObject([
        { relation: "conflicts", title: "Tyrion Finds the Letter", how: "the letter Tyrion was to find is gone" },
        { relation: "complicates", title: "The Affirmation" }]);
      // The plan itself is untouched.
      const tale = await (await ask("/api/chats/ch/apocrypha")).json();
      expect(tale.book.chapters[0].scenes.map((s: any) => s.title)).toEqual(["The Affirmation", "Tyrion Finds the Letter", "The Feast"]);
      // Asked once per scene.
      answers = [act("burns more letters | easy | none\nPLAN | 2 | conflicts | more ash")];
      await send("/api/chats/ch/chronicle", "POST", { kind: "time", text: "1 day" });
      await send("/api/chats/ch/offstage/run", "POST");
      expect((await proposals()).filter((x: any) => x.kind === "conflict")).toHaveLength(1);
    });

    test("played blind, a scene not reached is not named; and help that failed helped nothing", async () => {
      seed();
      setSettings({ gossip_level: "off", apocrypha_blind: "1" });
      await follow();
      await goal("Cersei Lannister", "stop the Hightower wedding");
      const roll = Math.random;
      try {
        Math.random = () => 0;
        answers = [act("tries to steal the letter | uncertain | none\nPLAN | 2 | conflicts | the letter may vanish\nPLAN | 1 | supports | it brings the court together")];
        await send("/api/chats/ch/offstage/run", "POST");
      } finally { Math.random = roll; }
      expect(await proposals()).toMatchObject([{ kind: "conflict", title: "" }]);
      expect((await ledger()).actions[0].plan.map((p: any) => p.relation)).toEqual(["conflicts"]);
    });
  });

  describe("who knows what", () => {
    test("a witness to a theft that worked: the theft stands, the witness knows what they saw, and it reaches the story only through them", async () => {
      seed();
      setSettings({ gossip_level: "court" });
      db.query("INSERT INTO npcs (id, chat_id, name, created_at) VALUES ('n1', 'ch', 'Pod', 1)").run();
      present("Pod");
      // Where it happened, on record (I-W27): a named witness must be known to be where the deed was.
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, visibility, created_at) VALUES ('sc', 'ch', 'status', 'Cersei Lannister', 'location', 'the queen''s solar', 'steward', 'table', 1)").run();
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, visibility, created_at) VALUES ('sp', 'ch', 'status', 'Pod', 'location', 'the queen''s solar', 'steward', 'table', 1)").run();
      await goal("Cersei Lannister", "get the contract");
      const roll = Math.random;
      try {
        // Works (20), trace left (1), the witness will talk (0.9 ≥ refuse), then a quiet day of gossip.
        Math.random = (() => { const q = [0.99, 0, 0.9]; return () => q.shift() ?? 0.99; })();
        answers = [act("takes the contract from the study | hard | none\nFACT | the marriage contract is missing\nCLUE | a Lannister pin by the desk\nWITNESS | Pod | a woman in a hooded cloak leaving the study late")];
        await send("/api/chats/ch/offstage/run", "POST");
      } finally { Math.random = roll; }
      const l = await ledger();
      expect(l.whispers).toMatchObject([{ holder: "Pod", source: "saw", version: "a woman in a hooded cloak leaving the study late", spreads: true, by: ["Cersei Lannister"] }]);
      const told = await narrator();
      expect(told).toContain("the marriage contract is missing");
      expect(told).toContain("Pod saw: “a woman in a hooded cloak leaving the study late”");
      expect(told).toContain("It is not the truth");
      // The ledger's account of the deed is still the deed.
      // (Balanced moves two a turn; the deed is Cersei's, whoever else had a quiet day.)
      expect(l.actions.find((x: any) => x.who === "Cersei Lannister").what).toBe("takes the contract from the study");
    });

    const atTheInn = async (cerseiAt: string | null) => {
      seed();
      setSettings({ gossip_level: "court" });
      db.query("UPDATE chats SET location = 'the taproom of the inn at the Honeywine ford' WHERE id = 'ch'").run();
      if (cerseiAt) db.query(`INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, visibility, created_at) VALUES ('cl', 'ch', 'status', 'Cersei Lannister', 'location', ?, 'steward', 'table', 1)`).run(cerseiAt);
      await goal("Cersei Lannister", "get word to King's Landing");
      const roll = Math.random;
      try {
        Math.random = (() => { const q = [0.99, 0, 0.9]; return () => q.shift() ?? 0.99; })();
        answers = [act("writes a letter by lamplight and pays a rider to take it north | hard | none\nCLUE | a rider gone north at a gallop\nWITNESS | the inn's stableboy | the queen in a hooded cloak handing a rider a letter and a fat purse by lamplight")];
        await send("/api/chats/ch/offstage/run", "POST");
      } finally { Math.random = roll; }
      return (await ledger()).whispers.find((k: any) => k.holder === "the inn's stableboy");
    };

    test("what an unnamed local saw where the scene now is reaches the story there, unasked, and not elsewhere (I-W13)", async () => {
      const w = await atTheInn("the stable yard of the inn at the Honeywine ford");
      expect(w).toMatchObject({ source: "saw", at: "the stable yard of the inn at the Honeywine ford" });
      const told = await narrator();
      expect(told).toContain("the queen in a hooded cloak handing a rider a letter");
      expect(told).toContain("within the next few replies");
      db.query("UPDATE chats SET location = 'the Starry Sept, Oldtown' WHERE id = 'ch'").run();
      expect(await narrator()).not.toContain("handing a rider a letter");
    });

    // What a local heard about the player's character, as said to the story: to colour how its hearer treats her (I-W15).
    const heard = (id: string, holder: string, version: string, from: string, by: string[]) => {
      db.query(`INSERT INTO chronicle (id, chat_id, kind, title, source, visibility, created_at, day) VALUES (?, 'ch', 'event', ?, 'steward', 'table', 1, 0)`).run(`ev${id}`, version);
      db.query(`INSERT INTO chronicle (id, chat_id, kind, subject, title, data, source, visibility, created_at, day) VALUES (?, 'ch', 'gossip', '', '', ?, 'offstage', 'private', 2, 0)`).run(`gj${id}`, JSON.stringify({ of: `ev${id}`, juice: 3 }));
      db.query(`INSERT INTO chronicle (id, chat_id, kind, subject, title, data, source, visibility, created_at, day) VALUES (?, 'ch', 'knows', ?, ?, ?, 'offstage', 'private', 3, 0)`)
        .run(`k${id}`, holder, version, JSON.stringify({ of: `ev${id}`, source: "told", from, distortion: 15, blames: "", spreads: true, day: 0, by,
          at: "the taproom of the inn at the Honeywine ford" }));
    };

    test("a rumour about the player's character is given to its hearer as about her: theirs to judge, shown in how they treat her (I-W15)", async () => {
      seed();
      setSettings({ gossip_level: "court" });
      db.query("UPDATE chats SET location = 'the taproom of the inn at the Honeywine ford' WHERE id = 'ch'").run();
      heard("1", "a washerwoman", "Jaime confronts Arys on the stairwell; Arys stands guard at Yvenna's door all night", "Ser Arys Oakheart", ["Jaime Lannister"]);
      heard("2", "a potboy", "the miller's cart overturned at the ford and spilled a winter's grain", "a carter", ["a carter"]);
      const told = await narrator();
      // The right hearer, the right rumour and its teller, and whom it is about — together, in one line.
      const line = told.split(/\\n|\n/).find((l: string) => l.includes("stands guard at Yvenna's door")) ?? "";
      expect(line).toContain("a washerwoman at the taproom of the inn at the Honeywine ford heard from Ser Arys Oakheart");
      expect(line).toContain("It is about Yvenna Hightower, the player's character");
      expect(line).toContain("Whether the washerwoman believes it, and what the washerwoman thinks of Yvenna Hightower for it");
      expect(line).toContain("who told it");
      expect(line).toContain("how the washerwoman deals with Yvenna Hightower the next time they meet, even over something ordinary");
      expect(line).not.toContain("potboy");
      // What touches nobody here is said as before, and not as about her.
      const other = told.split(/\\n|\n/).find((l: string) => l.includes("miller's cart")) ?? "";
      expect(other).toContain("within the next few replies");
      expect(other).not.toContain("It is about");
    });

    // Jaime is of the group throughout; Yvenna, at the inn, asks after him (I-W13).
    const askedAfter = async (jaimeAt: string | null) => {
      seed();
      setSettings({ gossip_level: "court" });
      db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('cm1', 'ch', 'j', 0, 0)").run();
      db.query("UPDATE chats SET location = 'the taproom of the inn at the Honeywine ford' WHERE id = 'ch'").run();
      // Jaime has not spoken in this scene: the line before is the telling's, and then Yvenna asks after him.
      db.query("UPDATE messages SET name = '', content = 'The taproom is warm and loud.' WHERE id = 'm1'").run();
      db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('q1', 'ch', 'user', 'Yvenna Hightower', 'Has anyone heard from Jaime?', 3)").run();
      const st = (id: string, who: string, where: string) => db.query(`INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, visibility, created_at) VALUES (?, 'ch', 'status', ?, 'location', ?, 'steward', 'table', 1)`).run(id, who, where);
      st("s1", "Cersei Lannister", "the stable yard of the inn at the Honeywine ford");
      if (jaimeAt) st("s2", "Jaime Lannister", jaimeAt);
      await goal("Cersei Lannister", "get word to King's Landing");
      const roll = Math.random;
      try {
        Math.random = (() => { const q = [0.99, 0, 0.9]; return () => q.shift() ?? 0.99; })();
        const cersei = act("pays a rider to take a letter north | hard | none\nCLUE | a rider gone north at a gallop\nWITNESS | Jaime Lannister | his sister handing a rider a letter by lamplight");
        answers = [cersei, "CHOOSE | it | x\nACT | writes to his sister from the Hightower | easy | none", cersei];
        await send("/api/chats/ch/offstage/run", "POST");
      } finally { Math.random = roll; }
      const l = await ledger();
      return {
        decidedFor: sent.map((b: any) => JSON.stringify(b.messages)).filter((m: string) => m.includes("You are deciding for:")).map((m: string) => /deciding for: ([^\\.]+)/.exec(m)?.[1] ?? ""),
        jaimeKnows: l.whispers.filter((k: any) => k.holder === "Jaime Lannister"),
        jaimeAt: (db.query("SELECT title FROM chronicle WHERE chat_id = 'ch' AND kind = 'status' AND subject = 'Jaime Lannister' AND undone_at IS NULL").all() as any[]).map((r) => r.title),
        cersei: l.actions.find((a: any) => a.who === "Cersei Lannister"),
      };
    };

    test("asked after at the inn, with no place on record: Jaime's place stays unknown, and he is no witness there (I-W13)", async () => {
      const r = await askedAfter(null);
      expect(r.cersei?.outcome).toBe("succeeded");
      expect(r.jaimeAt).toEqual([]);
      expect(r.jaimeKnows).toEqual([]);
      expect(await narrator()).not.toContain("handing a rider a letter by lamplight");
    });

    test("asked after at the inn while the story has him in Oldtown: he may act there, and is no witness at the inn (I-W13)", async () => {
      const r = await askedAfter("the Hightower, Oldtown");
      expect(r.decidedFor.some((w: string) => w.startsWith("Jaime Lannister"))).toBe(true);
      expect(r.jaimeAt).toEqual(["the Hightower, Oldtown"]);
      expect(r.jaimeKnows).toEqual([]);
    });

    test("never the player's character as a witness; never the one who did it", async () => {
      seed();
      const roll = Math.random;
      try {
        Math.random = (() => { const q = [0.99, 0]; return () => q.shift() ?? 0.99; })();
        answers = [act("takes the contract | hard | none\nCLUE | a pin\nWITNESS | Yvenna | someone in the study")];
        await goal("Cersei Lannister", "get the contract");
        await send("/api/chats/ch/offstage/run", "POST");
      } finally { Math.random = roll; }
      const l = await ledger();
      expect(l.whispers).toEqual([]);
      expect(l.actions[0].notes).toContain("the witness was the player's character");
    });

    test("gossip moves on the day it turns, and goes back with the reply that turned it", async () => {
      seed();
      setSettings({ gossip_level: "chaotic" });
      await goal("Cersei Lannister", "get the contract");
      await offstageTurn("ch");
      // Something already known, waiting to spread.
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, data, visibility, source, created_at, day) VALUES ('k0', 'ch', 'knows', 'a kitchen maid', 'a cloaked woman left the study', ?, 'private', 'offstage', 1, 0)")
        .run(JSON.stringify({ of: "h1", source: "saw", spreads: true, day: 0, by: ["Cersei Lannister"], at: "the Red Keep" }));
      await send("/api/chats/ch/chronicle", "POST", { kind: "time", text: "1 day" });
      const roll = Math.random;
      try {
        Math.random = () => 0.01;
        answers = [act("rests | easy | none")];
        story = "Morning.";
        await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We wait." })).text();
        for (let i = 0; i < 50 && (await ledger()).whispers.length < 2; i++) await new Promise((r) => setTimeout(r, 20));
      } finally { Math.random = roll; }
      const l = await ledger();
      expect(l.whispers.length).toBeGreaterThanOrEqual(2);
      expect(l.whispers.some((k: any) => k.source === "told" && k.from === "a kitchen maid")).toBe(true);
      const reply = db.query("SELECT id FROM messages WHERE chat_id = 'ch' AND role = 'assistant' ORDER BY created_at DESC LIMIT 1").get() as any;
      await send(`/api/messages/${reply.id}`, "DELETE");
      expect((await ledger()).whispers.map((k: any) => k.holder)).toEqual(["a kitchen maid"]);
    });

    test("the tidy clears rumours that could never have travelled, and what was passed on from them", async () => {
      seed();
      const know = (id: string, who: string, from: string) => db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, data, visibility, source, created_at, day) VALUES (?, 'ch', 'knows', ?, 'a cloaked woman left the study', ?, 'private', 'offstage', ?, 0)")
        .run(id, who, JSON.stringify({ of: "h1", source: from ? "told" : "saw", from, spreads: true, day: 0, by: ["Cersei Lannister"] }), Number(id.slice(1)));
      know("k1", "Arys Oakheart", "");
      know("k2", "Tywin Lannister", "Arys Oakheart"); // no reason to tell him
      know("k3", "Jaime Lannister", "Tywin Lannister"); // his son, but Tywin never had it
      know("k4", "a guard", "Arys Oakheart"); // the help: stays
      expect((await ledger()).untold).toBe(2);
      expect(await (await send("/api/chats/ch/offstage/whispers/tidy", "POST", {})).json()).toEqual({ cleared: 2 });
      const l = await ledger();
      expect(l.untold).toBe(0);
      expect(l.whispers.map((k: any) => k.holder).sort()).toEqual(["Arys Oakheart", "a guard"]);
    });

    test("each telling is said in the teller's words: whole, and drifting as it is passed on", async () => {
      seed();
      setSettings({ gossip_level: "chaotic" });
      await goal("Cersei Lannister", "get the contract");
      await offstageTurn("ch");
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, data, visibility, source, created_at, day) VALUES ('k0', 'ch', 'knows', 'a kitchen maid', 'caught his men at the wine', ?, 'private', 'offstage', 1, 0)")
        .run(JSON.stringify({ of: "h1", source: "saw", spreads: true, day: 0, by: ["Cersei Lannister"], at: "the Red Keep" }));
      await send("/api/chats/ch/chronicle", "POST", { kind: "time", text: "1 day" });
      const roll = Math.random;
      try {
        Math.random = () => 0.01;
        answers = [act("rests | easy | none"), "1 | 3 | guards robbing the cellar", "1 | The maid says the Lannister guards were caught drinking the cellar dry"];
        story = "Morning.";
        await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We wait." })).text();
        for (let i = 0; i < 50 && (await ledger()).whispers.length < 2; i++) await new Promise((r) => setTimeout(r, 20));
      } finally { Math.random = roll; }
      const told = (await ledger()).whispers.find((k: any) => k.source === "told");
      expect(told.version).toBe("The maid says the Lannister guards were caught drinking the cellar dry");
      const asked = sent.filter((b) => !b.stream).map((b) => JSON.stringify(b.messages)).find((m) => m.includes("passing on something they knew"));
      expect(asked).toContain("caught his men at the wine");
      // Rated once, and shown with it.
      expect(told.juice).toBe(3);
    });
  });
});

describe("what a teller says, by how they feel (I-W16)", () => {
  const act = (lines: string) => `CHOOSE | it | x\nACT | ${lines}`;
  // The stairwell: Arys saw it; Jaime did it; it is about Yvenna; he tells a washerwoman at the inn.
  const stairwell = async (reply: string, before: () => Promise<void> = async () => {}) => {
    seed();
    sent.length = 0;
    setSettings({ gossip_level: "chaotic" });
    db.query("UPDATE chats SET location = 'the taproom of the inn at the Honeywine ford' WHERE id = 'ch'").run();
    const bond = (id: string, from: string, to: string, amount: number, title: string) =>
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, object, amount, title, source, visibility, created_at, message_id) VALUES (?, 'ch', 'bond', ?, ?, ?, ?, 'steward', 'table', 1, ?)").run(id, from, to, amount, title, "m1");
    bond("b1", "Ser Arys Oakheart", "Yvenna Hightower", 5, "vows to guard her and her letter even against the Queen");
    bond("b2", "Ser Arys Oakheart", "Jaime Lannister", -5, "distrusts the Lannister's word");
    db.query("INSERT INTO chronicle (id, chat_id, kind, title, source, visibility, created_at, day) VALUES ('ev', 'ch', 'event', 'Jaime confronts Arys on the stairwell; Arys stands guard at Yvenna''s door all night', 'steward', 'table', 1, 0)").run();
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, data, visibility, source, created_at, day) VALUES ('ka', 'ch', 'knows', 'Ser Arys Oakheart', 'Jaime confronts Arys on the stairwell; Arys stands guard at Yvenna''s door all night', ?, 'private', 'offstage', 1, 0)")
      .run(JSON.stringify({ of: "ev", source: "saw", spreads: true, day: 0, by: ["Jaime Lannister"] }));
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, visibility, created_at) VALUES ('sa', 'ch', 'status', 'Ser Arys Oakheart', 'location', 'the taproom of the inn at the Honeywine ford', 'steward', 'table', 1)").run();
    await goal("Cersei Lannister", "get the contract");
    await offstageTurn("ch");
    await before();
    await send("/api/chats/ch/chronicle", "POST", { kind: "time", text: "1 day" });
    const roll = Math.random;
    try {
      // Everyone but a washerwoman there is out of reach: the dice and the ties send it to her. Only Cersei decides
      // her day: Arys is placed in the taproom with Yvenna, so he is in the scene and not the Offstage's (A17).
      Math.random = () => 0.01;
      answers = [act("rests | easy | none"), "1 | 3 | a knight at a lady's door all night", reply];
      story = "Morning.";
      await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We wait." })).text();
      for (let i = 0; i < 50 && !sent.some((b) => !b.stream && JSON.stringify(b.messages).includes("passing on something they knew")); i++) await new Promise((r) => setTimeout(r, 20));
      for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 10));
    } finally { Math.random = roll; }
    return { asked: sent.filter((b) => !b.stream).map((b) => JSON.stringify(b.messages)).findLast((m) => m.includes("passing on something they knew")) ?? "",
      told: (await ledger()).whispers.filter((k: any) => k.source === "told" && k.from === "Ser Arys Oakheart") };
  };

  // The same, with Arys's Discretion set for this story first ("" leaves it to who he is).
  const stairwellWith = async (candour: string, reply: string) => {
    return stairwell(reply, async () => { if (candour) await send("/api/chats/ch/offstage/trait", "POST", { who: "Ser Arys Oakheart", candour }); });
  };

  test("the teller is given broad cues about those it touches and the listener, never the words of his vow; what he says is his", async () => {
    const { asked, told } = await stairwell("1 | Ser Jaime came at me on the stair, and I kept the lady's door till morning, as a knight should");
    expect(asked).toContain("protective of Yvenna Hightower");
    expect(asked).toContain("distrustful of Jaime Lannister");
    expect(asked).toMatch(/trust in [^;]+ unknown \(no history\)/);
    expect(asked).toContain("Never what the listener makes of it");
    // The vow is his: its words reach no part of the call (D-0034 · I-W16).
    for (const w of ["vows to guard", "letter", "Queen", "distrusts the Lannister"]) expect(asked).not.toContain(w);
    expect(told).toHaveLength(1);
    expect(told[0].version).toBe("Ser Jaime came at me on the stair, and I kept the lady's door till morning, as a knight should");
  });

  test("his name put before his words, as a speaker's label, is not part of what he said", async () => {
    const { told } = await stairwell("1 | Ser Arys Oakheart: A knight's post is his own affair. I kept a door watched through the night, no more.");
    expect(told[0].version).toBe("A knight's post is his own affair. I kept a door watched through the night, no more.");
  });

  test("a wording that brings in what only his feelings hold is refused, and refused is SILENT: nobody hears the whole of it instead", async () => {
    const { told } = await stairwell("1 | Ser Jaime Lannister stopped me on the stair, and I'm sworn to guard Lady Yvenna and her letter even against the Queen");
    expect(told).toEqual([]);
  });

  test("the words only his feelings hold, for the stairwell and his vow", async () => {
    const { privateWords } = await import("./index");
    const k = { holder: "a washerwoman", version: "Jaime confronts Arys on the stairwell; Arys stands guard at Yvenna's door all night", of: "ev", source: "told" as const,
      from: "Ser Arys Oakheart", distortion: 15, blames: "", spreads: true, day: 0, by: ["Jaime Lannister"] };
    const feel = (a: string, b: string) => (b === "Yvenna Hightower" ? { score: 54, label: "vows to guard her and her letter even against the Queen" }
      : b === "Jaime Lannister" ? { score: 30, label: "distrusts the Lannister's word" } : undefined);
    expect(privateWords(k, ["Yvenna Hightower", "Jaime Lannister", "Ser Arys Oakheart"], feel).sort()).toEqual(["against", "distrusts", "letter", "queen", "vows", "word"]);
  });

  test("Discretion reaches the teller's stance, and never brings the vow with it; Follow characterization adds nothing (D-0034)", async () => {
    const guarded = async (v: string) => {
      const { asked } = await stairwellWith(v, "1 | SILENT");
      return asked;
    };
    const g = await guarded("guarded");
    expect(g).toContain("How freely Ser Arys Oakheart shares what they know: guarded");
    for (const w of ["vows to guard", "letter", "Queen"]) expect(g).not.toContain(w);
    const f = await guarded("forthcoming");
    expect(f).toContain("forthcoming: talks freely");
    for (const w of ["vows to guard", "letter", "Queen"]) expect(f).not.toContain(w);
    expect(await guarded("")).not.toContain("How freely");
  });

  test("a teller joins what he knew to what else is on his mind, and says his conclusion; it is kept as a guess, not a sighting (D-0043)", async () => {
    const { asked, told } = await stairwell("1 | guessed | Ser Jaime was on the stair at the lady's door all night, and him with his terrace walks — that's a man courting, mark me | -", async () => {
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, data, visibility, source, created_at, day) VALUES ('kb', 'ch', 'knows', 'Ser Arys Oakheart', 'Jaime came in off the terrace at midnight, out of temper', ?, 'private', 'offstage', 1, 0)")
        .run(JSON.stringify({ of: "other", source: "saw", spreads: false, day: 0, by: ["Jaime Lannister"] }));
    });
    expect(asked).toContain("Also on Ser Arys Oakheart's mind");
    expect(asked).toContain("came in off the terrace at midnight");
    expect(asked).toContain("What they conclude, suspect, embellish or claim it means is theirs to invent");
    expect(asked).toContain("Most talk is ordinary");
    expect(told).toHaveLength(1);
    expect(told[0].version).toBe("Ser Jaime was on the stair at the lady's door all night, and him with his terrace walks — that's a man courting, mark me");
    expect(told[0].telling).toBe("guessed");
    expect(told[0].blames).toBe("");
    // Hearsay still: a knowing, never an event of the world.
    const events = db.query("SELECT title FROM chronicle WHERE chat_id = 'ch' AND kind = 'event'").all() as any[];
    expect(events.map((e) => e.title).join(" ")).not.toContain("courting");
  });

  test("laid at a door only among those offered; a name not offered is not blamed (D-0043)", async () => {
    const { asked, told } = await stairwell("1 | invented | They say the washerwoman's lad let a Lannister up the stair for a silver stag | Tywin Lannister");
    expect(told).toHaveLength(1);
    expect(told[0].telling).toBe("invented");
    const offered = /It may get laid at the wrong door: ([^—]+)—/.exec(asked)?.[1] ?? "";
    expect(offered.includes("Tywin Lannister") ? told[0].blames : "").toBe(offered.includes("Tywin Lannister") ? "Tywin Lannister" : "");
    expect(told[0].version).not.toContain("|");
  });

  test("thinking better of it, he says nothing, and nobody has heard it", async () => {
    const { asked, told } = await stairwell("1 | SILENT");
    expect(asked).toContain("SILENT");
    expect(told).toEqual([]);
  });
});

describe("Carefulness and Discretion, set for this story or on a card (D-0034)", () => {
  const traits = async () => (await (await ask("/api/chats/ch/offstage/traits")).json()).people as any[];
  const of = async (who: string) => (await traits()).find((p) => p.who === who);
  const set = (body: any) => send("/api/chats/ch/offstage/trait", "POST", body);

  test("a Carefulness set before these settings existed is still this story's, and still what the Offstage reads", async () => {
    seed();
    // As every library has them: a trait with no mark, its title the choice.
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, source, visibility, created_at) VALUES ('t0', 'ch', 'trait', 'Cersei Lannister', 'careful', 'user', 'private', 1)").run();
    expect((await of("Cersei Lannister")).carefulness).toEqual({ story: "careful", card: null, value: "careful" });
    expect((await of("Cersei Lannister")).candour).toEqual({ story: null, card: null, value: "follow" });
    expect((await ledger()).discretion).toEqual({ "Cersei Lannister": "careful" });
  });

  test("on the card, across stories; this story's over it; taken back, the card's again — and the editor reads the same values", async () => {
    seed();
    await send("/api/characters/j", "PUT", { carefulness: "masterful", candour: "guarded" });
    expect((await of("Jaime Lannister"))).toMatchObject({ card: { id: "j" }, carefulness: { story: null, card: "masterful", value: "masterful" }, candour: { story: null, card: "guarded", value: "guarded" } });
    await set({ who: "Jaime Lannister", candour: "forthcoming" });
    expect((await of("Jaime Lannister")).candour).toEqual({ story: "forthcoming", card: "guarded", value: "forthcoming" });
    // Independent: his Carefulness is untouched by his Discretion.
    expect((await of("Jaime Lannister")).carefulness.value).toBe("masterful");
    await set({ who: "Jaime Lannister", candour: "" });
    expect((await of("Jaime Lannister")).candour).toEqual({ story: null, card: "guarded", value: "guarded" });
    // Set from Story World on the card is the editor's value: one column, either way.
    await set({ who: "Jaime Lannister", scope: "card", discretion: "careless" });
    const card = await (await ask("/api/characters/j")).json();
    expect(card).toMatchObject({ carefulness: "careless", candour: "guarded" });
    expect((await of("Jaime Lannister")).carefulness).toEqual({ story: null, card: "careless", value: "careless" });
    // A card's Carefulness is what the Offstage reads where the story has not set its own.
    expect((await ledger()).discretion).toMatchObject({ "Jaime Lannister": "careless" });
  });

  test("story people with no card and unnamed locals can be set for this story, not on a card", async () => {
    seed();
    db.query("INSERT INTO npcs (id, chat_id, name, created_at) VALUES ('n1', 'ch', 'Melda Florent', 1)").run();
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, data, source, visibility, created_at) VALUES ('kw', 'ch', 'knows', 'a washerwoman', 'Arys stood guard', ?, 'offstage', 'private', 1)").run(JSON.stringify({ of: "x", source: "told", from: "Ser Arys Oakheart", by: [] }));
    const people = await traits();
    expect(people.find((p) => p.who === "Melda Florent")).toMatchObject({ card: null, local: false });
    expect(people.find((p) => p.who === "a washerwoman")).toMatchObject({ card: null, local: true, candour: { value: "follow" } });
    expect(people.some((p) => p.who === "Yvenna Hightower")).toBe(false);
    await set({ who: "a washerwoman", candour: "forthcoming", discretion: "careless" });
    expect(await of("a washerwoman")).toMatchObject({ candour: { story: "forthcoming", value: "forthcoming" }, carefulness: { story: "careless" } });
    expect((await set({ who: "a washerwoman", scope: "card", candour: "guarded" })).status).toBe(400);
  });

  test("in conversation: Discretion set for someone here is told to the story; Follow characterization adds nothing", async () => {
    seed();
    expect(await narrator()).not.toContain("How freely");
    await set({ who: "Jaime Lannister", candour: "guarded" });
    const told = await narrator();
    expect(told).toContain("How freely some of the people here share what they know");
    expect(told).toContain("Jaime Lannister — guarded: keeps what they know to themselves");
    await set({ who: "Jaime Lannister", candour: "follow" });
    expect(await narrator()).not.toContain("How freely");
  });

  test("an unnamed local's Discretion reaches the story where she is", async () => {
    seed();
    setSettings({ gossip_level: "court" });
    db.query("UPDATE chats SET location = 'the taproom of the inn at the Honeywine ford' WHERE id = 'ch'").run();
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, data, source, visibility, created_at) VALUES ('kw', 'ch', 'knows', 'a washerwoman', 'Arys stood guard', ?, 'offstage', 'private', 1)")
      .run(JSON.stringify({ of: "x", source: "told", from: "Ser Arys Oakheart", by: [], at: "the taproom of the inn at the Honeywine ford" }));
    await set({ who: "a washerwoman", candour: "guarded" });
    expect(await narrator()).toContain("a washerwoman — guarded");
    db.query("UPDATE chats SET location = 'the Starry Sept, Oldtown' WHERE id = 'ch'").run();
    expect(await narrator()).not.toContain("a washerwoman — guarded");
  });
});

describe("the world moves on its own", () => {
  const asked = () => sent.filter((b) => !b.stream).map((b) => JSON.stringify(b.messages));
  function cast() {
    seed();
    setSettings({ gossip_level: "off", offstage_level: "dynamic" });
    // Tyrion, a captive far away, is one of the chat's own characters; Jaime is in the scene.
    db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('t', 'Tyrion Lannister', 'A clever dwarf, held captive in the Vale.', 1)").run();
    // Away from the scene: muted, as a captive in another place would be.
    db.query("INSERT INTO chat_members (chat_id, character_id, position, muted) VALUES ('ch', 'j', 0, 0), ('ch', 't', 1, 1)").run();
  }

  test("nobody needs a goal: the cast offstage decide for themselves, and whoever is in the scene does not", async () => {
    cast();
    answers = ["CHOOSE | it | x\nACT | bribes a gaoler for paper and ink | uncertain | none\nGOAL | get word to his father | Tywin will not leave a Lannister in a cell"];
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.error).toBeUndefined();
    expect(asked().some((m) => m.includes("deciding for: Tyrion"))).toBe(true);
    expect(asked().some((m) => m.includes("deciding for: Jaime"))).toBe(false);
    expect(asked().find((m) => m.includes("deciding for: Tyrion"))).toContain("Nobody has set them an aim");
    // What he set himself is now his goal.
    expect((await ledger()).goals).toMatchObject([{ who: "Tyrion Lannister", goal: "get word to his father", source: "offstage" }]);
  });

  test("once someone is named in the scene, they are in it — not offstage", async () => {
    cast();
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m2', 'ch', 'user', 'Yvenna Hightower', 'Tyrion walked in, grinning.', 3)").run();
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.note).toBe("Everyone is in the scene with you right now: there is nobody offstage to act.");
  });

  test("a long day still gives the world its turn — but only once it has moved at all, and not again too soon", async () => {
    cast();
    setSettings({ offstage_per_day: "6" }); // a long day has room for more than two things to happen in it
    await offstageTurn("ch"); // notes the day
    const msg = db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', 'user', 'Yvenna Hightower', 'More talk at the feast.', ?)");
    for (let i = 0; i < 25; i++) msg.run(`a${i}`, 100 + i);
    sent = [];
    await offstageTurn("ch");
    expect(asked()).toEqual([]); // nobody offstage has moved yet: wait for a day, or the button
    await send("/api/chats/ch/offstage/run", "POST");
    const after = Date.now();
    for (let i = 0; i < 11; i++) msg.run(`b${i}`, after + 10 + i);
    sent = [];
    await offstageTurn("ch");
    expect(asked()).toEqual([]);
    msg.run("b11", after + 40);
    await offstageTurn("ch");
    expect(asked().some((m) => m.includes("deciding for: Tyrion"))).toBe(true);
  });
});

describe("a different provider for the Offstage gets its own model, not the story's", () => {
  test("pointed at Google, it uses the model last used with Google; on the story's provider, the story's", async () => {
    seed();
    setSettings({ offstage_provider: "google", key_google: "g", model_google: "gemini-2.5-pro", model_openrouter: "story/model" });
    await goal("Cersei Lannister", "stop the wedding");
    await send("/api/chats/ch/offstage/run", "POST");
    const used = sent.filter((b) => !b.stream).map((b) => b.model);
    expect(used).toContain("gemini-2.5-pro");
    expect(used).not.toContain("story/model");
    sent = [];
    setSettings({ offstage_provider: "" });
    await send("/api/chats/ch/chronicle", "POST", { kind: "time", text: "1 day" });
    await send("/api/chats/ch/offstage/run", "POST");
    expect(sent.filter((b) => !b.stream).map((b) => b.model)).toContain("story/model");
  });
});

describe("a thinking model that leaves the answer empty", () => {
  function reply(content: string, reasoning = "") {
    globalThis.fetch = (async (_u: any, init: any) => {
      sent.push(JSON.parse(init.body));
      return Response.json({ choices: [{ message: { content, reasoning } }] });
    }) as any;
  }

  test("room to think: the background models are given far more than 700 tokens", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    await send("/api/chats/ch/offstage/run", "POST");
    expect(sent.find((b) => !b.stream).max_tokens).toBeGreaterThanOrEqual(4000);
  });

  test("an empty answer is a failure, said so — not somebody having an ordinary day", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    reply("");
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.error).toBe("The Offstage could not be read: Its model sent back an empty answer.");
    const l = await ledger();
    expect(l.actions).toEqual([]);
    expect(l.problem).toBe("Its model sent back an empty answer.");
  });

  /** One answer per asking, in turn: what it said, what it thought, and what it stopped on. */
  function answersInTurn(...said: { content: string; finish: string; reasoning?: string }[]) {
    globalThis.fetch = (async (_u: any, init: any) => {
      const body = JSON.parse(init.body);
      sent.push(body);
      if (!JSON.stringify(body.messages).includes("You are deciding for:")) return Response.json({ choices: [{ message: { content: "" } }] });
      const next = said.shift() ?? { content: "", finish: "stop" };
      return Response.json({ choices: [{ message: { content: next.content, reasoning: next.reasoning ?? "" }, finish_reason: next.finish }] });
    }) as any;
  }
  const decided = () => sent.filter((b) => JSON.stringify(b.messages).includes("You are deciding for:"));
  const learned = () => JSON.parse(String((db.query("SELECT value FROM settings WHERE key = 'steward_room_learned'").get() as any)?.value || "{}"));
  const runDiag = () => JSON.parse((db.query("SELECT diagnostics FROM offstage_runs ORDER BY created_at DESC, rowid DESC LIMIT 1").get() as any).diagnostics);

  test("a GLM that thinks through all its room is asked once; its next reading has twice the room, and a room that works is kept (D-0041)", async () => {
    seed();
    setSettings({ model: "z-ai/glm-4.6" });
    await goal("Cersei Lannister", "stop the wedding");
    answersInTurn({ content: "", finish: "length", reasoning: "Cersei would… CHOOSE | it | x\nACT | burns the" },
      { content: "CHOOSE | it | x\nACT | writes to the High Septon | easy | social", finish: "stop" });
    const first = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    // Asked once, not again at once — and nothing of the cut-off drafts became an act.
    expect(decided()).toHaveLength(1);
    expect(JSON.stringify(decided()[0].messages)).toContain("/nothink");
    expect(first.acted ?? 0).toBe(0);
    expect((await ledger()).actions).toEqual([]);
    expect((await ledger()).problem).toContain("ran out of room while thinking");
    expect(runDiag()).toMatchObject({ unread: 1 });
    expect(runDiag().calls.find((c: any) => c.reader === "Cersei Lannister")).toMatchObject({ finish: "length", source: "thinking only", room: 4000 });
    // The next run: twice the room, and she acts — she was not shut out by the failure.
    const second = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(decided()).toHaveLength(2);
    expect(decided()[1].max_tokens).toBe(8000);
    expect(second.acted).toBe(1);
    expect(learned()).toEqual({ "openrouter|z-ai/glm-4.6": 8000 });
  });

  test("out of room with nothing shown: said as that, and the next reading has more room", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    answersInTurn({ content: "", finish: "length" }, { content: "", finish: "length" });
    await send("/api/chats/ch/offstage/run", "POST");
    expect((await ledger()).problem).toContain("ran out of room (4000 tokens) before writing anything");
    await send("/api/chats/ch/offstage/run", "POST");
    expect(decided().map((b) => b.max_tokens)).toEqual([4000, 8000]);
  });

  test("a finished reading whose thinking ends in its answer lines is read from there — and only those lines", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    answersInTurn({ content: "", finish: "stop",
      reasoning: "Let me think about Cersei. Maybe ACT | poisons the wine | hard | grave? No.\n\nCHOOSE | it | x\nACT | writes to the High Septon | easy | social" });
    await send("/api/chats/ch/offstage/run", "POST");
    const l = await ledger();
    expect(l.actions.map((a: any) => a.what)).toEqual(["writes to the High Septon"]);
    expect(l.problem).toBe("");
    expect(runDiag().calls.find((c: any) => c.reader === "Cersei Lannister")).toMatchObject({ finish: "stop", source: "the final lines of its thinking" });
  });

  test("a reading with no finish given, or cut off, is never read from its thinking", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    reply("", "Let me think about Cersei.\nCHOOSE | it | x\nACT | writes to the High Septon | easy | social");
    await send("/api/chats/ch/offstage/run", "POST");
    expect((await ledger()).actions).toEqual([]);
    expect((await ledger()).problem).toBe("Its model only thought, and wrote no answer.");
  });

  test("choosing to do nothing is not a failed reading", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    answersInTurn({ content: "WANT | to stop the wedding | x\nCHOOSE | nothing | she waits for Robert to sober", finish: "stop" });
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.error).toBeUndefined();
    expect((await ledger()).problem).toBe("");
    expect(runDiag()).toMatchObject({ unread: 0 });
  });

  test("the Steward's failed reading is not the end of those messages: they are read again next time", async () => {
    seed();
    setSettings({ steward_on: "1", steward_every: "1" });
    reply("");
    await send("/api/chats/ch/steward/now", "POST", {});
    expect((db.query("SELECT steward_at FROM chats WHERE id = 'ch'").get() as any).steward_at).toBe(0);
    const health = (await (await ask("/api/chats/ch/chronicle")).json()).steward;
    expect(health.last.problem).toBe("Its model sent back an empty answer.");
    expect(health.unread).toBe(1);
    // And when it answers, they are read.
    reply("NONE");
    await send("/api/chats/ch/steward/now", "POST", {});
    expect((db.query("SELECT steward_at FROM chats WHERE id = 'ch'").get() as any).steward_at).toBe(2);
  });
});

describe("the party is in the scene, mentioned lately or not", () => {
  function party() {
    seed();
    setSettings({ gossip_level: "off", offstage_level: "dynamic" });
    db.query("INSERT INTO characters (id, name, created_at) VALUES ('d', 'Davren Baratheon', 1), ('t', 'Tyrion Lannister', 1)").run();
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('x1', 'ch', 'j', 0), ('x2', 'ch', 'd', 1), ('x3', 'ch', 't', 2)").run();
    for (let i = 0; i < 8; i++) db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', 'user', 'Yvenna Hightower', 'The fire crackled.', ?)").run(`q${i}`, 10 + i);
  }
  const asked = () => sent.filter((b) => !b.stream).map((b) => JSON.stringify(b.messages));
  const at = (who: string, where: string) => send("/api/chats/ch/chronicle", "POST", { kind: "status", subject: who, field: "location", value: where });

  test("Davren, at the table and not mentioned for a while, does not go off and act; Tyrion, tracked far away, does", async () => {
    party();
    await at("Yvenna Hightower", "The Wicker Inn common room");
    await at("Davren Baratheon", "The Wicker Inn");
    await at("Tyrion Lannister", "a Stark camp in the mountains");
    await send("/api/chats/ch/offstage/run", "POST");
    expect(asked().some((m) => m.includes("deciding for: Tyrion"))).toBe(true);
    expect(asked().some((m) => m.includes("deciding for: Davren"))).toBe(false);
    expect(asked().some((m) => m.includes("deciding for: Jaime"))).toBe(false);
  });

  test("a member muted — away from the scene — may act; with nobody tracked anywhere, the party stays put", async () => {
    party();
    db.query("UPDATE chat_members SET muted = 1 WHERE id = 'x3'").run();
    await send("/api/chats/ch/offstage/run", "POST");
    expect(asked().some((m) => m.includes("deciding for: Tyrion"))).toBe(true);
    expect(asked().some((m) => m.includes("deciding for: Davren"))).toBe(false);
  });
});

describe("who is in the scene is read from the story and the lorebook", () => {
  function party() {
    seed();
    setSettings({ gossip_level: "off", offstage_level: "dynamic" });
    db.query("INSERT INTO characters (id, name, created_at) VALUES ('d', 'Davren Baratheon', 1), ('t', 'Tyrion Lannister', 1)").run();
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('x1', 'ch', 'j', 0), ('x2', 'ch', 'd', 1), ('x3', 'ch', 't', 2)").run();
    // A lorebook on Jaime's card that says where Tyrion is.
    db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES ('lb', 'The Road', ?, 1)")
      .run(JSON.stringify([{ id: "e1", keys: ["Tyrion"], content: "Tyrion Lannister is a captive of Catelyn Stark, taken east toward the Vale.", comment: "Tyrion taken", enabled: true }]));
    db.query("INSERT INTO lorebook_links (book_id, scope, target_id) VALUES ('lb', 'chat', 'ch')").run();
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m2', 'ch', 'user', 'Yvenna Hightower', 'We need to reach Tyrion before the Vale.', 3)").run();
  }
  const asked = () => sent.filter((b) => !b.stream).map((b) => JSON.stringify(b.messages));

  test("the model reads Davren at the table and Tyrion away; the lorebook is in what it reads, and in what Tyrion knows", async () => {
    party();
    presenceAnswer = "HERE | Jaime Lannister\nHERE | Davren Baratheon\nAWAY | Tyrion Lannister | a captive on the road to the Vale";
    answers = ["CHOOSE | it | x\nACT | asks his guards about the road ahead | easy | none"];
    await send("/api/chats/ch/offstage/run", "POST");
    const question = asked().find((m) => m.includes("For each person in the list"))!;
    expect(question).toContain("taken east toward the Vale");
    expect(asked().some((m) => m.includes("deciding for: Tyrion"))).toBe(true);
    expect(asked().some((m) => m.includes("deciding for: Davren"))).toBe(false);
    expect(asked().find((m) => m.includes("deciding for: Tyrion"))).toContain("What the world knows: Tyrion Lannister is a captive");
    expect((await ledger()).actions[0].lore).toEqual(["Tyrion taken"]);
  });

  test("who is here is read again for a new take of the same message: an edit may walk someone out of the room", async () => {
    party();
    presenceAnswer = "HERE | Jaime Lannister\nHERE | Davren Baratheon\nAWAY | Tyrion Lannister | the Vale road";
    await send("/api/chats/ch/offstage/run", "POST");
    const reads = () => asked().filter((m) => m.includes("For each person in the list")).length;
    expect(reads()).toBe(1);
    await send("/api/chats/ch/offstage/run", "POST");
    expect(reads()).toBe(1);
    await send("/api/messages/m2", "PUT", { content: "Davren rode off alone toward the Vale; we watched him go." });
    await send("/api/chats/ch/offstage/run", "POST");
    expect(reads()).toBe(2);
  });

  test("someone the reading leaves out is not sent away by being left out", async () => {
    party();
    presenceAnswer = "AWAY | Tyrion Lannister | the Vale road";
    answers = ["CHOOSE | it | x\nACT | asks his guards about the road ahead | easy | none"];
    await send("/api/chats/ch/offstage/run", "POST");
    expect(asked().some((m) => m.includes("deciding for: Tyrion"))).toBe(true);
    expect(asked().some((m) => m.includes("deciding for: Davren"))).toBe(false);
  });

  test("a reading that sends away someone the record has beside her is not taken over the record", async () => {
    party();
    const st = (id: string, who: string, where: string) => db.query(`INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, visibility, created_at) VALUES (?, 'ch', 'status', ?, 'location', ?, 'steward', 'table', 5)`).run(id, who, where);
    st("l1", "Yvenna Hightower", "on the bench by the fire in the inn");
    st("l2", "Davren Baratheon", "on the bench beside Yvenna");
    // A weak reading: everyone away.
    presenceAnswer = "AWAY | Jaime Lannister | the road\nAWAY | Davren Baratheon | the road\nAWAY | Tyrion Lannister | the Vale road";
    await send("/api/chats/ch/offstage/run", "POST");
    expect(asked().some((m) => m.includes("deciding for: Davren"))).toBe(false);
  });

  test("only the latest recap is how things stand: an older one is read by nobody, the narrator included", async () => {
    party();
    const old = { id: "old", keys: ["Davren", "Arys"], comment: "Current state — the night Nyssara arrived",
      content: "Ser Arys Oakheart of the Kingsguard keeps watch in the royal sept; Davren Baratheon sleeps in the White Sword Tower.", enabled: true, added_at: Date.UTC(2026, 0, 1) };
    const newer = { id: "new", keys: [], comment: "Recap — on the road", recap: true, constant: true,
      content: "Davren Baratheon and Arys Oakheart, no longer of the Kingsguard, ride with Jaime and Yvenna on the road.", enabled: true, changed_at: Date.UTC(2026, 3, 1) };
    const fact = { id: "fact", keys: ["Davren"], comment: "Davren", content: "Davren Baratheon is Robert's bastard, and proud.", enabled: true };
    db.query("UPDATE lorebooks SET entries = ? WHERE id = 'lb'").run(JSON.stringify([old, newer, fact]));
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m3', 'ch', 'assistant', 'Jaime Lannister', 'Davren checks the horses.', 4)").run();
    presenceAnswer = "HERE | Davren Baratheon\nAWAY | Tyrion Lannister | the Vale road";
    await send("/api/chats/ch/offstage/run", "POST");
    const question = asked().find((m) => m.includes("For each person in the list"))!;
    expect(question).toContain("The latest recap");
    expect(question).toContain("no longer of the Kingsguard");
    expect(question).not.toContain("royal sept");
    // A fact the scene names still comes in, whatever its age.
    expect(question).toContain("proud");
    // The Offstage tab shows which recap it reads.
    expect((await ledger()).recap.name).toBe("Recap — on the road");
    // And the narrator is not sent the old one either, even though the story names Davren.
    const fired = await (await ask("/api/chats/ch/lore")).json();
    expect(fired.map((e: any) => e.comment)).not.toContain("Current state — the night Nyssara arrived");
    expect(fired.map((e: any) => e.comment)).toContain("Recap — on the road");
  });

  test("saving a book dates its entries, and keeps the old ones' dates", async () => {
    party();
    const was = JSON.parse((db.query("SELECT entries FROM lorebooks WHERE id = 'lb'").get() as any).entries);
    const entries = [...was, { id: "e2", keys: ["Davren"], comment: "Davren on the road", content: "Davren rides with the party.", enabled: true }];
    await ask("/api/lorebooks/lb", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ entries }) });
    const stored = JSON.parse((db.query("SELECT entries FROM lorebooks WHERE id = 'lb'").get() as any).entries);
    expect(stored.find((e: any) => e.id === "e2").added_at).toBeGreaterThan(0);
    expect(stored.find((e: any) => e.id === "e1").added_at).toBe(0);
    expect(stored.find((e: any) => e.id === "e2").recap).toBe(false);
  });

  test("read once per turn of the story, not once per run", async () => {
    party();
    presenceAnswer = "HERE | Davren Baratheon\nAWAY | Tyrion Lannister | the Vale road";
    setSettings({ offstage_per_day: "6" });
    await send("/api/chats/ch/offstage/run", "POST");
    await send("/api/chats/ch/offstage/run", "POST");
    expect(asked().filter((m) => m.includes("For each person in the list")).length).toBe(1);
  });
});

describe("a death, and the world stirred", () => {
  function court() {
    seed();
    db.query("INSERT INTO characters (id, name, created_at) VALUES ('r', 'Robert Baratheon', 1)").run();
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('x1', 'ch', 'j', 0), ('x2', 'ch', 'c', 1), ('x3', 'ch', 'r', 2)").run();
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m2', 'ch', 'assistant', 'Robert Baratheon', 'The boar came out of the thicket, and Robert Baratheon is dead before the sun is down.', 3)").run();
  }

  test("stirring gives the people it touches goals — never the player, never the dead, never 'none' — and records the death it read", async () => {
    court();
    answers = [[
      "GOAL | Cersei Lannister | crown Joffrey before Ned Stark can move | the throne is her son's or her head is forfeit",
      "GOAL | Petyr Baelish | sell Ned Stark to whoever pays best | chaos is a ladder",
      "GOAL | Yvenna Hightower | ride home | she would",
      "GOAL | Robert Baratheon | live | no",
      "GOAL | Varys | none | nothing",
      "DEAD | Robert Baratheon",
      "DEAD | Tywin Lannister",
    ].join("\n")];
    const r = await (await send("/api/chats/ch/offstage/stir", "POST", { what: "King Robert is dead" })).json();
    expect(r.goals).toBe(2);
    const l = await ledger();
    expect(l.goals.filter((g: any) => g.status === "active").map((g: any) => g.who).sort()).toEqual(["Cersei Lannister", "Petyr Baelish"]);
    expect(l.runs[0].kind).toBe("manual stir");
    expect(l.runs[0].goals).toBe(2);
    // Robert is named in the story; Tywin is not, so a reading cannot kill him.
    const dead = db.query("SELECT subject FROM chronicle WHERE kind = 'status' AND field = 'physical' AND title = 'dead'").all() as any[];
    expect(dead.map((d) => d.subject)).toEqual(["Robert Baratheon"]);
  });

  test("a stir reads where the news happened, not whatever scene the story has moved on to", async () => {
    court();
    // The death, early; then a run of other business, the latest of it a confession far away.
    for (let i = 0; i < 6; i++) {
      db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', 'assistant', 'Jaime Lannister', ?, ?)")
        .run(`c${i}`, `At the Gates of the Moon, Jaime confessed before Lord Royce, part ${i}.`, 10 + i);
    }
    answers = ["GOAL | Cersei Lannister | crown Joffrey | the king is dead"];
    await send("/api/chats/ch/offstage/stir", "POST", { what: "King Robert is dead" });
    const asked = JSON.stringify(sent.filter((b) => !b.stream).pop().messages);
    const told = asked.slice(asked.indexOf("Where the story tells of it"), asked.indexOf("Where the story is now"));
    expect(told).toContain("Robert Baratheon is dead before the sun is down");
    expect(told).not.toContain("confessed");
    expect(asked).toContain("Answer only what has happened");
  });

  test("the dead never act, and those who knew hear of it", async () => {
    court();
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, day, created_at) VALUES ('d1', 'ch', 'status', 'Robert Baratheon', 'physical', 'dead', 'steward', 0, 5)").run();
    await goal("Robert Baratheon", "hunt the boar");
    await goal("Cersei Lannister", "crown Joffrey");
    setSettings({ offstage_level: "dynamic", offstage_per_day: "6" });
    presenceAnswer = "HERE | Jaime Lannister\nAWAY | Cersei Lannister | the Red Keep";
    await send("/api/chats/ch/offstage/run", "POST");
    const asked = sent.filter((b) => !b.stream).map((b) => JSON.stringify(b.messages));
    expect(asked.some((m) => m.includes("deciding for: Robert"))).toBe(false);
    expect(asked.find((m) => m.includes("deciding for: Cersei"))).toContain("Robert Baratheon is dead");
  });

  test("who spoke lately is not who is here: the reading decides", async () => {
    court();
    // Cersei wrote the last scene, at court; the reading puts only Jaime with the player.
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m3', 'ch', 'assistant', 'Cersei Lannister', 'In the Red Keep, Cersei poured the wine.', 4)").run();
    presenceAnswer = "HERE | Jaime Lannister\nAWAY | Cersei Lannister | the Red Keep\nAWAY | Robert Baratheon | the Red Keep";
    await send("/api/chats/ch/offstage/run", "POST");
    const asked = sent.filter((b) => !b.stream).map((b) => JSON.stringify(b.messages));
    expect(asked.some((m) => m.includes("deciding for: Cersei") || m.includes("deciding for: Robert"))).toBe(true);
  });

  test("every run is kept, with why nothing happened when nothing did", async () => {
    seed();
    await send("/api/chats/ch/offstage/run", "POST");
    const l = await ledger();
    expect(l.runs.length).toBe(1);
    expect(l.runs[0].kind).toBe("manual");
    expect(l.runs[0].note).toContain("nobody offstage to act");
  });

  test("a goal of 'none' is no goal", () => {
    expect(saysNothing("none")).toBe(true);
    expect(saysNothing("N/A")).toBe(true);
    expect(saysNothing("No new goal.")).toBe(true);
    expect(saysNothing("none of his brothers may know")).toBe(false);
  });
});

describe("goals that end, and are put away", () => {
  const goals = async () => (await ledger()).goals;
  const later = (days: number) => db.query("INSERT INTO chronicle (id, chat_id, kind, span, title, source, created_at) VALUES (?, 'ch', 'time', ?, 'later', 'user', ?)")
    .run(`t${Math.random()}`, days * 1440, Date.now() + days);
  function court() {
    seed();
    setSettings({ offstage_level: "dynamic", offstage_per_day: "6" });
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('x1', 'ch', 'j', 0)").run();
    presenceAnswer = "HERE | Jaime Lannister\nAWAY | Cersei Lannister | the Red Keep";
  }

  test("a goal is done when what they do finishes it — and only if it works", async () => {
    court();
    await goal("Cersei Lannister", "have the septa spread word of Targaryen blood");
    answers = ["CHOOSE | the septa | now\nACT | Cersei has the septa whisper to the High Septon | easy | social\nDONE | have the septa spread word | the High Septon heard it from the septa herself"];
    await send("/api/chats/ch/offstage/run", "POST");
    const [g] = await goals();
    expect(g.status).toBe("achieved");
    expect(g.how).toContain("High Septon");
  });

  test("a plan done does not take its schemer out of the world: she is asked what she turns to next", async () => {
    court();
    await goal("Cersei Lannister", "have the septa spread word of Targaryen blood");
    answers = ["CHOOSE | the septa | now\nACT | Cersei has the septa whisper to the High Septon | easy | social\nDONE | have the septa spread word | the High Septon heard it from the septa herself"];
    await send("/api/chats/ch/offstage/run", "POST");
    // Her only goal is over, and she is not at the table: before, that left nobody offstage to move.
    answers = ["CHOOSE | press it | the rumour is loose\nACT | Cersei writes to her father of the Hightower girl's blood | easy | social\nGOAL | have her father break the match | he listens to proof, not feeling"];
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.acted).toBe(1);
    const asked = JSON.stringify(sent.filter((b) => JSON.stringify(b.messages).includes("You are deciding for:")).at(-1));
    expect(asked).toContain("You are deciding for: Cersei Lannister");
    expect(asked).toContain("What they were after is over: have the septa spread word of Targaryen blood — it came to pass (the High Septon heard it from the septa herself)");
    expect(asked).not.toContain("Nobody has set them an aim");
    expect((await goals()).find((g: any) => g.status === "active")).toMatchObject({ who: "Cersei Lannister", goal: "have her father break the match" });
  });

  test("put away days later, she is still someone the world can move", async () => {
    court();
    await goal("Cersei Lannister", "have the septa spread word of Targaryen blood");
    answers = ["CHOOSE | the septa | now\nACT | Cersei has the septa whisper to the High Septon | easy | social\nDONE | have the septa spread word | it is done"];
    await send("/api/chats/ch/offstage/run", "POST");
    later(4);
    await offstageTurn("ch");
    // Put away: no goals left in the ledger at all.
    expect(await goals()).toEqual([]);
    answers = ["CHOOSE | rest | nothing presses\nACT | Cersei hears petitions | easy | none"];
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.note ?? "").not.toContain("nobody offstage");
    expect(JSON.stringify(sent)).toContain("You are deciding for: Cersei Lannister");
  });

  test("what came to pass is news since a moment — what the author marked done is not", async () => {
    court();
    const before = Date.now() - 1;
    await goal("Cersei Lannister", "have the septa spread word of Targaryen blood");
    await goal("Varys", "keep the peace");
    answers = ["CHOOSE | the septa | now\nACT | Cersei has the septa whisper to the High Septon | easy | social\nDONE | have the septa spread word | the High Septon heard it"];
    await send("/api/chats/ch/offstage/run", "POST");
    const varys = (await goals()).find((g: any) => g.who === "Varys").id;
    await send(`/api/chats/ch/offstage/goal/${varys}`, "POST", { status: "achieved" });
    const r = await (await ask(`/api/chats/ch/offstage/news?since=${before}`)).json();
    expect(r.news.map((n: any) => [n.who, n.goal])).toEqual([["Cersei Lannister", "have the septa spread word of Targaryen blood"]]);
    expect(r.news[0].how).toContain("High Septon");
    expect((await (await ask(`/api/chats/ch/offstage/news?since=${r.now}`)).json()).news).toEqual([]);
  });

  test("a failed attempt finishes nothing", async () => {
    court();
    await goal("Cersei Lannister", "have the septa spread word of Targaryen blood");
    const rnd = Math.random;
    Math.random = () => 0;               // the worst roll there is
    try {
      answers = ["CHOOSE | the septa | now\nACT | Cersei bribes the loyal septa | hard | social\nDONE | have the septa spread word | bribed"];
      await send("/api/chats/ch/offstage/run", "POST");
    } finally { Math.random = rnd; }
    expect((await goals())[0].status).toBe("active");
  });

  test("three days after it came to pass, it is in the chat's lorebook and gone from the ledger", async () => {
    court();
    await goal("Cersei Lannister", "crown Joffrey");
    const id = (await goals())[0].id;
    await send(`/api/chats/ch/offstage/goal/${id}`, "POST", { status: "achieved", how: "the Gold Cloaks turned" });
    later(2);
    expect((await goals())[0].leaves).toBe(1);
    later(1);
    expect(await goals()).toEqual([]);
    const book = db.query(`SELECT lorebooks.entries FROM lorebooks JOIN lorebook_links ON lorebook_links.book_id = lorebooks.id
      WHERE lorebook_links.scope = 'chat' AND lorebook_links.target_id = 'ch'`).get() as any;
    const [entry] = JSON.parse(book.entries);
    expect(entry.comment).toBe("Cersei Lannister: crown Joffrey");
    expect(entry.content).toContain("the Gold Cloaks turned");
    expect(entry.keys).toContain("Cersei");
  });

  test("never into the author's own lorebook linked to the chat: that may be read by other stories", async () => {
    court();
    db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES ('world', 'Westeros', '[]', 1)").run();
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES ('wl', 'world', 'chat', 'ch')").run();
    await goal("Cersei Lannister", "crown Joffrey");
    const id = (await goals())[0].id;
    await send(`/api/chats/ch/offstage/goal/${id}`, "POST", { status: "achieved", how: "the Gold Cloaks turned" });
    later(3);
    await goals();
    expect((db.query("SELECT entries FROM lorebooks WHERE id = 'world'").get() as any).entries).toBe("[]");
    const own = db.query("SELECT entries FROM lorebooks WHERE name LIKE '% — what came to pass%'").get() as any;
    expect(JSON.parse(own.entries)[0].comment).toBe("Cersei Lannister: crown Joffrey");
  });

  test("keyed to the person, never to a title; and a goal given up before ends were dated is still put away", async () => {
    court();
    await goal("Ser Arys Oakheart", "keep his vows");
    const id = (await goals())[0].id;
    await send(`/api/chats/ch/offstage/goal/${id}`, "POST", { status: "achieved" });
    await goal("Bronze Yohn Royce", "a lever against the Lannisters");
    const old = (await goals()).find((g: any) => g.who === "Bronze Yohn Royce").id;
    // Given up the old way: no day on the change.
    db.query("INSERT INTO chronicle (id, chat_id, kind, title, visibility, source, data, created_at) VALUES ('old1', 'ch', 'agenda', '', 'private', 'user', ?, ?)")
      .run(JSON.stringify({ of: old, status: "abandoned" }), Date.now());
    later(3);
    expect(await goals()).toEqual([]);
    const book = db.query("SELECT entries FROM lorebooks").get() as any;
    expect(JSON.parse(book.entries)[0].keys).toEqual(["Ser Arys Oakheart", "Arys"]);
  });

  test("one given up is cleared, not made lore; and with the switch off, nothing is put away", async () => {
    court();
    await goal("Cersei Lannister", "poison the girl");
    await send(`/api/chats/ch/offstage/goal/${(await goals())[0].id}`, "POST", { status: "abandoned" });
    setSettings({ goal_archive: "0" });
    later(5);
    expect((await goals()).length).toBe(1);
    setSettings({ goal_archive: "1" });
    expect(await goals()).toEqual([]);
    expect(db.query("SELECT COUNT(*) n FROM lorebooks").get()).toEqual({ n: 0 });
  });

  test("Remove takes a goal out at once; Clear takes every ended one", async () => {
    court();
    await goal("Cersei Lannister", "crown Joffrey");
    await goal("Petyr Baelish", "sell Ned");
    await goal("Varys", "watch");
    const [a, b] = await goals();
    expect((await send(`/api/chats/ch/offstage/goal/${a.id}`, "DELETE")).status).toBe(200);
    await send(`/api/chats/ch/offstage/goal/${b.id}`, "POST", { status: "abandoned" });
    expect((await (await send("/api/chats/ch/offstage/goals/clear", "POST")).json()).cleared).toBe(1);
    expect((await goals()).map((g: any) => g.who)).toEqual(["Varys"]);
  });
});

// The invitation is the gate (D-0047): what is to reach the story is let in first, as the author would.
const letIn = async () => { for (const n of (await ledger()).news) if (n.state === "travelling" && !n.accepted) await send(`/api/chats/ch/offstage/news/${n.id}`, "POST", { action: "now" }); };

describe("what is done offstage reaches the story", () => {
  const later = (days: number) => db.query("INSERT INTO chronicle (id, chat_id, kind, span, title, source, created_at) VALUES (?, 'ch', 'time', ?, 'later', 'user', ?)")
    .run(`t${Math.random()}`, days * 1440, Date.now() + days);
  const coming = async () => (await ledger()).news;
  function court(reach = "50") {
    seed();
    setSettings({ offstage_level: "dynamic", offstage_per_day: "6", news_reach: reach, news_wrong: "0" });
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('x1', 'ch', 'j', 0)").run();
    presenceAnswer = "HERE | Jaime Lannister\nAWAY | Cersei Lannister | the Red Keep";
  }
  // Someone at court with something to do, so there is someone to act.
  const plotting = () => goal("Cersei Lannister", "keep the court in hand");
  const DECREE = "CHOOSE | the decree | now\nACT | Cersei has the small council name a new Master of Coin | easy | none\nREACHES | a raven from King's Landing | the small council has a new Master of Coin, a Lannister man | 4";
  const BOUNTY = "CHOOSE | the bounty | now\nACT | Cersei puts a price on Yvenna Hightower's head | easy | social\nREACHES | sellswords on the road | three hard men ride into the yard asking after a Hightower girl with a price on her | 2";

  test("word of something far off travels, and comes in when its days are up", async () => {
    court("100");
    await plotting();
    answers = [DECREE];
    await send("/api/chats/ch/offstage/run", "POST");
    const [n] = await coming();
    expect([n.mode, n.state, n.in]).toEqual(["word", "travelling", 4]);
    expect(await narrator()).not.toContain("Master of Coin");
    later(4);
    await letIn();
    expect(await narrator()).toContain("News reaches the player's character");
    expect(await narrator()).toContain("a new Master of Coin");
  });

  test("with the dial at nothing, word that does not touch the player stays where it was", async () => {
    court("0");
    await plotting();
    answers = [DECREE];
    await send("/api/chats/ch/offstage/run", "POST");
    expect(await coming()).toEqual([]);
  });

  test("what lands on the player's character plays out as a scene — whatever the dial", async () => {
    court("0");
    await plotting();
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    const [n] = await coming();
    expect([n.mode, n.in]).toEqual(["scene", 2]);
    later(2);
    await letIn();
    const told = await narrator();
    expect(told).toContain("Play this out now");
    expect(told).toContain("three hard men ride into the yard");
  });

  test("a reply that brings it in has brought it; one that does not, four times, lets it go", async () => {
    court();
    await plotting();
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    later(2);
    await letIn();
    story = "Three hard men ride into the yard, asking after a Hightower girl, and the price on her head is the first thing they say.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We rest." })).text();
    expect((await coming())[0].state).toBe("arrived");

    court();
    await plotting();
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    later(2);
    await letIn();
    story = "The fire burned low and nobody spoke of anything much.";
    // Missed: still on its way, and after two misses the narrator is told this reply is the one.
    for (let i = 0; i < 2; i++) await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We wait." })).text();
    expect((await coming())[0].state).toBe("travelling");
    expect(await narrator()).toContain("This has waited long enough: open this reply with it.");
    // Let go only after eight replies that would not take it up.
    for (let i = 0; i < 6; i++) await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We wait." })).text();
    expect((await coming())[0].state).toBe("lost");
    story = "The court is quiet.";
  });

  test("told in the narrator's own words, it has still arrived", async () => {
    court();
    await plotting();
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    later(2);
    await letIn();
    // Not the news's own sentence: other words, the same matter — riders, a Hightower, a price.
    story = "Dust on the road: three riders, hard-faced, came into the yard. The captain asked loudly after the Hightower woman, and named the price someone had set on her.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We rest." })).text();
    expect((await coming())[0].state).toBe("arrived");
    story = "The court is quiet.";
  });

  test("brought in, it stays brought in when a typo in that reply is fixed — and goes back on the road if it is written out", async () => {
    court();
    await plotting();
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    later(2);
    await letIn();
    story = "Three hard men ride into the yard, asking after a Hightower girl, and the price on her head is the frist thing they say.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We rest." })).text();
    expect((await coming())[0].state).toBe("arrived");
    const reply = db.query("SELECT id, content FROM messages WHERE role = 'assistant' ORDER BY created_at DESC, rowid DESC LIMIT 1").get() as any;
    await send(`/api/messages/${reply.id}`, "PUT", { content: reply.content.replace("frist", "first") });
    expect((await coming())[0].state).toBe("arrived");
    // Written over, and still bringing them in: still brought in.
    await send(`/api/messages/${reply.id}`, "PUT", { content: "Dust on the road, and then three hard men in the yard, asking loudly after a Hightower girl — the price on her head was the first thing they said, and the last." });
    expect((await coming())[0].state).toBe("arrived");
    await send(`/api/messages/${reply.id}`, "PUT", { content: "The fire burned low and nobody spoke of anything much." });
    expect((await coming())[0].state).toBe("travelling");
    story = "The court is quiet.";
  });

  test("and a reply that let it go by, a typo fixed, has still let it go by", async () => {
    court();
    await plotting();
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    later(2);
    await letIn();
    story = "The fire burned low and nobody spoke of anythign much.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We wait." })).text();
    const tries = async () => (db.query("SELECT data FROM chronicle WHERE kind = 'news' AND undone_at IS NULL").get() as any) && JSON.parse((db.query("SELECT data FROM chronicle WHERE kind = 'news' AND undone_at IS NULL").get() as any).data).tries;
    expect(await tries()).toBe(1);
    const reply = db.query("SELECT id, content FROM messages WHERE role = 'assistant' ORDER BY created_at DESC, rowid DESC LIMIT 1").get() as any;
    await send(`/api/messages/${reply.id}`, "PUT", { content: reply.content.replace("anythign", "anything") });
    expect(await tries()).toBe(1);
    expect((await coming())[0].state).toBe("travelling");
    // Written over, and still not bringing it in: still a chance let go by.
    await send(`/api/messages/${reply.id}`, "PUT", { content: "Rain all evening. Brienne mended a strap by the fire and said nothing about anything." });
    expect(await tries()).toBe(1);
    // And written in: the reply has brought it after all.
    await send(`/api/messages/${reply.id}`, "PUT", { content: "Three hard men ride into the yard, asking after a Hightower girl, and the price on her head is the first thing they say." });
    expect((await coming())[0].state).toBe("arrived");
    story = "The court is quiet.";
  });

  test("brought in, it stays brought in when the Steward reads that reply", async () => {
    court();
    setSettings({ steward_on: "1", steward_every: "1" });
    await plotting();
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    later(2);
    await letIn();
    story = "Three hard men ride into the yard, asking after a Hightower girl, and the price on her head is the first thing they say.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We rest." })).text();
    // The Steward reads that reply again, and its answer replaces its own earlier reading of it — not a swipe.
    await new Promise((r) => setTimeout(r, 200));
    db.query("UPDATE chats SET steward_at = 0 WHERE id = 'ch'").run();
    const inner = globalThis.fetch;
    globalThis.fetch = (async (u: any, init: any) => JSON.stringify(JSON.parse(init.body).messages).includes("You keep the records")
      ? Response.json({ choices: [{ message: { content: 'TIME | an hour | "Three hard men ride into the yard"' } }] }) : inner(u, init)) as any;
    // Read now, as the button does: the Steward reads them again, whatever its last try came to.
    await send("/api/chats/ch/steward/now", "POST", {});
    // It did read them, and its reading stood: so its earlier one of that reply was replaced.
    expect((db.query("SELECT problem FROM steward_runs ORDER BY created_at DESC LIMIT 1").get() as any).problem).toBe("");
    expect((await coming())[0].state).toBe("arrived");
    story = "The court is quiet.";
  });

  test("whether word arrives as a scene is in what was done and heard, not in what the one doing it wants", async () => {
    court("100");
    // Varys wants to know Jaime's plans — but word of his spies far off is word, not a scene in front of her.
    await goal("Varys", "learn what Jaime plans");
    presenceAnswer = "HERE | Jaime Lannister\nAWAY | Varys | the Red Keep\nAWAY | Cersei Lannister | the Red Keep";
    answers = ["CHOOSE | it | x\nACT | Varys sends more little birds north | easy | social\nREACHES | travellers' talk | that the Spider's birds are thick in the north this season | 1",
      "CHOOSE | NOTHING | x\nACT | rests | easy | none"];
    await send("/api/chats/ch/offstage/run", "POST");
    const word = (await coming()).find((n: any) => /Spider's birds/.test(n.told));
    expect(word?.mode).toBe("word");
  });

  // I-W26, repair 4: what lands on the people with her comes to her as word of it, not as an encounter in her scene.
  test("what lands on someone with her still comes, whatever the dial, but as word — only what is aimed at her is a scene", async () => {
    court("0");
    await plotting();
    answers = ["CHOOSE | it | x\nACT | Cersei writes to Jaime Lannister ordering him home to the Rock | easy | none\nREACHES | a raven | a letter in Cersei's hand bids Jaime Lannister come home to the Rock | 2"];
    await send("/api/chats/ch/offstage/run", "POST");
    const [n] = await coming();
    expect([n.mode, n.touches]).toEqual(["word", true]);
  });

  // I-W26, repairs 1 and 2: a letter says what it says; what was only true on the way stops being said once it arrives.
  test("only a fact of something on its way is the kind that arrives", () => {
    for (const f of ["a note from the queen is on its way to Yvenna", "riders are bound for Oldtown", "a letter has been sent north"]) expect(factInTransit(f)).toBe(true);
    for (const f of ["Ser Gregor is under arrest", "the small council has a new Master of Coin"]) expect(factInTransit(f)).toBe(false);
  });

  test("a fact that was the letter on its way is retired when the letter arrives, and kept in the ledger", async () => {
    court("0");
    await plotting();
    answers = ["CHOOSE | it | x\nACT | Cersei writes Yvenna Hightower a courteous note asking after her health | easy | none\nFACT | a note from the queen is on its way to Yvenna\nREACHES | a rider | a rider brings Yvenna a courteous note from the queen asking after her health | 1"];
    await send("/api/chats/ch/offstage/run", "POST");
    expect(decided() ? JSON.stringify(decided().messages) : "").toContain("a courteous note stays courteous");
    const [n] = await coming();
    expect(n.mode).toBe("scene");
    expect(await narrator()).toContain("a note from the queen is on its way");
    later(1);
    await letIn();
    expect(await narrator()).toContain("says what it was written to say, in its own tone");
    story = "A rider brings Yvenna a courteous note from the queen, asking after her health.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We rest." })).text();
    story = "The court is quiet.";
    expect((await coming())[0].state).toBe("arrived");
    expect(await narrator()).not.toContain("a note from the queen is on its way");
    const facts = (await ledger()).told.facts;
    expect(facts).toEqual([expect.objectContaining({ text: "a note from the queen is on its way to Yvenna", overtaken: true })]);
  });

  test("the same event is queued once, and played once", async () => {
    court();
    await plotting();
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    // She keeps at it the next day: the same word would be sent again, but one is already on its way.
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    expect((await coming()).filter((n: any) => n.told.includes("three hard men"))).toHaveLength(1);
    // Twins already queued (from before this was checked) are played with it, not over again.
    const [first] = await coming();
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, body, data, visibility, source, created_at, day) VALUES ('tw', 'ch', 'news', 'Cersei Lannister', ?, '', ?, 'private', 'offstage', ?, 0)")
      .run(first.told, JSON.stringify({ due: 0, state: "travelling", tries: 0, mode: "scene" }), Date.now());
    later(2);
    await letIn();
    story = "Three hard men ride into the yard, asking after a Hightower girl, and the price on her head is the first thing they say.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We rest." })).text();
    expect((await coming()).filter((n: any) => n.told.includes("three hard men")).map((n: any) => n.state)).toEqual(["arrived", "arrived"]);
    story = "The court is quiet.";
  });

  test("the reply that brought it in, swiped away: it never came, and is on its way again", async () => {
    court();
    await plotting();
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    later(2);
    await letIn();
    story = "Three hard men ride into the yard, asking after a Hightower girl, and the price on her head is the first thing they say.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "reply", content: "We rest." })).text();
    expect((await coming())[0].state).toBe("arrived");
    story = "Nothing came up the road all day.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "swipe" })).text();
    expect((await coming())[0].state).toBe("travelling");
    story = "The court is quiet.";
  });

  test("when it is due, the writing line asks — Let it in, Not yet, Skip it — without saying what or whose", async () => {
    court();
    await plotting();
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    const world = async () => (await ask("/api/chats/ch/chronicle")).json();
    // On the road, not yet due: nothing asked.
    expect((await world()).arriving).toBe(null);
    later(2);
    const w = await world();
    expect(w.arriving).toMatchObject({ mode: "scene", first: false });
    expect(JSON.stringify(w.arriving)).not.toContain("hard men");
    expect(JSON.stringify(w.arriving)).not.toContain("Cersei");
    // Not yet: a day on, its patience whole, and not asked about until then.
    await send(`/api/chats/ch/offstage/news/${w.arriving.id}`, "POST", { action: "later" });
    expect((await world()).arriving).toBe(null);
    expect(await narrator()).not.toContain("three hard men");
    later(1);
    expect((await world()).arriving?.id).toBe(w.arriving.id);
    // Let in: it comes with the next reply, and is not asked about again.
    await send(`/api/chats/ch/offstage/news/${w.arriving.id}`, "POST", { action: "now" });
    expect((await world()).arriving).toBe(null);
    expect(await narrator()).toContain("three hard men ride into the yard");
  });

  test("Now brings it in on the next reply; Skip lets it go", async () => {
    court();
    await plotting();
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    const [n] = await coming();
    await send(`/api/chats/ch/offstage/news/${n.id}`, "POST", { action: "now" });
    expect(await narrator()).toContain("three hard men ride into the yard");
    await send(`/api/chats/ch/offstage/news/${n.id}`, "POST", { action: "skip" });
    expect(await narrator()).not.toContain("three hard men");
    expect((await coming())[0].state).toBe("skipped");
  });

  test("news never names who was secretly behind it", () => {
    const d = readDecision("CHOOSE | it | now\nACT | Cersei pays a septa to spread a rumour | uncertain | social\nCLUE | her perfume on the letter\nREACHES | travellers' talk | Cersei Lannister paid a septa to call the girl a Targaryen bastard | 5");
    const r = rule(d, { who: "Cersei Lannister", player: "Yvenna Hightower", protection: "fair", goals: [] });
    expect(r.news).toBe(null);
    expect(r.notes).toContain("the news named who was secretly behind it");
  });
});

describe("everyone at the table wants something", () => {
  let castAnswer = "";
  function table() {
    seed();
    db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('l', 'Locke', 'A Bolton man. Cruel, patient, mercenary.', 1)").run();
    db.query("INSERT INTO characters (id, name, created_at) VALUES ('n', 'Lancel Lannister', 1)").run();
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('x1','ch','j',0,0), ('x2','ch','l',1,0), ('x3','ch','n',2,1)").run();
    // Locke holds the captives in the scene: established by a reading of it (A17), not by being of the chat.
    present("Locke");
    const inner = globalThis.fetch;
    globalThis.fetch = (async (u: any, init: any) => {
      const body = JSON.parse(init.body);
      if (JSON.stringify(body.messages).includes("say what each of its people wants")) {
        sent.push(body);
        return Response.json({ choices: [{ message: { content: castAnswer } }] });
      }
      return inner(u, init);
    }) as any;
  }
  const wants = async () => (await ledger()).goals.filter((g: any) => g.status === "active").map((g: any) => [g.who, g.goal]);

  test("the people in the scene, whom the Offstage never moves, come to want things — and the player never does", async () => {
    table();
    castAnswer = [
      "GOAL | Locke | deliver both captives to Lord Bolton for the best price | the gold, and Bolton's favour",
      "GOAL | Jaime | get Yvenna away from Locke | she is his wife",
      "GOAL | Lancel Lannister | win back his aunt's favour | he is out of it",
      "GOAL | Yvenna Hightower | escape | -",
    ].join("\n");
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(await wants()).toEqual([
      ["Locke", "deliver both captives to Lord Bolton for the best price"],
      ["Jaime Lannister", "get Yvenna away from Locke"],
      ["Lancel Lannister", "win back his aunt's favour"],
    ]);
    expect(r.note).toContain("3 of the cast came to want something");
    // One reading for the whole table, which knew who is with the player and who is away.
    const read = JSON.stringify(sent.filter((b) => JSON.stringify(b.messages).includes("say what each of its people wants")));
    expect(read).toContain("Locke — in the scene with Yvenna Hightower");
    expect(read).toContain("Lancel Lannister — away from the scene");
    expect(read).not.toContain("- Yvenna Hightower —");
  });

  test("what the cast came to want, read from a scene, goes with that scene when it is swiped", async () => {
    table();
    castAnswer = "GOAL | Locke | deliver both captives to Lord Bolton for the best price | the gold";
    await send("/api/chats/ch/offstage/run", "POST");
    expect(await wants()).toEqual([["Locke", "deliver both captives to Lord Bolton for the best price"]]);
    story = "The court gathered, and Locke was not among them.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "swipe" })).text();
    expect(await wants()).toEqual([]);
  });

  test("a line that says someone's aim is done but names nothing of it does not end it", async () => {
    table();
    await send("/api/chats/ch/offstage/goal", "POST", { who: "Locke", goal: "deliver both captives to Lord Bolton", why: "" });
    castAnswer = "DONE | Locke | The silence at the table was not the polite sort; it was the heavy quiet of a room where a secret had been dragged into the light.";
    await send("/api/chats/ch/offstage/run", "POST");
    expect((await ledger()).goals.find((g: any) => g.who === "Locke").status).toBe("active");
    castAnswer = "DONE | Locke | both captives handed to Bolton's men at the gate";
    await send("/api/chats/ch/offstage/run", "POST");
    expect((await ledger()).goals.find((g: any) => g.who === "Locke").status).toBe("achieved");
  });

  test("someone of the cast tracked elsewhere is told to the cast reading as away, not as in the scene with her", async () => {
    table();
    const st = (id: string, who: string, where: string) => db.query(`INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, visibility, created_at) VALUES (?, 'ch', 'status', ?, 'location', ?, 'steward', 'table', 5)`).run(id, who, where);
    st("l1", "Yvenna Hightower", "on the bench by the fire in the inn");
    st("l2", "Locke", "in the dungeons beneath the Dreadfort");
    castAnswer = "NONE";
    await send("/api/chats/ch/offstage/run", "POST");
    const read = JSON.stringify(sent.filter((b) => JSON.stringify(b.messages).includes("say what each of its people wants")));
    expect(read).toContain("Locke — away from the scene");
    expect(read).not.toContain("Locke — in the scene");
  });

  test("the story plays the aims of those in the scene, as motive; those away stay in the ledger", async () => {
    table();
    castAnswer = "GOAL | Locke | deliver both captives to Lord Bolton for the best price | the gold\nGOAL | Lancel Lannister | win back his aunt's favour | he is out of it";
    await send("/api/chats/ch/offstage/run", "POST");
    const told = await narrator();
    expect(told).toContain("What drives the people in the scene");
    expect(told).toContain("Locke's aim: deliver both captives to Lord Bolton for the best price");
    expect(told).toContain("never state it in the telling");
    expect(told).not.toContain("win back his aunt's favour");
  });

  // I-W26, repair 3: an aim informs; it does not demand a step every reply. And one aim said twice is said once.
  test("an aim is told as theirs to pursue or to wait on, and an aim held twice in other words is told once", async () => {
    table();
    castAnswer = "GOAL | Locke | deliver both captives to Lord Bolton for the best price | the gold";
    await send("/api/chats/ch/offstage/run", "POST");
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, source, visibility, data, created_at) VALUES ('dup', 'ch', 'agenda', 'Locke', 'Deliver both captives to Lord Bolton, for the best price.', 'offstage', 'private', '{}', ?)").run(Date.now());
    const told = await narrator();
    // Both are held in the ledger; the story is told the one.
    expect((await ledger()).goals.filter((g: any) => g.who === "Locke" && g.status === "active")).toHaveLength(2);
    expect(told).toContain("Locke's aim: deliver both captives to Lord Bolton for the best price");
    expect(told).not.toContain("Lord Bolton, for the best price");
    expect(told).toContain("or they may wait, watch, reconsider, keep it hidden, or simply go about their day");
    expect(told).not.toContain("rather than wait on the player");
  });

  test("an aim the story has finished is ended, and they are given the next", async () => {
    table();
    castAnswer = "GOAL | Locke | take the Lannister and the girl alive | Bolton wants them";
    await send("/api/chats/ch/offstage/run", "POST");
    castAnswer = "DONE | Locke | take the Lannister and the girl alive | both are bound on his horses\nGOAL | Locke | get them to Harrenhal before Lannister riders find him | the road is long";
    await send("/api/chats/ch/offstage/run", "POST");
    const goals = (await ledger()).goals.filter((g: any) => g.who === "Locke");
    expect(goals.map((g: any) => [g.goal, g.status])).toEqual([
      ["take the Lannister and the girl alive", "achieved"],
      ["get them to Harrenhal before Lannister riders find him", "active"],
    ]);
  });

  test("not on every long day's turn: once a day, and when run by hand", async () => {
    table();
    castAnswer = "GOAL | Locke | deliver both captives to Lord Bolton | the gold";
    await send("/api/chats/ch/offstage/run", "POST");
    const asked = () => sent.filter((b) => JSON.stringify(b.messages).includes("say what each of its people wants")).length;
    expect(asked()).toBe(1);
    // A long day's turn, after twenty messages: the world moves, the cast is not read again.
    for (let i = 0; i < 21; i++) db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', 'user', '', 'On.', ?)").run(`z${i}`, Date.now() + 10_000 + i);
    db.query("UPDATE chats SET offstage_day = 0 WHERE id = 'ch'").run();
    await offstageTurn("ch");
    expect(db.query("SELECT kind FROM offstage_runs WHERE chat_id = 'ch' ORDER BY created_at").all().map((x: any) => x.kind)).toEqual(["manual", "midday"]);
    expect(asked()).toBe(1);
  });
});

describe("a request that never answers does not hold the chat", () => {
  test("every background request goes out with a time limit", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    const signals: any[] = [];
    globalThis.fetch = (async (_u: any, init: any) => { signals.push(init.signal); return Response.json({ choices: [{ message: { content: "" } }] }); }) as any;
    await send("/api/chats/ch/offstage/run", "POST");
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((s) => s instanceof AbortSignal)).toBe(true);
  });

  test("timed out, the run ends and says so — and the next run is not refused as 'already going'", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    globalThis.fetch = (async () => { throw new DOMException("The operation timed out.", "TimeoutError"); }) as any;
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.error).toContain("had not answered after 4 minutes, and was given up on");
    answers = [];
    globalThis.fetch = (async (_u: any, init: any) => { sent.push(JSON.parse(init.body)); return Response.json({ choices: [{ message: { content: "CHOOSE | it | x\nACT | writes to the High Septon | easy | social" } }] }); }) as any;
    const again = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(again.note ?? "").not.toContain("already taking its turn");
    expect(again.acted).toBe(1);
  });

  test("a run truly under way still keeps a second one out — and says when it began", async () => {
    seed();
    await goal("Cersei Lannister", "stop the wedding");
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    globalThis.fetch = (async () => { await held; return Response.json({ choices: [{ message: { content: "" } }] }); }) as any;
    const first = send("/api/chats/ch/offstage/run", "POST");
    await new Promise((r) => setTimeout(r, 20));
    const second = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(second.note).toContain("already taking its turn — it began moments ago");
    release();
    await first;
  });
});

describe("word of it, however the model writes the line", () => {
  const reach = (line: string) => readDecision(`CHOOSE | x | y\nACT | does it | easy | none\n${line}`).reaches;

  test("the travel time is found wherever it was put, spelled out or not", () => {
    // Lines as a model wrote them in a real chat: in the wrong order, the news itself read as "seven days".
    expect(reach("REACHES | sailors' talk in ports of ships gathering at Dragonstone | seven days | that Stannis is gathering ships"))
      .toEqual({ how: "sailors' talk in ports of ships gathering at Dragonstone", told: "that Stannis is gathering ships", days: 7 });
    expect(reach("REACHES | travellers' talk along the roads | in about 10 days | that the Hand has fled the city")!.days).toBe(10);
    expect(reach("REACHES | a raven | that Lord Tywin rides north | 3")).toEqual({ how: "a raven", told: "that Lord Tywin rides north", days: 3 });
    expect(daysIn("a fortnight")).toBe(14);
    expect(daysIn("about a week")).toBe(7);
    expect(daysIn("that the king is dead")).toBeNull();
  });

  test("the line's own instructions echoed back are taken off; a dash, or 'none of this…', is no news", () => {
    expect(reach("REACHES | how word of it would reach the player's character where they are — she is in the Dreadfort | the white cloak is gone from him | 1")!.how)
      .toBe("she is in the Dreadfort");
    expect(reach("REACHES | none of this leaves the room — she is simply abed | — | 2")).toBeFalsy();
    expect(saysNothing("—")).toBe(true);
    expect(saysNothing("…")).toBe(true);
  });
});

describe("the ripple: what is done offstage is felt where the player's character is", () => {
  let rippleAnswer = "";
  let rippleAsks = 0;
  function court() {
    seed();
    setSettings({ offstage_level: "dynamic", offstage_per_day: "6", news_reach: "50" });
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('x1', 'ch', 'j', 0)").run();
    presenceAnswer = "HERE | Jaime Lannister\nAWAY | Cersei Lannister | the Red Keep";
    rippleAsks = 0;
    const inner = globalThis.fetch;
    globalThis.fetch = (async (u: any, init: any) => {
      const body = JSON.parse(init.body);
      if (JSON.stringify(body.messages).includes("You trace what people did out of sight")) {
        rippleAsks++;
        sent.push(body);
        return Response.json({ choices: [{ message: { content: rippleAnswer } }] });
      }
      return inner(u, init);
    }) as any;
  }
  // A plot that names neither Yvenna nor anyone with her: before, it stayed in the ledger.
  const PLOT = "CHOOSE | the stables | quiet\nACT | Cersei has the Lannister quartermaster withhold Jaime's horses and pay from the westerlands | easy | social\nFACT | the westerlands stewards will send no more horses or silver to Jaime";
  const coming = async () => (await (await ask("/api/chats/ch/offstage")).json()).news;

  test("a plot that never named her is traced to her scene, and queued to play out there", async () => {
    court();
    await goal("Cersei Lannister", "bring Jaime to heel");
    answers = [PLOT];
    rippleAnswer = "LANDS | 1 | a Lannister rider arrives with word that no more horses or coin will come from the West, and the grooms look to Jaime for orders he cannot pay for | 1";
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.note).toContain("1 thing done offstage is on its way to your scene");
    const [n] = await coming();
    expect(n).toMatchObject({ mode: "scene", from: "Cersei Lannister", state: "travelling", in: 1 });
    // Asked with both sides in view: what was done, and where she is.
    const asked = JSON.stringify(sent.filter((b) => JSON.stringify(b.messages).includes("You trace what people did out of sight")).at(-1));
    expect(asked).toContain("withhold Jaime's horses");
    expect(asked).toContain("with Jaime Lannister");
  });

  test("a failed tracing leaves the plot to be traced again — not marked done (D-0041)", async () => {
    court();
    await goal("Cersei Lannister", "bring Jaime to heel");
    answers = [PLOT];
    rippleAnswer = "";
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.note).toContain("The ripple could not be read");
    const plots = db.query("SELECT data FROM chronicle WHERE chat_id = 'ch' AND kind = 'offstage'").all() as any[];
    expect(plots.length).toBeGreaterThan(0);
    expect(plots.every((p) => !JSON.parse(p.data || "{}").rippled)).toBe(true);
  });

  test("told who is really with her, and where the one who did it is: not every member of the chat at her side", async () => {
    court();
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('x2', 'ch', 'c', 1)").run();
    const st = (id: string, who: string, where: string) => db.query(`INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, visibility, created_at) VALUES (?, 'ch', 'status', ?, 'location', ?, 'steward', 'table', 5)`).run(id, who, where);
    st("l1", "Yvenna Hightower", "on the bench by the fire in the inn");
    st("l2", "Jaime Lannister", "on the bench beside Yvenna");
    st("l3", "Cersei Lannister", "the Red Keep, in her solar");
    await goal("Cersei Lannister", "bring Jaime to heel");
    answers = [PLOT];
    rippleAnswer = "NONE";
    await send("/api/chats/ch/offstage/run", "POST");
    const asked = JSON.stringify(sent.filter((b) => JSON.stringify(b.messages).includes("You trace what people did out of sight")).at(-1));
    expect(asked).toContain("with Jaime Lannister");
    expect(asked).not.toMatch(/with Jaime Lannister, Cersei Lannister|with Cersei Lannister/);
    expect(asked).toContain("Cersei Lannister (at the Red Keep, in her solar)");
  });

  test("what the scene already shows happening is not queued to come after it", async () => {
    court();
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m2', 'ch', 'assistant', 'Jaime Lannister', 'In the yard the grooms turned from Jaime, for no horses or coin had come from the West, and the Lannister rider who said so stood by the gate.', 3)").run();
    await goal("Cersei Lannister", "bring Jaime to heel");
    answers = [PLOT];
    rippleAnswer = "LANDS | 1 | a Lannister rider at the gate says no horses or coin will come from the West, and the grooms turn from Jaime | 1";
    await send("/api/chats/ch/offstage/run", "POST");
    expect(await coming()).toEqual([]);
  });

  test("but what only shares the scene's people and places — half its words, not most — is still to come", async () => {
    court();
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m2', 'ch', 'assistant', 'Jaime Lannister', 'In the yard the grooms turned from Jaime, for no horses or coin had come from the West, and the Lannister rider who said so stood by the gate.', 3)").run();
    await goal("Cersei Lannister", "bring Jaime to heel");
    answers = [PLOT];
    rippleAnswer = "LANDS | 1 | a Lannister rider says Cersei has seized the river fords and the grooms' horses | 1";
    await send("/api/chats/ch/offstage/run", "POST");
    expect((await coming()).map((n: any) => n.told)).toEqual(["a Lannister rider says Cersei has seized the river fords and the grooms' horses"]);
  });

  test("a scene meant for where she was goes behind word that can reach her where she is", async () => {
    court();
    const st = (id: string, who: string, where: string) => db.query(`INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, visibility, created_at) VALUES (?, 'ch', 'status', ?, 'location', ?, 'steward', 'table', 50)`).run(id, who, where);
    st("l1", "Yvenna Hightower", "on the Riverlands road, cloaked plain");
    db.query(`INSERT INTO chronicle (id, chat_id, kind, title, body, source, visibility, created_at, data) VALUES
      ('s1', 'ch', 'news', 'In the yard forge the armorer measures Jaime for a new grip', '', 'offstage', 'private', 10, '{"due":0,"state":"travelling","tries":0,"first":true,"mode":"scene","at":"the great hall of the Red Keep"}'),
      ('w1', 'ch', 'news', 'the Riverlords have closed the fords to Hightower riders', 'a rider', 'offstage', 'private', 11, '{"due":0,"state":"travelling","tries":0,"first":true,"mode":"word"}')`).run();
    const told = await narrator();
    expect(told).toContain("closed the fords");
    expect(told).not.toContain("armorer measures Jaime");
  });

  test("when it is due, the narrator plays out the effect — and is never told whose doing it was", async () => {
    court();
    await goal("Cersei Lannister", "bring Jaime to heel");
    answers = [PLOT];
    rippleAnswer = "LANDS | 1 | a Lannister rider arrives with word that no more horses or coin will come from the West | 1";
    await send("/api/chats/ch/offstage/run", "POST");
    await send("/api/chats/ch/chronicle", "POST", { kind: "time", text: "1 day" });
    await letIn();
    const told = await narrator();
    expect(told).toContain("Play this out now");
    expect(told).toContain("a Lannister rider arrives with word that no more horses or coin will come from the West");
    expect(told).not.toContain("Cersei");
  });

  test("each plot is looked at once; the dial at nothing sends none", async () => {
    court();
    await goal("Cersei Lannister", "bring Jaime to heel");
    answers = [PLOT];
    rippleAnswer = "NONE";
    await send("/api/chats/ch/offstage/run", "POST");
    expect(rippleAsks).toBe(1);
    answers = ["CHOOSE | NOTHING | x\nACT | rests | easy | none"];
    await send("/api/chats/ch/offstage/run", "POST");
    // The second run had nothing new that worked: the first plot is not asked about again.
    expect(rippleAsks).toBe(1);

    court();
    setSettings({ news_reach: "0" });
    await goal("Cersei Lannister", "bring Jaime to heel");
    answers = [PLOT];
    rippleAnswer = "LANDS | 1 | a rider comes | 1";
    await send("/api/chats/ch/offstage/run", "POST");
    expect(rippleAsks).toBe(0);
    expect(await coming()).toEqual([]);
  });

  test("whatever it finds, the run says so: on its way, none would reach her, off, or why it failed", async () => {
    court();
    await goal("Cersei Lannister", "bring Jaime to heel");
    answers = [PLOT];
    rippleAnswer = "NONE";
    let r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.note).toContain("Traced 1 plot to your scene — none would reach you yet");
    const l = await (await ask("/api/chats/ch/offstage")).json();
    expect(l.runs[0].note).toContain("none would reach you yet");

    court();
    await goal("Cersei Lannister", "bring Jaime to heel");
    answers = [PLOT];
    rippleAnswer = "";
    r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.note).toContain("The ripple could not be read: Its model sent back an empty answer");

    court();
    setSettings({ news_reach: "0" });
    await goal("Cersei Lannister", "bring Jaime to heel");
    answers = [PLOT];
    r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(r.note).toContain("The ripple is off");
  });

  test("one plot's news is not every plot of that person's that day: her next plot is still traced", async () => {
    court();
    await goal("Cersei Lannister", "bring Jaime to heel");
    // Earlier that day, a plot of hers that sent its own word on to the scene.
    answers = ["CHOOSE | the bounty | now\nACT | Cersei puts a price on Yvenna Hightower's head | easy | social\nREACHES | sellswords on the road | three hard men ride into the yard asking after a Hightower girl | 2"];
    rippleAnswer = "NONE";
    await send("/api/chats/ch/offstage/run", "POST");
    rippleAsks = 0;
    answers = [PLOT];
    rippleAnswer = "LANDS | 1 | a Lannister rider arrives with word that no more horses or coin will come from the West | 1";
    const r = await (await send("/api/chats/ch/offstage/run", "POST")).json();
    expect(rippleAsks).toBe(1);
    expect(r.note).toContain("on its way to your scene");
  });

  test("swiping the reply the plot followed takes its ripple with it", async () => {
    court();
    await goal("Cersei Lannister", "bring Jaime to heel");
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m2', 'ch', 'assistant', 'Jaime Lannister', 'The road went on.', 3)").run();
    answers = [PLOT];
    rippleAnswer = "LANDS | 1 | a Lannister rider arrives with word that no more horses will come | 1";
    await send("/api/chats/ch/offstage/run", "POST");
    expect((await coming()).length).toBe(1);
    story = "Another take on the road.";
    await (await send("/api/chats/ch/generate", "POST", { mode: "swipe" })).text();
    expect((await coming()).filter((n: any) => n.told.includes("no more horses"))).toEqual([]);
    story = "The court is quiet.";
  });
});

describe("who an act is aimed at is read by name, not by house", () => {
  const base = (act: string, harm: string, extra = "") => readDecision(`CHOOSE | it | x\nACT | ${act} | hard | ${harm}${extra}`);
  const o = { who: "Cersei Lannister", player: "Yvenna Hightower", protection: "fair" as const, goals: [], others: ["Emeric Hightower", "Jaime Lannister", "Tyrion Lannister"] };

  test("a blow at her brother is not a blow at her", () => {
    expect(rule(base("sends a man after Emeric Hightower", "grave"), o).threat).toBe(false);
  });

  test("a blow at her that never says her name is still at her: harm in ACT is harm to her", () => {
    expect(rule(base("has the Hand's new wife's wine poisoned", "grave"), o).threat).toBe(true);
    expect(rule(base("has the Hand's new wife's wine poisoned", "grave"), { ...o, protection: "sheltered" }).kind).toBe("dropped");
  });

  test("her house is not her: Hightower riders are an act of someone else's", () => {
    expect(rule(base("Hightower riders seize the ford", "none"), { ...o, who: "Emeric Hightower" }).kind).not.toBe("dropped");
  });

  test("a witness of the same house as the one acting is still a witness", () => {
    const d = base("bribes the archivist", "none", "\nCLUE | a Lannister pin by the shelves\nWITNESS | Tyrion Lannister | a woman in a hood");
    d.difficulty = "uncertain";
    expect(rule(d, o).witness?.who).toBe("Tyrion Lannister");
  });
});

describe("word of it, said", () => {
  test("a REACHES line whose message is a word or two — the days read into it — sends no news", () => {
    const o = { who: "Cersei Lannister", player: "Yvenna Hightower", protection: "fair" as const, goals: [] };
    const junk = readDecision("CHOOSE | it | x\nACT | writes to the river lords | easy | none\nREACHES | a rider | a day");
    expect(rule(junk, o).news).toBeNull();
    const real = readDecision("CHOOSE | it | x\nACT | writes to the river lords | easy | none\nREACHES | a rider | the river lords are summoned to King's Landing | 3");
    expect(rule(real, o).news?.told).toBe("the river lords are summoned to King's Landing");
  });
});

describe("a story that never leaves its first day", () => {
  const talk = (n: number, from = 100) => {
    const add = db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', ?, ?, 'And so it went on.', ?)");
    for (let i = 0; i < n; i++) add.run(`t${from + i}`, i % 2 ? "assistant" : "user", i % 2 ? "Jaime Lannister" : "", Date.now() + from + i);
  };
  const deciding = () => sent.filter((b) => JSON.stringify(b.messages).includes("You are deciding for:")).length;

  test("still gets its turn after a long stretch: before, it waited for a first move that never came", async () => {
    seed();
    await goal("Cersei Lannister", "be rid of the Hightower girl");
    await offstageTurn("ch"); // begins watching: the day is noted, nothing moves yet
    expect((await ledger()).waiting).toEqual({ watching: true, messages: 12 });
    talk(11);
    await offstageTurn("ch");
    expect(deciding()).toBe(0);
    expect((await ledger()).waiting.messages).toBe(1);
    talk(1, 200);
    await offstageTurn("ch");
    expect(deciding()).toBe(1);
  });

  test("a chat already stuck that way moves on its next reply", async () => {
    seed();
    await goal("Cersei Lannister", "be rid of the Hightower girl");
    // Watched since before the world kept when it began: day noted, nothing ever moved, a long story since.
    db.query("UPDATE chats SET offstage_day = 0, offstage_since = 0 WHERE id = 'ch'").run();
    talk(30);
    await offstageTurn("ch");
    expect(deciding()).toBe(1);
  });

  test("not watching yet: said so, and nothing moves on the first look", async () => {
    seed();
    expect((await ledger()).waiting.watching).toBe(false);
    talk(40);
    await offstageTurn("ch");
    expect(deciding()).toBe(0);
    expect((await ledger()).waiting.watching).toBe(true);
  });
});

describe("only someone hears, tells, is blamed or acts", () => {
  const status = (who: string, title: string) =>
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, created_at) VALUES (?, 'ch', 'status', ?, 'physical', ?, 'steward', ?)").run(`st-${who}`, who, title, Date.now());
  const knows = (holder: string, blames = "") =>
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, source, visibility, created_at, data) VALUES (?, 'ch', 'knows', ?, 'A raven quill in the maester''s hearth', 'offstage', 'private', ?, ?)")
      .run(`k-${holder}-${blames}`, holder, Date.now(), JSON.stringify({ of: "x", source: "told", from: "a stable boy", distortion: 10, blames, spreads: true, day: 0, by: ["Cersei Lannister"] }));

  test("an unborn child, and a dragon's bones, are no one: no rumours held, none blamed on them", async () => {
    seed();
    status("Yvenna's unborn babe", "quickening");
    status("Nagga", "a sea dragon's skeleton, ribs like a hall");
    status("Sandor Clegane", "scarred, burned by fire");
    knows("Yvenna's unborn babe");
    knows("Davren Baratheon", "Yvenna's unborn babe");
    knows("Nagga");
    knows("Sandor Clegane");
    const l = await ledger();
    expect(l.whispers.map((k: any) => k.holder).sort()).toEqual(["Davren Baratheon", "Sandor Clegane"]);
    expect(l.whispers.find((k: any) => k.holder === "Davren Baratheon").blames).toBe("");
    expect(l.notPeople.map((n: any) => n.who).sort()).toEqual(["Nagga", "Yvenna's unborn babe"]);
    expect(l.people).not.toContain("Nagga");
    expect(l.people).toContain("Sandor Clegane");
  });

  test("the author's word: set aside as no one, and taken back", async () => {
    seed();
    knows("Nagga");                       // nothing in the record says what Nagga is
    expect((await ledger()).whispers.map((k: any) => k.holder)).toEqual(["Nagga"]);
    await send("/api/chats/ch/offstage/person", "POST", { who: "Nagga", person: false });
    let l = await ledger();
    expect(l.whispers).toEqual([]);
    expect(l.notPeople).toEqual([{ who: "Nagga", byYou: true }]);
    await send("/api/chats/ch/offstage/person", "POST", { who: "Nagga", person: true });
    l = await ledger();
    expect(l.whispers.map((k: any) => k.holder)).toEqual(["Nagga"]);
    expect(l.notPeople).toEqual([]);
    // And the Hound, the Young Wolf: people, whatever their names say.
    const { namedAsThing } = await import("./persons");
    for (const n of ["The Hound", "Robb Stark, the Young Wolf", "the Blackfish", "Grey Wind"]) expect(namedAsThing(n)).toBe(false);
    for (const n of ["Yvenna's unborn babe", "Nagga's bones"]) expect(namedAsThing(n)).toBe(true);
  });

  test("the dead hear nothing and are blamed for nothing: on the record, or set down by the author", async () => {
    seed();
    status("Robert Baratheon", "dead");               // the record has it
    knows("Robert Baratheon");
    knows("Varys", "Robert Baratheon");
    knows("Jon Arryn");                               // died before the story; nothing says so
    let l = await ledger();
    expect(l.whispers.map((k: any) => k.holder).sort()).toEqual(["Jon Arryn", "Varys"]);
    expect(l.whispers.find((k: any) => k.holder === "Varys").blames).toBe("");
    expect((await send("/api/chats/ch/offstage/dead", "POST", { who: "Jon Arryn" })).status).toBe(200);
    l = await ledger();
    expect(l.whispers.map((k: any) => k.holder)).toEqual(["Varys"]);
  });

  test("and no one is given a turn offstage", async () => {
    seed();
    status("Nagga", "a sea dragon's skeleton");
    await goal("Nagga", "be remembered");
    await goal("Cersei Lannister", "stop the wedding");
    await send("/api/chats/ch/offstage/run", "POST");
    await send("/api/chats/ch/offstage/run", "POST");
    const deciding = sent.map((b) => JSON.stringify(b.messages)).filter((m) => m.includes("You are deciding for:")).map((m) => m.match(/You are deciding for: ([^\\.]+?)[.\\\\]/)?.[1]);
    expect(deciding.length).toBeGreaterThan(0);
    expect(deciding.some((d) => d?.startsWith("Cersei"))).toBe(true);
    expect(deciding.some((d) => d?.startsWith("Nagga"))).toBe(false);
  });
});

/**
 * D-0047: the invitation comes before the reply, and is the gate. Asked and not answered, or put off, a development
 * stays offstage — never in the storyteller's prompt, never counted against a reply. Let in while a reply is being
 * written, it is for the next one. Swipes, regenerations and edits neither use it up nor bring it in twice. And
 * nothing else the world does waits on it.
 */
describe("the invitation is the gate (D-0047)", () => {
  const BOUNTY = "CHOOSE | the bounty | now\nACT | Cersei puts a price on Yvenna Hightower's head | easy | social\nREACHES | sellswords on the road | three hard men ride into the yard asking after a Hightower girl with a price on her | 2";
  const BROUGHT = "Three hard men ride into the yard, asking after a Hightower girl, and the price on her head is the first thing they say.";
  const later = (days: number) => db.query("INSERT INTO chronicle (id, chat_id, kind, span, title, source, created_at) VALUES (?, 'ch', 'time', ?, 'later', 'user', ?)")
    .run(`t${Math.random()}`, days * 1440, Date.now() + days);
  const news = async () => (await ledger()).news[0];
  const world = async () => (await ask("/api/chats/ch/chronicle")).json();
  const replies = async (n: number, mode = "reply") => { for (let i = 0; i < n; i++) await (await send("/api/chats/ch/generate", "POST", mode === "reply" ? { mode, content: "We wait." } : { mode })).text(); };
  /** What the storyteller was sent for each reply, in order. */
  const storyPrompts = () => sent.filter((b) => b.stream).map((b) => JSON.stringify(b.messages));
  async function due() {
    seed();
    setSettings({ offstage_level: "dynamic", offstage_per_day: "6", news_reach: "50", news_wrong: "0" });
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('x1', 'ch', 'j', 0)").run();
    presenceAnswer = "HERE | Jaime Lannister\nAWAY | Cersei Lannister | the Red Keep";
    await goal("Cersei Lannister", "keep the court in hand");
    answers = [BOUNTY];
    await send("/api/chats/ch/offstage/run", "POST");
    later(2);
    story = "The fire burned low and nobody spoke of anything much.";
  }
  afterEach(() => { story = "The court is quiet."; });

  test("due and unanswered, it is asked about and stays offstage: not in the prompt, not counted, never let go", async () => {
    await due();
    expect((await world()).arriving).toMatchObject({ mode: "scene", first: false });
    expect(await narrator()).not.toContain("three hard men");
    await replies(10);
    for (const p of storyPrompts()) expect(p).not.toContain("three hard men");
    expect(await news()).toMatchObject({ state: "travelling", accepted: false });
    expect(JSON.parse((db.query("SELECT data FROM chronicle WHERE kind = 'news'").get() as any).data).tries).toBe(0);
    // Still asked about: ignoring it is not an answer.
    expect((await world()).arriving).toMatchObject({ first: false });
  });

  test("a reply that happens to tell it, unasked, has not brought it in: ignoring is not accepting", async () => {
    await due();
    story = BROUGHT;
    await replies(1);
    expect(await news()).toMatchObject({ state: "travelling", accepted: false });
    // Nor does editing an old reply to tell it.
    const reply = db.query("SELECT id FROM messages WHERE role = 'assistant' ORDER BY created_at DESC, rowid DESC LIMIT 1").get() as any;
    await send(`/api/messages/${reply.id}`, "PUT", { content: BROUGHT + " Again." });
    expect(await news()).toMatchObject({ state: "travelling", accepted: false });
  });

  test("Not yet and Skip keep it out; Let it in hands it to the next reply", async () => {
    await due();
    const { id } = (await world()).arriving;
    await send(`/api/chats/ch/offstage/news/${id}`, "POST", { action: "later" });
    await replies(1);
    later(1);
    expect((await world()).arriving?.id).toBe(id);
    await send(`/api/chats/ch/offstage/news/${id}`, "POST", { action: "now" });
    await replies(1);
    expect(storyPrompts().at(-1)).toContain("three hard men");
    expect(storyPrompts().slice(0, -1).some((p) => p.includes("three hard men"))).toBe(false);
  });

  test("let in while a reply is being written: that reply is untouched and not charged; the next one has it", async () => {
    await due();
    const { id } = (await world()).arriving;
    const inner = globalThis.fetch;
    let once = true;
    globalThis.fetch = (async (u: any, init: any) => {
      // Mid-reply, the author answers the bar.
      if (once && JSON.parse(init.body).stream) { once = false; await send(`/api/chats/ch/offstage/news/${id}`, "POST", { action: "now" }); }
      return inner(u, init);
    }) as any;
    story = BROUGHT; // even a reply that happens to tell it is not the one it was let in for
    await replies(1);
    expect(storyPrompts()[0]).not.toContain("three hard men");
    expect(JSON.parse((db.query("SELECT data FROM chronicle WHERE id = ?").get(id) as any).data)).toMatchObject({ state: "travelling", tries: 0, first: true });
    story = "The fire burned low and nobody spoke of anything much.";
    await replies(1);
    expect(storyPrompts()[1]).toContain("three hard men");
  });

  test("swiping, regenerating and editing neither use it up nor bring it in twice", async () => {
    await due();
    const { id } = (await world()).arriving;
    await send(`/api/chats/ch/offstage/news/${id}`, "POST", { action: "now" });
    const d = () => JSON.parse((db.query("SELECT data FROM chronicle WHERE id = ?").get(id) as any).data);
    // A take that lets it go by, swiped four times: one chance, and every take is handed it.
    await replies(1);
    await replies(4, "swipe");
    expect(d()).toMatchObject({ state: "travelling", tries: 1, first: true });
    for (const p of storyPrompts()) expect(p).toContain("three hard men");
    // A take that brings it in; then swiped away for one that does not: back on its way, still let in.
    story = BROUGHT;
    await replies(1, "swipe");
    expect(d().state).toBe("arrived");
    story = "The fire burned low and nobody spoke of anything much.";
    await replies(1, "swipe");
    expect(d()).toMatchObject({ state: "travelling", first: true });
    expect(storyPrompts().at(-1)).toContain("three hard men");
    // Brought in again, then the next reply: arrived once, by one take, and never handed on again.
    story = BROUGHT;
    await replies(1, "swipe");
    expect(d().state).toBe("arrived");
    story = "Morning.";
    await replies(1);
    expect(storyPrompts().at(-1)).not.toContain("three hard men");
    expect((await ledger()).news.filter((n: any) => n.told.includes("three hard men"))).toHaveLength(1);
    // A typo fixed in the reply that brought it: still arrived, once.
    const reply = db.query("SELECT id, content FROM messages WHERE id = ?").get(d().by) as any;
    await send(`/api/messages/${reply.id}`, "PUT", { content: reply.content + " " });
    expect(d().state).toBe("arrived");
    expect((await world()).arriving).toBe(null);
  });

  test("the rest of the world does not wait on it: aims still drive, the Offstage still acts", async () => {
    await due();
    await goal("Jaime Lannister", "get Yvenna out of the city");
    const told = await narrator();
    expect(told).toContain("get Yvenna out of the city");
    expect(told).not.toContain("three hard men");
    const before = (await ledger()).actions.length;
    answers = ["CHOOSE | the council | now\nACT | Cersei summons the small council at dawn | easy | none"];
    await send("/api/chats/ch/offstage/run", "POST");
    expect((await ledger()).actions.length).toBeGreaterThan(before);
  });
});

/**
 * D-0048: which development is asked about is apart from which are available. Ignored for a few replies, an invitation
 * gives way to another waiting and rests; it is never let go for being ignored, and can be let in from the ledger.
 */
describe("an ignored invitation gives way, and is not lost (D-0048)", () => {
  const later = (days: number) => db.query("INSERT INTO chronicle (id, chat_id, kind, span, title, source, created_at) VALUES (?, 'ch', 'time', ?, 'later', 'user', ?)")
    .run(`t${Math.random()}`, days * 1440, Date.now() + days);
  const world = async () => (await ask("/api/chats/ch/chronicle")).json();
  const reply = async (mode = "reply") => (await send("/api/chats/ch/generate", "POST", mode === "reply" ? { mode, content: "We wait." } : { mode })).text();
  const data = (id: string) => JSON.parse((db.query("SELECT data FROM chronicle WHERE id = ?").get(id) as any).data);
  function two() {
    seed();
    db.query(`INSERT INTO chronicle (id, chat_id, kind, subject, title, body, source, visibility, created_at, data) VALUES
      ('a', 'ch', 'news', 'Cersei Lannister', 'three hard men ride into the yard asking after a Hightower girl', 'sellswords', 'offstage', 'private', 10, '{"due":0,"state":"travelling","tries":0,"mode":"scene"}'),
      ('b', 'ch', 'news', 'Mace Tyrell', 'a Tyrell steward rides in with a letter sealed in green wax', 'a rider', 'offstage', 'private', 11, '{"due":0,"state":"travelling","tries":0,"mode":"scene"}')`).run();
    story = "The fire burned low.";
  }
  afterEach(() => { story = "The court is quiet."; });

  test("ignored for three replies, it gives way to the next waiting; still due, still not in any prompt, never let go", async () => {
    two();
    expect((await world()).arriving.id).toBe("a");
    for (let i = 0; i < 2; i++) await reply();
    expect((await world()).arriving.id).toBe("a");
    await reply();
    expect((await world()).arriving.id).toBe("b");
    expect(data("a")).toMatchObject({ state: "travelling", tries: 0 });
    expect(data("a").first).toBeFalsy();
    expect(await narrator()).not.toContain("three hard men");
    expect((await ledger()).news.find((n: any) => n.id === "a")).toMatchObject({ resting: true, accepted: false });
  });

  test("alone, it rests rather than being asked every turn, then comes back", async () => {
    two();
    db.query("UPDATE chronicle SET undone_at = 1 WHERE id = 'b'").run();
    for (let i = 0; i < 3; i++) await reply();
    for (let i = 0; i < 6; i++) { expect((await world()).arriving).toBe(null); await reply(); }
    expect((await world()).arriving?.id).toBe("a");
    expect(data("a").state).toBe("travelling");
  });

  test("swiping one reply is one reply of being ignored, not many", async () => {
    two();
    await reply();
    for (let i = 0; i < 5; i++) await reply("swipe");
    expect(data("a").ignored).toHaveLength(1);
    expect((await world()).arriving.id).toBe("a");
  });

  test("resting, it can still be let in from the ledger, and then reaches the next reply", async () => {
    two();
    for (let i = 0; i < 3; i++) await reply();
    await send("/api/chats/ch/offstage/news/a", "POST", { action: "now" });
    expect(await narrator()).toContain("three hard men");
    expect((await world()).arriving.id).toBe("b");
  });

  test("Not yet puts it off a day with its ignoring forgotten; Skip takes it out of the queue, not out of what happened", async () => {
    two();
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, source, visibility, created_at) VALUES ('act', 'ch', 'offstage', 'Cersei Lannister', 'Cersei puts a price on Yvenna''s head', 'offstage', 'private', 9)").run();
    await reply();
    await send("/api/chats/ch/offstage/news/a", "POST", { action: "later" });
    expect(data("a").ignored).toEqual([]);
    expect((await world()).arriving.id).toBe("b");
    later(1);
    await send("/api/chats/ch/offstage/news/a", "POST", { action: "skip" });
    expect(data("a").state).toBe("skipped");
    expect((await ledger()).actions.map((x: any) => x.what)).toContain("Cersei puts a price on Yvenna's head");
    expect((await world()).arriving.id).toBe("b");
  });
});

