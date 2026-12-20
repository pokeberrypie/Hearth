/**
 * Who answers in a group story, and the narrator's own turn (I-W18); a reply cut off by Reply length (I-W19).
 *
 * The cases are the Roseroad chat's own (17 Dec), word for word: Yvenna asking Melda the innkeeper — "goodwife",
 * no card — had her answer filed under Jaime, the quietest, who was not in it; and a question put to Arys was
 * answered by Arys under Jaime's name too.
 *
 *   bun test src/storyteller.test.ts
 */
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { db, setSettings, wipe } from "./test-support";

const { app, nextSpeaker, sceneTakes, stewardTurn, forgetPresence } = await import("./index");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => app.fetch(new Request(`http://home.test${path}`, init), HOME);
const post = (path: string, body: unknown) => ask(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });
afterEach(() => { globalThis.fetch = realFetch; });

const CH = "ch";
const INN = "the taproom of the inn at the Honeywine ford";
const MELDA_TURN = "*Yvenna takes the key but doesn't go up yet. She lingers by the hearth, letting the noise of the taproom wash over her, and watches who comes and goes.* Travelling alone enough, goodwife. Has anything else passed through tonight worth knowing?";
const ARYS_TURN = "Three days later we reach Highgarden's borders. *Yvenna asks whether Lord Tyrell's men will meet them.*";

let t = 100;
function seed(order = "") {
  wipe();
  forgetPresence();
  t = 100;
  setSettings({ mode: "story", story_world: "1", steward_on: "0", offstage_level: "off", scene_takes: "0", gossip_level: "off",
    provider: "openrouter", key_openrouter: "sk-proxy", model: "story/model" });
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('j', 'Ser Jaime Lannister', 'Lord Commander of the Kingsguard, one-handed, sardonic.', 1)").run();
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('a', 'Ser Arys Oakheart', 'A knight of the Kingsguard, gentle, torn between vows and heart.', 1)").run();
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, is_group, turn_order, persona_id, location) VALUES (?, 'j', 'The Roseroad', 1, 1, 1, ?, 'y', ?)")
    .run(CH, order, INN);
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('x1', ?, 'j', 0, 0), ('x2', ?, 'a', 1, 0)").run(CH, CH);
  for (const [name, brief] of [["Melda Florent", "innkeeper of the Honeywine ford, a Florent widow"], ["Lord Mace Tyrell", "Lord of Highgarden, wants a private word with Yvenna"],
    ["Lord Leyton Hightower", "Yvenna's father, lord of the Hightower"]]) {
    db.query("INSERT INTO npcs (id, chat_id, name, brief, created_at, source, seen) VALUES (?, ?, ?, ?, 1, 'steward', 1)").run(`n-${name}`, CH, name, brief);
  }
  // Arys has answered twice, Jaime once: Jaime is the quietest.
  player("*Yvenna pulls her cloak tighter.* Ser Arys, does the Queen truly trust you with me?");
  reply("a", "Ser Arys Oakheart", "*He keeps his eyes on the road.* She trusts me to bring you home, my lady.");
  player("*She turns to Jaime.* And you, Lord Commander?");
  reply("j", "Ser Jaime Lannister", "*Jaime smiles thinly.* Business of my own.");
  player("*Yvenna asks Arys about his family in the Reach.*");
  reply("a", "Ser Arys Oakheart", "*Arys is quiet a moment.* Old Oak. My mother, my brothers.");
}
function player(content: string, id = `u${t}`) {
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, ?, 'user', 'Yvenna Hightower', ?, ?)").run(id, CH, content, ++t);
}
function reply(characterId: string | null, name: string, content: string, id = `r${t}`) {
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at, character_id, swipes, swipe_index) VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, 0)")
    .run(id, CH, name, content, ++t, characterId, JSON.stringify([content]));
}
const chat = () => db.query("SELECT * FROM chats WHERE id = ?").get(CH) as any;
const next = () => nextSpeaker(chat(), undefined, () => 0);
/** Melda's first answer, as the record has it: filed under Jaime, who is not in it. */
const meldaFirst = () => {
  player("*Yvenna steps into the taproom of the inn at the Honeywine ford and asks the innkeeper, a stout woman, for her name and a room.*");
  reply("j", "Ser Jaime Lannister", "[[scene: the taproom of the inn at the Honeywine ford]]\n\n*She looks up.* Melda, my lady. Melda Florent, widow. Are you travelling alone? [[npc: Melda Florent]]");
};

