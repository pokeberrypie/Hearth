/**
 * Aims, wherever their holders are (D-0038). One ledger of agenda entries, kept by the Steward from the story's own
 * words and by the Offstage alike; the aims of whoever is being played given to them, here or not; the founding card's
 * own aims when it is that character, not when it narrates; and the daily reading told what a long day held.
 *
 *   bun test src/aims.test.ts
 */
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { db, setSettings, wipe } from "./test-support";

const { app, presenceOf, stewardTurn, offstageTurn, castWantsOf, forgetPresence } = await import("./index");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => app.fetch(new Request(`http://home.test${path}`, init), HOME);
const send = (path: string, method: string, body?: unknown) =>
  ask(path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

const realFetch = globalThis.fetch;
let sent: any[] = [];
let stewardAnswer = "";
let wantsAnswer = "";
let takesAnswer = "";
beforeEach(() => {
  sent = []; stewardAnswer = ""; wantsAnswer = ""; takesAnswer = "";
  globalThis.fetch = (async (_u: any, init: any) => {
    const body = JSON.parse(init.body);
    const all = JSON.stringify(body.messages);
    const say = (content: string) => Response.json({ choices: [{ message: { content } }] });
    if (all.includes("list the people it names who matter")) return say("NONE");
    sent.push(body);
    if (all.includes("You keep the records")) return say(stewardAnswer || "NONE");
    if (all.includes("say what each of its people wants")) return say(wantsAnswer || "NONE");
    if (all.includes("privately makes of what just happened")) return say(takesAnswer || "NONE");
    return say("NONE");
  }) as any;
});
afterAll(() => { globalThis.fetch = realFetch; });

const CH = "ch";
const J = "Ser Jaime Lannister", A = "Ser Arys Oakheart", B = "Brienne of Tarth", G = "The Gamekeeper";
const LETTER = "keep Yvenna's letter safe";
let t = 100;

function seed(mode: "story" | "tabletop", more: Record<string, string> = {}) {
  wipe();
  forgetPresence();
  t = 100;
  setSettings({ mode, story_world: "1", steward_on: "0", steward_every: "1", offstage_level: "off", scene_takes: "0", gossip_level: "court",
    provider: "openrouter", key_openrouter: "sk-proxy", model: "story/model", ...more });
  for (const [id, name, d] of [["g", G, "Runs the table."], ["j", J, "Lord Commander, one-handed."], ["a", A, "A gentle knight."], ["b", B, "A knight of Tarth."]])
    db.query("INSERT INTO characters (id, name, description, created_at) VALUES (?, ?, ?, 1)").run(id, name, d);
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, is_group, turn_order, persona_id, location) VALUES (?, 'g', 'The Roseroad', 1, 1, 1, '', 'y', 'the taproom of the inn at the Honeywine ford')").run(CH);
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('x0', ?, 'g', 0, 0), ('x1', ?, 'j', 1, 0), ('x2', ?, 'a', 2, 0), ('x3', ?, 'b', 3, 0)").run(CH, CH, CH, CH);
  aim("aim-arys", A, LETTER);
  aim("aim-jaime", J, "win back the Queen's favour");
  aim("aim-g", G, "see the old forest replanted");
  reply("j", J, "*Jaime grins at the gate.* Bitterbridge by dark.", "r1");
  player("*Yvenna steps into the taproom of the inn at the Honeywine ford with Arys.*", "u1");
  reply("a", A, "*Arys takes the door, watching the room.*", "r2");
}
function aim(id: string, who: string, goal: string) {
  db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, source, visibility, created_at) VALUES (?, ?, 'agenda', ?, ?, 'offstage', 'private', 2)").run(id, CH, who, goal);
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
/** The ledger as the Story World panel shows it: one source for both systems. */
const goals = async () => ((await (await ask(`/api/chats/${CH}/offstage`)).json()).goals ?? []) as { id: string; who: string; goal: string; status: string; source: string }[];
const statusOf = async (id: string) => (await goals()).find((g) => g.id === id)?.status;
const prompt = async (speaker: string) => JSON.stringify(await (await send(`/api/chats/${CH}/inspect`, "POST", { mode: "reply", guide: "", content: "", speaker })).json()).replace(/\\n/g, "\n");
const drives = (p: string) => (p.split("What drives")[1] ?? "").split(/\n\n|\n# /)[0];
const stewardAsked = () => JSON.stringify(sent.find((b) => JSON.stringify(b.messages).includes("You keep the records"))?.messages ?? "");
const readAgain = () => db.query("UPDATE chats SET steward_at = 0 WHERE id = ?").run(CH);

for (const mode of ["story", "tabletop"] as const) describe(`${mode} mode`, () => {
  describe("the Steward keeps the same ledger as the Offstage", () => {
    test("it is shown the aims held and who may take one up, and ends one only on the story's words", async () => {
      seed(mode, { steward_on: "1" });
      reply("a", A, "*Arys presses the sealed letter into Lord Leyton's own hand. It is delivered, and safe.*", "r3");
      stewardAnswer = `AIM | achieved | 1 | "Arys presses the sealed letter into Lord Leyton's own hand"`;
      await stewardTurn(CH);
      const asked = stewardAsked();
      expect(asked).toContain(`1. ${A}: ${LETTER}`);
      expect(asked).toContain("Most parts change no aim");
      // Wherever they are: Jaime, away, and Brienne, never seen, may take up an aim too.
      expect(asked).toMatch(new RegExp(`AIM new only when one of these people[^.]*${J}[^.]*${B}`));
      expect(await statusOf("aim-arys")).toBe("achieved");
      expect(await statusOf("aim-jaime")).toBe("active");
      const row = entries().find((e) => e.kind === "agenda" && e.source === "steward");
      expect(row.message_id).toBe("r3");
    });

    test("an aim is taken up by someone away, once — read again, the same reading is not counted twice", async () => {
      seed(mode, { steward_on: "1" });
      player("*A rider brings word: at Bitterbridge, Jaime swears he will see the Kingslayer's name made clean before he dies.*", "u2");
      stewardAnswer = `AIM | new | ${J} | clear his name | the oath he swore | "Jaime swears he will see the Kingslayer's name made clean before he dies"`;
      await stewardTurn(CH);
      readAgain();
      await stewardTurn(CH);
      const held = (await goals()).filter((g) => g.who === J && g.status === "active");
      expect(held.map((g) => g.goal).sort()).toEqual(["clear his name", "win back the Queen's favour"]);
      // Reading where someone is takes nothing from the aim: Jaime is still away.
      expect(presenceOf(chat(), entries())(J)).toBe("away");
    });

    test("no duplicate of an aim already held, nothing unquoted, nobody outside the chat's own characters, and silence changes nothing", async () => {
      seed(mode, { steward_on: "1" });
      reply("a", A, "*Arys touches the letter at his breast. He will keep it safe, whatever comes.*", "r3");
      stewardAnswer = [
        `AIM | new | ${A} | keep the letter safe | his oath | "He will keep it safe, whatever comes"`,
        `AIM | new | ${B} | find Lady Sansa | duty | "words that are in no story at all, anywhere"`,
        `AIM | new | Yvenna Hightower | marry well | ambition | "He will keep it safe, whatever comes"`,
      ].join("\n");
      await stewardTurn(CH);
      expect((await goals()).filter((g) => g.status === "active")).toHaveLength(3);
      stewardAnswer = "NONE";
      reply("a", A, "*The fire burns low.*");
      await stewardTurn(CH);
      expect((await goals()).filter((g) => g.status === "active").map((g) => g.id).sort()).toEqual(["aim-arys", "aim-g", "aim-jaime"]);
    });

    test("the private reactions that follow in the same turn do not add the aim the Steward has just recorded", async () => {
      seed(mode, { steward_on: "1", scene_takes: "1" });
      reply("a", A, "*Arys looks at the stair. He will learn who the thin man answers to, before the letter is shown.*", "r3");
      stewardAnswer = [`EVENT | Arys eyes the stair | ${A} | "Arys looks at the stair"`,
        `AIM | new | ${A} | learn who the thin man answers to | caution | "He will learn who the thin man answers to"`].join("\n");
      takesAnswer = `TAKE | ${A} | The thin man worries him.\nAIM | ${A} | learn who the thin man serves | the letter`;
      await stewardTurn(CH);
      expect(sent.some((b) => JSON.stringify(b.messages).includes("privately makes of what just happened"))).toBe(true);
      expect((await goals()).filter((g) => g.who === A && g.status === "active" && /thin man/.test(g.goal))).toHaveLength(1);
    });

    test("an aim the Offstage has already ended is not ended again the other way", async () => {
      seed(mode, { steward_on: "1" });
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, data, source, visibility, created_at) VALUES ('end', ?, 'agenda', ?, '', ?, 'offstage', 'private', 3)")
        .run(CH, A, JSON.stringify({ of: "aim-arys", status: "abandoned" }));
      reply("a", A, "*Arys presses the sealed letter into Lord Leyton's own hand.*", "r3");
      // Offered as held — the Steward is shown only active aims, so its number now names another.
      stewardAnswer = `AIM | achieved | 1 | "Arys presses the sealed letter into Lord Leyton's own hand"`;
      await stewardTurn(CH);
      expect(stewardAsked()).not.toContain(LETTER);
      expect(await statusOf("aim-arys")).toBe("abandoned");
    });

    test("edits, swipes, deletions and regenerations take back what the words gave", async () => {
      // At the table the words are rewritten only where the table allows it (tabletop_edits); locked, nothing moves.
      for (const change of ["locked", "edit", "swipe", "delete"] as const) {
        if (change === "locked" && mode === "story") continue;
        seed(mode, { steward_on: "1", tabletop_edits: change === "locked" ? "0" : "1" });
        reply("a", A, "*Arys presses the sealed letter into Lord Leyton's own hand.*", "r3");
        player("*Yvenna watches, and Jaime, far off, swears to see the Kingslayer's name made clean.*", "u3");
        stewardAnswer = [`AIM | achieved | 1 | "Arys presses the sealed letter into Lord Leyton's own hand"`,
          `AIM | new | ${J} | clear his name | an oath | "Jaime, far off, swears to see the Kingslayer's name made clean"`].join("\n");
        await stewardTurn(CH);
        expect(await statusOf("aim-arys")).toBe("achieved");
        if (change === "edit" || change === "locked") await send("/api/messages/r3", "PUT", { content: "*Arys keeps the letter a while longer.*" });
        if (change === "locked") { expect(await statusOf("aim-arys")).toBe("achieved"); continue; }
        if (change === "swipe") {
          db.query("UPDATE messages SET swipes = ? WHERE id = 'r3'").run(JSON.stringify(["*Arys presses the sealed letter into Lord Leyton's own hand.*", "*Arys keeps the letter a while longer.*"]));
          await send("/api/messages/r3/swipe", "POST", { index: 1 });
        }
        if (change === "delete") await send("/api/messages/r3", "DELETE");
        // The aim the changed words ended is held again; the one taken up in words that stand is still taken up.
        expect(await statusOf("aim-arys")).toBe("active");
        expect((await goals()).some((g) => g.goal === "clear his name" && g.status === "active")).toBe(true);
      }
    });
  });

  describe("aims played wherever their holder is", () => {
    test("the card being played is given its own aims, here or not, without being placed or told anything", async () => {
      seed(mode);
      db.query("INSERT INTO chronicle (id, chat_id, kind, title, source, visibility, created_at, day) VALUES ('ev', ?, 'event', 'a rider went north', 'offstage', 'private', 1, 0)").run(CH);
      db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, data, source, visibility, created_at, day) VALUES ('k', ?, 'knows', ?, 'a rider went north with a sealed letter', ?, 'offstage', 'private', 3, 0)")
        .run(CH, A, JSON.stringify({ of: "ev", source: "told", from: "a carter", distortion: 0, blames: "", spreads: true, day: 0, by: ["a carter"], at: "King's Landing" }));
      const p = await prompt("j");
      expect(p).toContain(`What drives ${J}, who is speaking now, and the people in the scene`);
      expect(drives(p)).toContain("win back the Queen's favour");
      expect(drives(p)).toContain(LETTER);
      expect(presenceOf(chat(), entries())(J)).toBe("away");
      // No one else's aim is his, and nobody here learns his: Brienne's world and the Gamekeeper's stay their own.
      expect(drives(p)).not.toContain("old forest");
      expect(p).toContain("Elsewhere now, or not known to be here");
    });

    test("with the Steward and the Offstage both off, aims still drive whoever is played; nothing new is read", async () => {
      seed(mode);
      expect(drives(await prompt("a"))).toContain(LETTER);
      await stewardTurn(CH);
      await offstageTurn(CH);
      expect(sent.filter((b) => !b.stream)).toEqual([]);
    });
  });
});

