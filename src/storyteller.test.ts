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