describe("who answers in a group story (I-W18)", () => {
  test("Yvenna answering Melda — \"goodwife\" — is the narrator's turn, not the quietest card's", () => {
    seed();
    meldaFirst();
    player(MELDA_TURN);
    const who = next();
    expect(who?.name).toBe("The narrator");
    expect(who?.id ?? null).toBeNull();
  });

  test("…even with Jaime in the taproom, by the record", () => {
    seed();
    db.query("INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, created_at) VALUES ('s1', ?, 'status', 'Ser Jaime Lannister', 'location', ?, 'steward', 2)").run(CH, INN);
    meldaFirst();
    player(MELDA_TURN);
    expect(next()?.name).toBe("The narrator");
  });

  test("the exchange that called for Arys: a question naming nobody goes to the one she was talking with", () => {
    seed();
    // The reply before is Arys's own; Jaime is still the quietest.
    player(ARYS_TURN);
    expect(next()?.name).toBe("Ser Arys Oakheart");
  });

  test("a character spoken to, or told as spoken to, keeps their own turn in any order", () => {
    for (const order of ["", "list"]) {
      seed(order);
      player("That evening we camp by the Mander. *Yvenna asks Arys to keep watch with her.*");
      expect(next()?.name).toBe("Ser Arys Oakheart");
      seed(order);
      player("*She looks to Arys.* And you? If he tries, whose side are you on?");
      expect(next()?.name).toBe("Ser Arys Oakheart");
      // Said aloud with no quotes, outside the *told* part: spoken to by name.
      seed(order);
      reply("a", "Ser Arys Oakheart", "*Arys nods.*");
      player("*She sighs.* Jaime, enough of that.");
      expect(next()?.name).toBe("Ser Jaime Lannister");
    }
  });

  test("someone with no card, by role, by name, or brought in by the message itself: the narrator's", () => {
    for (const line of [
      "*At the gates of Oldtown, Yvenna asks the gate captain whether her father is in the Hightower.*",
      "We ride until dusk. *At Bitterbridge, she asks the innkeeper for a private room and something hot.*",
      "*A Tyrell outrider arrives with news. Yvenna asks him what news from King's Landing.*",
      "*She leans on the bar.* Melda, who is the man in grey?",
      "*She turns.* Goodwife, have you seen Ser Jaime tonight?",
    ]) {
      seed();
      player(line);
      expect([line, next()?.name]).toEqual([line, "The narrator"]);
    }
  });

  test("an exchange left open is the turn order's: the quietest, as chosen", () => {
    for (const line of [
      "A week later, the spires of Oldtown appear on the horizon. *Yvenna exhales.* Almost home.",
      "*Inside the Hightower, Yvenna embraces her father and hands him the letter in front of both knights.*",
      "*She looks around the fire.* Does anyone have something to eat?",
    ]) {
      seed();
      player(line);
      expect([line, next()?.name]).toEqual([line, "Ser Jaime Lannister"]);
    }
  });

  test("a word that fits a character is theirs to answer, not the narrator's: a card who keeps the inn", () => {
    seed();
    db.query("UPDATE characters SET description = 'The innkeeper of the Honeywine ford, a widow.' WHERE id = 'j'").run();
    player("*She sets down a coin.* Another cup, innkeeper.");
    expect(next()?.name).not.toBe("The narrator");
  });

  test("at the table the narrator is a card of its own: no narrator's turn there", () => {
    seed();
    setSettings({ mode: "tabletop" });
    player(MELDA_TURN);
    expect(next()?.name).not.toBe("The narrator");
  });

  test("the narrator's turns count toward nobody's quiet: Jaime is still the quietest after three of them", () => {
    seed();
    for (let i = 0; i < 3; i++) { player("*She asks the innkeeper for more wine.*"); reply(null, "The narrator", "*Melda pours.*"); }
    player("A week later, the spires of Oldtown appear on the horizon. *Yvenna exhales.* Almost home.");
    expect(next()?.name).toBe("Ser Jaime Lannister");
    // A question put to no one, just after the narrator answered, is the narrator's again.
    seed();
    reply(null, "The narrator", "*Melda leans closer.* A courier came through not an hour past.");
    player("*Yvenna frowns.* Which way did he ride?");
    expect(next()?.name).toBe("The narrator");
  });
});