describe("the founding card: narrator or itself", () => {
  test("at the table, narrating carries none of its own aims, and its narration does not place it", async () => {
    seed("tabletop");
    reply("g", G, "The fire gutters; the innkeeper sets down two cups.");
    const p = await prompt("g");
    expect(p).not.toContain("old forest");
    expect(presenceOf(chat(), entries())(G)).toBe("unknown");
  });

  test("at the table, once the story brings the Gamekeeper in as a person, its own aims are played", async () => {
    seed("tabletop");
    player("\"Sit with us,\" she says, and The Gamekeeper joins us at the hearth.");
    expect(presenceOf(chat(), entries())(G)).toBe("here");
    expect(drives(await prompt("a"))).toContain("old forest");
  });

  test("in a story the same card is only itself: speaking, its aims are its own", async () => {
    seed("story");
    expect(drives(await prompt("g"))).toContain("old forest");
  });
});

describe("the daily reading of what the cast want", () => {
  test("is told what was recorded earlier in a long day, beyond its last ten messages, and not twice", async () => {
    seed("story", { offstage_level: "balanced" });
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at, day) VALUES ('oath', ?, 'r1', 'event', 'Jaime swears an oath to Yvenna at the gate', 'steward', 'table', 5, 0)").run(CH);
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at, day) VALUES ('door', ?, 'r2', 'event', 'Arys bars the taproom door', 'steward', 'table', 6, 0)").run(CH);
    db.query("INSERT INTO chronicle (id, chat_id, kind, title, source, visibility, created_at, day) VALUES ('plot', ?, 'event', 'Cersei sends a rider in secret', 'offstage', 'private', 7, 0)").run(CH);
    for (let i = 0; i < 10; i++) { player(`*She waits.* (${i})`); reply("a", A, `*Arys waits too.* (${i})`); }
    await castWantsOf(CH);
    const asked = JSON.stringify(sent.find((b) => JSON.stringify(b.messages).includes("say what each of its people wants"))?.messages ?? "");
    expect(asked).toContain("Earlier, since yesterday, as the story's record has it");
    expect(asked).toContain("Jaime swears an oath to Yvenna at the gate");
    expect(asked).toContain("Arys bars the taproom door");
    // A plan made offstage is not the story's record, and stays out of it.
    expect(asked).not.toContain("Cersei sends a rider");
  });

  test("leaves out what its ten messages already show", async () => {
    seed("story", { offstage_level: "balanced" });
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at, day) VALUES ('door', ?, 'r2', 'event', 'Arys bars the taproom door', 'steward', 'table', 6, 0)").run(CH);
    await castWantsOf(CH);
    const asked = JSON.stringify(sent.find((b) => JSON.stringify(b.messages).includes("say what each of its people wants"))?.messages ?? "");
    expect(asked).not.toContain("Earlier, since yesterday");
  });
});