// ---- the reply route: prompted, saved, sent, read, voiced ------------------------------------------------------

let sent: any[] = [];
/** A provider that answers with this text, and stops for this reason. Every request it gets is kept. */
function provider(text: string, finish = "stop") {
  sent = [];
  globalThis.fetch = (async (_u: any, init: any) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    if (!body.stream) return Response.json({ choices: [{ message: { content: "NONE" }, finish_reason: "stop" }] });
    const enc = new TextEncoder();
    return new Response(new ReadableStream<Uint8Array>({
      start(c) {
        for (const w of text.match(/.{1,24}/gs) ?? []) c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: w } }] })}\n\n`));
        c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: finish }] })}\n\n`));
        c.enqueue(enc.encode("data: [DONE]\n\n"));
        c.close();
      },
    }), { status: 200 });
  }) as any;
}
async function frames(res: Response) {
  const text = await res.text();
  return text.split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
}
const MELDA_SAYS = "*Melda pauses with her rag halfway to the barrel.* \"Alone enough,\" she repeats. \"Since you ask, my lady — a maester's bird came through before dusk.\"";

describe("the narrator's turn, end to end (I-W18)", () => {
  test("prompted as the narrator's, saved under no card, sent as the narrator, and kept so on a swipe", async () => {
    seed();
    meldaFirst();
    provider(MELDA_SAYS);
    const got = await frames(await post(`/api/chats/${CH}/generate`, { mode: "reply", content: MELDA_TURN }));
    // The prompt: the narrator's turn, with both knights described and never written for — not "Jaime only".
    const asked = JSON.stringify(sent.find((b) => b.stream));
    expect(asked).toContain("This turn is the narrator's");
    expect(asked).toContain("Ser Jaime Lannister");
    expect(asked).not.toContain("You are writing Ser Jaime Lannister only");
    // What the page is told, before and after.
    expect(got.find((f) => f.speaker)?.speaker).toMatchObject({ id: null, name: "The narrator" });
    const done = got.find((f) => f.done);
    expect(done).toMatchObject({ name: "The narrator", character_id: null });
    // What is saved.
    const row = db.query("SELECT name, character_id, content FROM messages WHERE id = ?").get(done.id) as any;
    expect(row).toMatchObject({ name: "The narrator", character_id: null });
    expect(row.content).toContain("Melda pauses");
    // Another take is the narrator's too.
    provider("*Melda shrugs.* \"Quiet night, my lady.\"");
    const again = await frames(await post(`/api/chats/${CH}/generate`, { mode: "swipe" }));
    expect(JSON.stringify(sent.find((b) => b.stream))).toContain("This turn is the narrator's");
    expect(again.find((f) => f.speaker)?.speaker).toMatchObject({ id: null, name: "The narrator" });
    expect((db.query("SELECT name, character_id FROM messages WHERE id = ?").get(done.id) as any)).toMatchObject({ name: "The narrator", character_id: null });
  });

  test("the exchange that called for Arys: prompted as Arys, saved and sent under his card", async () => {
    seed();
    provider("*Arys rides closer.* \"They will, my lady. Before noon.\"");
    const got = await frames(await post(`/api/chats/${CH}/generate`, { mode: "reply", content: ARYS_TURN }));
    expect(JSON.stringify(sent.find((b) => b.stream))).toContain("You are writing Ser Arys Oakheart only");
    const done = got.find((f) => f.done);
    expect(done).toMatchObject({ name: "Ser Arys Oakheart", character_id: "a" });
    expect(db.query("SELECT name, character_id FROM messages WHERE id = ?").get(done.id)).toMatchObject({ name: "Ser Arys Oakheart", character_id: "a" });
  });

  test("the next prompt, the Steward and the Offstage all read the narrator's turn as the narrator's", async () => {
    seed();
    meldaFirst();
    player(MELDA_TURN);
    reply(null, "The narrator", MELDA_SAYS, "told");
    // The next reply's prompt: labelled the narrator's, not Jaime's.
    provider("*Arys comes in out of the rain.*");
    await frames(await post(`/api/chats/${CH}/generate`, { mode: "reply", content: "*Yvenna nods to Melda and turns to the door.* Ser Arys?" }));
    const story = JSON.stringify(sent.find((b) => b.stream)?.messages);
    expect(story).toContain("The narrator: *Melda pauses");
    expect(story).not.toContain("Ser Jaime Lannister: *Melda pauses");
    // The Steward.
    setSettings({ steward_on: "1", steward_every: "1" });
    provider("");
    await stewardTurn(CH);
    const read = sent.map((b) => JSON.stringify(b.messages)).find((m) => m.includes("Melda pauses")) ?? "";
    expect(read).toContain("The narrator");
    expect(read).not.toMatch(/Ser Jaime Lannister[^"]{0,12}Melda pauses/);
  });

  test("Melda's news is taken by nobody who was not there: no place on record is not being there (D-0031)", async () => {
    seed();
    setSettings({ scene_takes: "1" });
    meldaFirst();
    // The record as the narrator's turn leaves it: Melda told it; no knight has spoken here, nor has a place.
    db.query("UPDATE messages SET name = 'The narrator', character_id = NULL WHERE role = 'assistant' AND content LIKE '%Melda, my lady%'").run();
    player(MELDA_TURN);
    reply(null, "The narrator", MELDA_SAYS, "told");
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at) VALUES ('e1', ?, 'told', 'event', 'A maester''s bird flew toward Oldtown', 'steward', 'table', 900)`).run(CH);
    provider("");
    sent = [];
    globalThis.fetch = (async (_u: any, init: any) => { sent.push(JSON.parse(init.body)); return Response.json({ choices: [{ message: { content: "TAKE | Ser Jaime Lannister | A bird toward Oldtown. Someone moves fast." } }] }); }) as any;
    await sceneTakes(CH);
    // Nobody was there to ask: the knights are not in the taproom on no word at all.
    expect(sent.length).toBe(0);
    expect((db.query("SELECT COUNT(*) AS n FROM chronicle WHERE chat_id = ? AND kind = 'take' AND subject = 'Ser Jaime Lannister'").get(CH) as any).n).toBe(0);
    // Once the story has Jaime there — he spoke in the taproom — he is asked, and the scene he is asked about is the narrator's.
    reply("j", "Ser Jaime Lannister", "*Jaime shoulders in out of the rain.* \"A bird, you say?\"");
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at) VALUES ('e2', ?, 'told', 'event', 'A courier asked after knights and a lady', 'steward', 'table', 990)").run(CH);
    await sceneTakes(CH);
    const asked = JSON.stringify(sent.at(-1)?.messages ?? "");
    expect(asked).toContain("Ser Jaime Lannister");
    expect(asked).toContain("The narrator: ");
  });
});

describe("a reply stopped by Reply length (I-W19)", () => {
  test("the provider's length stop is said, with Continue; the text is kept as it arrived", async () => {
    seed();
    provider("*The golden hand flexes once at the fire.* Or tell me to go hang, and I", "length");
    player("*She turns to Jaime.* Well?", "w");
    const got = await frames(await post(`/api/chats/${CH}/generate`, { mode: "reply" }));
    expect(got.find((f) => f.warning)?.warning).toContain("Reply length");
    expect(got.find((f) => f.warning)?.warning).toContain("Continue to finish it");
    const done = got.find((f) => f.done);
    expect((db.query("SELECT content FROM messages WHERE id = ?").get(done.id) as any).content).toBe("*The golden hand flexes once at the fire.* Or tell me to go hang, and I");
  });

  test("a reply that ended by itself says nothing of the kind", async () => {
    seed();
    provider("*Melda nods.* \"Goodnight, my lady.\"", "stop");
    const got = await frames(await post(`/api/chats/${CH}/generate`, { mode: "reply", content: MELDA_TURN }));
    expect(got.some((f) => f.warning)).toBe(false);
    expect(got.some((f) => f.done)).toBe(true);
  });
});

/*
 * Who is present when a reply is built (A17, I-W20): the established scene and what has changed since, one reading
 * for the prompt's "Also in the scene" and the turn order. And the same question, "Where do we sleep tonight?", in
 * two exchanges: continuing one with Melda, and put to the camp by looking around it.
 */
describe("who is present at reply time (I-W20, A17)", () => {
  const MELDA_ROOM = "*Melda sets down the cup.* \"Room at the top of the stair, my lady. Dry, if not quiet.\"";
  const inspectNow = async () => (await post(`/api/chats/${CH}/inspect`, { mode: "reply", guide: "", content: "" })).json() as Promise<any>;
  /** The names under "Also in the scene" in the prompt the next reply would get. */
  const alsoHere = (system: string) => {
    const part = system.split("# Also in the scene")[1]?.split(/\n# |\n\n[A-Z]/)[0] ?? "";
    return [...part.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]).sort();
  };
  const placed = (who: string, where: string, messageId: string) =>
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, subject, field, title, source, created_at) VALUES (?, ?, ?, 'status', ?, 'location', ?, 'steward', ?)")
      .run(`p${Math.random()}`, CH, messageId, who, where, ++t);
  /** The prompt and the picker, on the same turn: whoever the picker gives is a card the prompt lists, or the narrator. */
  async function agree() {
    const who = next();
    const body = await inspectNow();
    const listed = alsoHere(body.system);
    return { who: who?.name, speaker: body.speaker?.name, listed: [...new Set([...listed, ...(body.speaker?.id ? [body.speaker.name] : [])])].sort() };
  }

  test("\"Where do we sleep tonight?\" after Melda offers a room continues with her: the narrator's", () => {
    seed();
    player("*Yvenna steps into the taproom of the inn at the Honeywine ford and asks the innkeeper, a stout woman, for her name and a room.*");
    reply(null, "The narrator", "[[scene: " + INN + "]] *She looks up.* Melda, my lady. Melda Florent.");
    player(MELDA_TURN);
    reply(null, "The narrator", MELDA_ROOM);
    player("Where do we sleep tonight?");
    expect(next()?.name).toBe("The narrator");
  });

  test("\"She looks around the campfire. Where do we sleep tonight?\" is the turn order's, among those there", () => {
    seed();
    player("That evening we camp by the Mander.");
    reply("a", "Ser Arys Oakheart", "*Arys builds up the fire.* Dry wood, at least.");
    player("*She looks around the campfire.* Where do we sleep tonight?");
    // Not Arys for having answered last: Jaime, the quietest of the two at the fire.
    expect(next()?.name).toBe("Ser Jaime Lannister");
  });

  test("…and with Jaime left at the horses, the turn order has only Arys at the fire", async () => {
    seed();
    player("That evening we camp by the Mander.");
    reply("a", "Ser Arys Oakheart", "*Arys builds up the fire.* Dry wood, at least.");
    player("*She leaves Jaime with the horses and looks around the campfire.* Where do we sleep tonight?");
    const a = await agree();
    expect(a.who).toBe("Ser Arys Oakheart");
    expect(a.listed).not.toContain("Ser Jaime Lannister");
  });

  test("a silent companion the story placed in the taproom stays, and is the quietest's to answer", async () => {
    seed();
    // Arys answers twice more: Jaime is the quietest, and never speaks in the taproom.
    reply("a", "Ser Arys Oakheart", "*Arys looks to the inn sign.* The Honeywine ford, my lady.");
    player("*Yvenna steps into the taproom of the inn at the Honeywine ford with both knights.*");
    reply("a", "Ser Arys Oakheart", "*Arys takes the door.*", "rT");
    placed("Ser Jaime Lannister", "by the taproom hearth at the Honeywine ford", "rT");
    placed("Yvenna Hightower", INN, "rT");
    player("I take the key.");
    const a = await agree();
    expect(a.listed).toEqual(["Ser Arys Oakheart", "Ser Jaime Lannister"]);
    expect(a.who).toBe("Ser Jaime Lannister");
    expect(a.speaker).toBe("Ser Jaime Lannister");
  });

  test("\"I leave Arys downstairs\" takes him out of both lists before the next reply", async () => {
    seed();
    player("*Yvenna steps into the taproom of the inn at the Honeywine ford with both knights.*");
    reply("j", "Ser Jaime Lannister", "*Jaime takes the hearth.*", "rT");
    placed("Ser Arys Oakheart", "by the taproom door at the Honeywine ford", "rT");
    placed("Yvenna Hightower", INN, "rT");
    player("I leave Arys downstairs and go up to the room with Jaime.");
    const a = await agree();
    expect(a.listed).toEqual(["Ser Jaime Lannister"]);
    expect(a.who).toBe("Ser Jaime Lannister");
  });

  test("Yvenna arriving alone leaves both knights out: neither listed, the open line the narrator's", async () => {
    seed();
    player("*Yvenna steps into the taproom of the inn at the Honeywine ford and asks the innkeeper, a stout woman, for her name and a room.*");
    reply(null, "The narrator", "*She looks up.* Melda, my lady.");
    player("*Yvenna sits by the fire and warms her hands.* It's been a long road.");
    const a = await agree();
    expect(a.listed).toEqual([]);
    expect(a.who).toBe("The narrator");
    expect(a.speaker).toBe("The narrator");
    const body = await inspectNow();
    // Not "elsewhere" on no word: not known to be here.
    expect(body.system).toContain("not known to be here");
  });

  test("moving on together carries the companions: \"we reach Highgarden's borders\"", async () => {
    seed();
    player(ARYS_TURN.replace(" *Yvenna asks whether Lord Tyrell's men will meet them.*", ""));
    const a = await agree();
    expect(a.listed).toEqual(["Ser Arys Oakheart", "Ser Jaime Lannister"]);
  });

  test("membership alone establishes nothing: a card never seen in the story is not listed or picked", async () => {
    seed();
    db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('b', 'Brienne of Tarth', 'A knight of Tarth.', 1)").run();
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('x3', ?, 'b', 2, 0)").run(CH);
    player("*Yvenna rides on in silence for a while.* The road is long.");
    const a = await agree();
    expect(a.listed).not.toContain("Brienne of Tarth");
    expect(a.who).not.toBe("Brienne of Tarth");
    // Spoken to by name, she answers wherever she is: being called on is not the turn order (A16).
    player("\"Brienne, are you there?\"");
    expect(next()?.name).toBe("Brienne of Tarth");
  });
});

describe("what the player's message changes (A17)", () => {
  test("her move, someone else's, a departure, company", async () => {
    const { sceneChange } = await import("./index");
    const cast = ["Ser Jaime Lannister", "Ser Arys Oakheart", "Yvenna Hightower"];
    const c = (t: string) => sceneChange(t, cast, "Yvenna Hightower");
    expect(c("I rise as he comes in.").moved).toBe(false);
    expect(c("I leave Arys downstairs and go up to the room.")).toMatchObject({ moved: true, together: false, leave: ["Ser Arys Oakheart"] });
    expect(c("*Yvenna steps into the taproom.*")).toMatchObject({ moved: true, together: false });
    expect(c("Three days later we reach Highgarden's borders.")).toMatchObject({ moved: true, together: true });
    expect(c("*Arys heads off to the stables.*")).toMatchObject({ moved: false, leave: ["Ser Arys Oakheart"] });
    expect(c("*Yvenna takes the key but doesn't go up yet.*").moved).toBe(false);
    expect(c("I take the key.")).toMatchObject({ moved: false, leave: [], join: [] });
    // Nothing is established by what is not said outright (precision over coverage).
    const nothing = { moved: false, leave: [], join: [] };
    expect(c("*She looks up at Jaime.*")).toMatchObject(nothing);                      // looking at someone
    expect(c("*She asks Arys through the floorboards:* \"Are the horses seen to?\"")).toMatchObject(nothing); // addressed across rooms
    expect(c("\"Jaime!\" *she calls down the stairs.*")).toMatchObject(nothing);        // called for
    expect(c("*She writes to Arys at Highgarden.*")).toMatchObject(nothing);           // a letter
    expect(c("*She reads Brienne's letter, then Jaime's.*")).toMatchObject(nothing);   // possessives
    expect(c("*She leaves Arys a coin and smiles.*")).toMatchObject(nothing);          // left something, not left somewhere
    expect(c("*She slips out without Jaime noticing.*")).toMatchObject(nothing);       // ambiguous: no one named goes
    expect(c("*She heads out.*")).toMatchObject(nothing);                              // a pronoun's move: awaits the story
    expect(c("*Arys arrives at Highgarden.*")).toMatchObject(nothing);                 // somewhere, not here
    // Said outright.
    expect(c("*Jaime comes in, shaking off the rain.*").join).toEqual(["Ser Jaime Lannister"]);
    expect(c("*Arys stays behind with the horses.*").leave).toEqual(["Ser Arys Oakheart"]);
    expect(c("We ride on with Arys.")).toMatchObject({ moved: true, together: true, join: ["Ser Arys Oakheart"] });
  });
});

/*
 * A17 in both modes: one reading of who is physically present, whatever the mode, with no table session, party or
 * initiative involved; and a later Steward reading corrects what the player's message was taken to mean.
 */
for (const mode of ["story", "tabletop"]) describe(`presence in ${mode} mode (A17)`, () => {
  const placedAt = (who: string, where: string, messageId: string) =>
    db.query("INSERT INTO chronicle (id, chat_id, message_id, kind, subject, field, title, source, created_at) VALUES (?, ?, ?, 'status', ?, 'location', ?, 'steward', ?)")
      .run(`p${Math.random()}`, CH, messageId, who, where, ++t);
  const here = async () => (await import("./index")).presentAtReply(chat(), db.query("SELECT * FROM chronicle WHERE chat_id = ?").all(CH) as any[]).here;
  // At the table the founding card is the narrator: a Gamekeeper founds it, and the knights are at the table.
  const asMode = () => {
    seed(); setSettings({ mode });
    if (mode === "tabletop") {
      db.query("INSERT INTO characters (id, name, created_at) VALUES ('g', 'The Gamekeeper', 1)").run();
      db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('x0', ?, 'g', 9, 0)").run(CH);
      db.query("UPDATE chats SET character_id = 'g' WHERE id = ?").run(CH);
    }
  };

  test("a silent companion placed by the Steward is present; one never seen is not", async () => {
    asMode();
    db.query("INSERT INTO characters (id, name, created_at) VALUES ('b', 'Brienne of Tarth', 1)").run();
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('x3', ?, 'b', 2, 0)").run(CH);
    player("*Yvenna steps into the taproom of the inn at the Honeywine ford with both knights.*");
    reply("a", "Ser Arys Oakheart", "*Arys takes the door.*", "rT");
    placedAt("Ser Jaime Lannister", "by the taproom hearth at the Honeywine ford", "rT");
    placedAt("Yvenna Hightower", INN, "rT");
    player("I take the key.");
    const h = await here();
    expect([h("Ser Jaime Lannister"), h("Ser Arys Oakheart"), h("Brienne of Tarth")]).toEqual([true, true, false]);
  });

  test("a later Steward reading puts back someone a message was wrongly taken to send away", async () => {
    asMode();
    player("*She leaves Arys a coin and smiles.*");
    reply("j", "Ser Jaime Lannister", "*Jaime drinks.*", "rS");
    placedAt("Yvenna Hightower", INN, "rS");
    placedAt("Ser Arys Oakheart", "at the taproom table beside Yvenna", "rS");
    expect((await here())("Ser Arys Oakheart")).toBe(true);
  });

  test("…and takes away someone a message was wrongly taken to bring in", async () => {
    asMode();
    db.query("INSERT INTO characters (id, name, created_at) VALUES ('b', 'Brienne of Tarth', 1)").run();
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('x3', ?, 'b', 2, 0)").run(CH);
    player("*She looks at Brienne's letter, then at the door.*");
    reply("j", "Ser Jaime Lannister", "*Jaime shrugs.*", "rS");
    placedAt("Yvenna Hightower", INN, "rS");
    placedAt("Brienne of Tarth", "at Tarth, far to the east", "rS");
    expect((await here())("Brienne of Tarth")).toBe(false);
  });
});