// ---- Timescales across both writers (author's ruling B, 20 Dec; D-0042) ------------------------------------------
describe("short-term, long-term and lifelong aims keep their meaning in every writer", () => {
  const OATH = "see House Lannister answer for Elia";
  /** The number the Steward was shown the lifelong aim under. */
  const lifeNo = () => (new RegExp(`(\\d+)\\. ${A}: ${OATH}`).exec(stewardAsked()) ?? [])[1];
  function lifelong(id = "aim-life", who = A, goal = OATH) {
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, source, visibility, created_at, data) VALUES (?, ?, 'agenda', ?, ?, 'offstage', 'private', 3, ?)")
      .run(id, CH, who, goal, JSON.stringify({ horizon: "lifelong" }));
  }

  test("the Steward is shown each aim's timescale and the lifelong standard", async () => {
    seed("story", { steward_on: "1" });
    lifelong();
    await stewardTurn(CH);
    const asked = stewardAsked();
    expect(asked).toContain(`${A}: ${OATH} (lifelong)`);
    expect(asked).toContain(`${A}: ${LETTER} (goal)`);
    expect(asked).toContain("soon (this moment or scene)");
    expect(asked).toContain("Frustration, doubt, a setback, reluctance");
  });

  test("the Steward cannot end a lifelong aim on a quote of frustration — but can on a lasting reason", async () => {
    seed("story", { steward_on: "1" });
    lifelong();
    reply("a", A, "*Arys slumps on the bench.* I am too tired for vengeance tonight. Let Elia's ghost wait.", "r3");
    stewardAnswer = "NONE";
    await stewardTurn(CH);
    const n = lifeNo();
    expect(n).toBeTruthy();
    readAgain(); sent = [];
    stewardAnswer = `AIM | dropped | ${n} | he gives it up | "I am too tired for vengeance tonight"`;
    await stewardTurn(CH);
    expect(await statusOf("aim-life")).toBe("active");
    // A real change: he swears his life to a new cause, before witnesses, renouncing the old.
    reply("a", A, "*Arys kneels before the septon.* Before the Seven I renounce my oath of vengeance. Elia would not want blood; I will spend my life guarding Yvenna instead.", "r4");
    readAgain();
    stewardAnswer = `AIM | dropped | ${n} | he renounces vengeance before the Seven for a new life's purpose | "Before the Seven I renounce my oath of vengeance"\nAIM | new | 2 | guard Yvenna all his life | lifelong | his renounced oath given a new cause | "I will spend my life guarding Yvenna instead"`;
    await send(`/api/chats/${CH}/steward/now`, "POST", {});
    expect(await statusOf("aim-life")).toBe("dropped");
    const next = entries().find((e) => e.kind === "agenda" && e.source === "steward" && e.title === "guard Yvenna all his life");
    expect(JSON.parse(next.data)).toMatchObject({ horizon: "lifelong" });
  });

  test("an ordinary aim still ends on the story's words alone, and the older line forms are still read", async () => {
    seed("story", { steward_on: "1" });
    reply("a", A, "*Arys presses the sealed letter into Lord Leyton's own hand.*", "r3");
    stewardAnswer = `AIM | achieved | 1 | "Arys presses the sealed letter into Lord Leyton's own hand"\nAIM | new | 2 | find the rider who followed them | he saw the man twice | "Arys presses the sealed letter"`;
    await stewardTurn(CH);
    expect(await statusOf("aim-arys")).toBe("achieved");
    const row = entries().find((e) => e.kind === "agenda" && e.source === "steward" && e.title === "find the rider who followed them");
    expect(JSON.parse(row.data)).toMatchObject({ horizon: "goal" });
  });

  test("the daily reading holds the same standard, and gives a new goal its timescale", async () => {
    seed("story", { offstage_level: "balanced" });
    lifelong();
    wantsAnswer = `DROPPED | ${A} | ${OATH} | he is weary and doubts it tonight\nGOAL | ${J} | reach Oldtown before the wedding | soon | the gates close at dusk`;
    await castWantsOf(CH);
    expect(await statusOf("aim-life")).toBe("active");
    const asked = JSON.stringify(sent.find((b) => JSON.stringify(b.messages).includes("say what each of its people wants"))?.messages ?? "");
    expect(asked).toContain(`${OATH} (lifelong)`);
    expect(asked).toContain("Frustration, doubt, a setback, reluctance");
    // A new goal's timescale, as the daily reading and the stir both read it; the older form still read.
    const { stirGoals } = await import("./index");
    const read = stirGoals(`GOAL | ${B} | reach Oldtown before the wedding | soon | the gates close at dusk\nGOAL | ${G} | replant the old forest | the old trees are gone`,
      { player: "Yvenna Hightower", dead: new Set(), active: [] });
    expect(read).toEqual([
      { who: B, goal: "reach Oldtown before the wedding", why: "the gates close at dusk", horizon: "soon" },
      { who: G, goal: "replant the old forest", why: "the old trees are gone", horizon: "goal" }]);
  });

  test("the storyteller is told which aims are lifelong", async () => {
    seed("story");
    lifelong();
    const p = await prompt("a");
    expect(drives(p)).toContain(`${A}'s lifelong aim`);
    expect(drives(p)).toContain(`${A}'s aim`);
  });

  test("rollback: a swipe that takes back the words takes back the Steward's lifelong change with them", async () => {
    seed("story", { steward_on: "1" });
    lifelong();
    reply("a", A, "*Arys kneels.* Before the Seven I renounce my oath of vengeance, and give my life to a new cause.", "r3");
    stewardAnswer = "NONE";
    await stewardTurn(CH);
    const n = lifeNo();
    readAgain();
    stewardAnswer = `AIM | dropped | ${n} | he renounces vengeance before the Seven for good | "Before the Seven I renounce my oath of vengeance"`;
    await stewardTurn(CH);
    expect(await statusOf("aim-life")).toBe("dropped");
    db.query("UPDATE messages SET swipes = ? WHERE id = 'r3'").run(JSON.stringify(["*Arys kneels.* Before the Seven I renounce my oath of vengeance, and give my life to a new cause.", "*Arys says nothing, and polishes his sword.*"]));
    await send("/api/messages/r3/swipe", "POST", { index: 1 });
    expect(await statusOf("aim-life")).toBe("active");
  });
});

describe("the shared standard itself", () => {
  test("mayEnd: only lifelong aims are held to more", async () => {
    const { mayEnd } = await import("./horizon");
    expect(mayEnd("goal", "abandoned", "")).toBe(true);
    expect(mayEnd("soon", "abandoned", "")).toBe(true);
    expect(mayEnd("lifelong", "abandoned", "")).toBe(false);
    expect(mayEnd("lifelong", "abandoned", "he is frustrated with it")).toBe(false);
    expect(mayEnd("lifelong", "abandoned", "he renounces it", "not tonight")).toBe(false);
    expect(mayEnd("lifelong", "abandoned", "he renounces it before the Seven for good")).toBe(true);
    expect(mayEnd("lifelong", "achieved", "the Mountain is dead by his hand")).toBe(true);
    expect(mayEnd("lifelong", "achieved", "")).toBe(false);
  });

  test("an Offstage day: giving up a lifelong aim for a bad day is a quiet day; new goals carry a timescale", async () => {
    const { readDecision, rule } = await import("./offstage");
    const goals = [{ id: "g1", who: A, goal: OATHX, why: "", horizon: "lifelong" }];
    const tired = readDecision("CHOOSE | ABANDON | he is weary of vengeance tonight\nACT | drinks alone | easy | none");
    expect(rule(tired, { who: A, player: "Yvenna Hightower", protection: "fair", goals }).abandons).toBe("");
    const real = readDecision("CHOOSE | ABANDON | vengeance cost him his brother, and he renounces it for good before the Seven\nACT | burns the list of names | easy | none");
    expect(rule(real, { who: A, player: "Yvenna Hightower", protection: "fair", goals }).abandons).toBe("g1");
    const g = readDecision("CHOOSE | it | x\nACT | writes to Sunspear | easy | none\nGOAL | win Dornish friends | goal | they hate the Lannisters too");
    expect(g.goal).toMatchObject({ goal: "win Dornish friends", horizon: "goal", why: "they hate the Lannisters too" });
    const old = readDecision("CHOOSE | it | x\nACT | writes | easy | none\nGOAL | win Dornish friends | they hate the Lannisters too");
    expect(old.goal).toMatchObject({ horizon: "goal", why: "they hate the Lannisters too" });
    // Seen live (20 Dec): the horizon written first. Never an aim called "goal".
    const first = readDecision("CHOOSE | it | x\nACT | writes | easy | none\nGOAL | goal | to steady the household's affairs from the solar | because someone else will take the reins");
    expect(first.goal).toMatchObject({ goal: "to steady the household's affairs from the solar", horizon: "goal", why: "because someone else will take the reins" });
    const { stirGoals } = await import("./index");
    expect(stirGoals(`GOAL | ${B} | lifelong | win back her father's regard | he never forgave Renly`, { player: "Yvenna Hightower", dead: new Set(), active: [] }))
      .toEqual([{ who: B, goal: "win back her father's regard", why: "he never forgave Renly", horizon: "lifelong" }]);
    const { parseAnswer } = await import("./steward");
    expect(parseAnswer(`AIM | new | 2 | lifelong | guard Yvenna all his life | his oath | "I will spend my life guarding Yvenna"`).aims[0])
      .toMatchObject({ goal: "guard Yvenna all his life", horizon: "lifelong", why: "his oath" });
    expect(parseAnswer(`AIM | dropped | 1 | he renounces it before the Seven | "I renounce my oath"`).aims[0]).toMatchObject({ goal: "he renounces it before the Seven" });
  });
});
const OATHX = "see House Lannister answer for Elia";

describe("an aim is what someone wants, not only what they plan (D-0042)", () => {
  test("the Steward is told an enduring desire counts, private or taken back, and a passing remark does not", async () => {
    const { stewardSystem } = await import("./steward");
    const p = stewardSystem({ tracking: true, aimHolders: ["Ser Arys Oakheart"] } as any);
    expect(p).toContain("an enduring desire they make plain, even privately, reluctantly or ashamedly, even one they take back");
    expect(p).toContain("taking back an embarrassing confession is not giving the desire up");
    expect(p).toContain("not a passing remark");
    expect(p).toContain("A lasting want is an AIM even when the same words also show a mood (STATUS) or a feeling for someone (BOND)");
    expect(p).toContain("Two wants are one only when they are the same want");
  });
});

describe("a lasting desire beside a person's tasks (author's ruling 4, 20 Dec)", () => {
  test("the daily reading may add a lifelong desire to someone who already holds a task; not a second ordinary goal, nor a second lifelong", async () => {
    seed("story", { offstage_level: "balanced" });
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, title, source, visibility, created_at, data) VALUES ('t1', ?, 'agenda', ?, 'keep Yvenna safe until Oldtown', 'offstage', 'private', 3, ?)")
      .run(CH, A, JSON.stringify({ horizon: "goal" }));
    wantsAnswer = [`GOAL | ${A} | be someone's one guard, and matter to one person | lifelong | he confessed it, ashamed, and took it back\nGOAL | ${A} | win a tourney | goal | idle`].join("");
    await castWantsOf(CH);
    const asked = JSON.stringify(sent.find((b) => JSON.stringify(b.messages).includes("say what each of its people wants"))?.messages ?? "");
    expect(asked).toContain("Wanting to belong to someone, or to be someone's, is not the same as a task like keeping them safe");
    const aims = db.query("SELECT title, data FROM chronicle WHERE kind = 'agenda' AND subject = ? AND undone_at IS NULL ORDER BY created_at").all(A) as any[];
    const titles = aims.map((a) => a.title);
    expect(titles).toContain("be someone's one guard, and matter to one person");
    expect(titles).not.toContain("win a tourney");
    expect(JSON.parse(aims.find((a) => a.title.startsWith("be someone"))!.data).horizon).toBe("lifelong");
    const before = aims.length;
    // A second lifelong is not added beside the first.
    wantsAnswer = `GOAL | ${A} | go home to Old Oak and keep bees | lifelong | x`;
    await castWantsOf(CH);
    expect((db.query("SELECT COUNT(*) n FROM chronicle WHERE kind = 'agenda' AND subject = ? AND undone_at IS NULL").get(A) as any).n).toBe(before);
  });
});
