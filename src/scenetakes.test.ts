/**
 * What the people in the scene make of what happens in it: each their own take, in character, a feeling moved,
 * perhaps something new to do about it — and the narrator told to let it drive them.
 *
 *   bun test src/scenetakes.test.ts
 */
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { db, setSettings, wipe } from "./test-support";

const { app, sceneTakes, witnessScene, forgetPresence } = await import("./index");
const { getSettings } = await import("./db");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => app.fetch(new Request(`http://home.test${path}`, init), HOME);
const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });

let sent: any[] = [];
let answers: string[] = [];
beforeEach(() => {
  sent = []; answers = [];
  globalThis.fetch = (async (_u: any, init: any) => {
    const body = JSON.parse(init.body);
    if (JSON.stringify(body.messages).includes("say who is physically there")) return Response.json({ choices: [{ message: { content: "" } }] });
    sent.push(body);
    return Response.json({ choices: [{ message: { content: answers.shift() ?? "" } }] });
  }) as any;
});
afterEach(() => { globalThis.fetch = realFetch; });

function seed() {
  wipe();
  forgetPresence();
  setSettings({ mode: "story", provider: "openrouter", key_openrouter: "sk", model: "story/model", steward_on: "0" });
  db.query("INSERT INTO characters (id, name, description, personality, created_at) VALUES ('j', 'Jaime Lannister', 'Kingsguard.', 'Wry, proud, quick to protect his own.', 1)").run();
  db.query("INSERT INTO characters (id, name, description, personality, created_at) VALUES ('l', 'Locke', 'A Bolton man.', 'Cruel, patient, mercenary.', 1)").run();
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, persona_id) VALUES ('ch', 'j', 'The Hall', 1, 1, 'y')").run();
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES ('x1','ch','j',0,0), ('x2','ch','l',1,0)").run();
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m1', 'ch', 'user', 'Yvenna Hightower', 'I slap Locke across the face in front of the whole hall.', 2)").run();
  db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, source, visibility, created_at)
    VALUES ('e1', 'ch', 'm1', 'event', 'Yvenna slaps Locke in front of the hall', 'With Jaime Lannister, Locke.', 'steward', 'table', 5)`).run();
}
const kinds = (k: string) => db.query("SELECT subject, object, title, amount, body FROM chronicle WHERE chat_id = 'ch' AND kind = ? AND undone_at IS NULL ORDER BY created_at").all(k) as any[];
const narrator = async () => JSON.stringify((await (await ask("/api/chats/ch/inspect", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).json()).sections);

describe("what the people in the scene make of it", () => {
  test("each who was there is asked as themselves, and their take, feeling and aim are kept", async () => {
    seed();
    answers = [[
      "TAKE | Locke | The highborn bitch struck me where the hall could see. She'll pay for that, and the price will be mine to set.",
      "FEEL | Locke | Yvenna Hightower | colder | humiliated in front of everyone",
      "AIM | Locke | make Yvenna regret the slap | his pride, and the coin her shame could bring",
      "TAKE | Jaime Lannister | Seven hells, she has a temper. Good — Locke had it coming, but now I'll have to watch him.",
    ].join("\n")];
    expect((await sceneTakes("ch")).takes).toBe(2);
    const asked = JSON.stringify(sent.at(-1).messages);
    expect(asked).toContain("Cruel, patient, mercenary");
    expect(asked).toContain("Yvenna slaps Locke in front of the hall");
    expect(kinds("take").filter((t) => t.subject).map((t) => t.subject)).toEqual(["Locke", "Jaime Lannister"]);
    expect(kinds("bond")[0]).toMatchObject({ subject: "Locke", object: "Yvenna Hightower", amount: -5 });
    expect(kinds("agenda")[0]).toMatchObject({ subject: "Locke", title: "make Yvenna regret the slap" });
    const told = await narrator();
    expect(told).toContain("What the people here have privately made of what has happened");
    expect(told).toContain("She'll pay for that");
  });

  test("the same events are thought about once, not after every reading", async () => {
    seed();
    answers = ["TAKE | Locke | She will pay for that."];
    await sceneTakes("ch");
    const before = sent.length;
    await sceneTakes("ch");
    expect(sent.length).toBe(before);
  });

  test("nothing for the player's character, and nobody who was not there", async () => {
    seed();
    answers = ["TAKE | Yvenna Hightower | I showed him.\nTAKE | Cersei Lannister | How amusing.\nTAKE | Locke | I will remember that slap."];
    await sceneTakes("ch");
    expect(kinds("take").filter((t) => t.subject).map((t) => t.subject)).toEqual(["Locke"]);
  });

  test("off when Story World's takes are turned off", async () => {
    seed();
    setSettings({ scene_takes: "0" });
    await sceneTakes("ch");
    expect(sent.length).toBe(0);
  });
});

describe("what happens in the scene is seen, and talked about", () => {
  test("everyone there but the player comes away knowing it; whoever did it tells no one", async () => {
    seed();
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, source, visibility, created_at)
      VALUES ('e2', 'ch', 'm1', 'event', 'Locke threatens the steward', 'With Locke, Jaime Lannister.', 'steward', 'table', 6)`).run();
    const chat = db.query("SELECT * FROM chats WHERE id = 'ch'").get();
    const e2 = db.query("SELECT * FROM chronicle WHERE id = 'e2'").get() as any;
    witnessScene(chat, [{ ...e2, proposed: false, data: "{}" }], { ...getSettings(), gossip_level: "court" });
    const knows = db.query("SELECT subject, data FROM chronicle WHERE kind = 'knows' AND undone_at IS NULL").all() as any[];
    expect(knows.map((k) => k.subject).sort()).toEqual(["Jaime Lannister", "Locke"]);
    const locke = JSON.parse(knows.find((k) => k.subject === "Locke").data);
    expect(locke).toMatchObject({ source: "saw", of: "e2", by: ["Locke"], spreads: false, scene: true });
  });

  test("I-W7 (R8): being in the room is not having seen it; someone present but not named is left unknown", () => {
    seed();
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, source, visibility, created_at)
      VALUES ('e3', 'ch', 'm1', 'event', 'Locke pockets the steward''s purse', 'With Locke.', 'steward', 'table', 7),
             ('e4', 'ch', 'm1', 'event', 'A cup is knocked over', '', 'steward', 'table', 8)`).run();
    const chat = db.query("SELECT * FROM chats WHERE id = 'ch'").get();
    const rows = (db.query("SELECT * FROM chronicle WHERE id IN ('e3','e4') ORDER BY created_at").all() as any[]).map((e) => ({ ...e, proposed: false, data: "{}" }));
    witnessScene(chat, rows, { ...getSettings(), gossip_level: "court" });
    const knows = db.query("SELECT subject, json_extract(data, '$.of') AS of FROM chronicle WHERE kind = 'knows' AND undone_at IS NULL").all() as any[];
    // Jaime is in the hall, but neither event says he saw it: he is given nothing. Nobody is named for the cup.
    expect(knows).toEqual([{ subject: "Locke", of: "e3" }]);
  });

  test("I-W9: the same thought again is not kept as a new take; an aim already held, in other words, is not added", async () => {
    seed();
    answers = ["TAKE | Locke | She will pay for that slap, in coin or in blood.\nAIM | Locke | make Yvenna regret the slap | pride"];
    await sceneTakes("ch");
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, source, visibility, created_at)
      VALUES ('e2', 'ch', 'm1', 'event', 'Yvenna laughs at Locke', 'steward', 'table', 6)`).run();
    answers = ["TAKE | Locke | She will pay for that slap, in coin or blood.\nAIM | Locke | to make Yvenna regret that slap | pride"];
    await sceneTakes("ch");
    expect(kinds("take").filter((t) => t.subject)).toHaveLength(1);
    expect(kinds("agenda")).toHaveLength(1);
  });

  test("I-W8: in a group, each person's aims and takes are marked as theirs alone", async () => {
    seed();
    answers = [[
      "TAKE | Locke | The highborn struck me before the hall; she will pay.",
      "AIM | Locke | make Yvenna regret the slap | pride",
      "TAKE | Jaime Lannister | Locke had it coming, but now I must watch him.",
      "AIM | Jaime Lannister | keep Locke away from Yvenna | duty",
    ].join("\n")];
    await sceneTakes("ch");
    const told = await narrator();
    expect(told).toContain("Each is known only to the one who holds it");
    expect(told).toContain("Locke's aim, theirs alone: make Yvenna regret the slap");
    expect(told).toContain("each person's is theirs alone: the others here do not know it");
  });
});

describe("what was seen, by whom, and planted talk (D-0044, D-0045)", () => {
  const knows = () => (db.query("SELECT subject, title, data FROM chronicle WHERE kind = 'knows' AND undone_at IS NULL ORDER BY created_at").all() as any[]).map((k) => ({ ...k, d: JSON.parse(k.data) }));
  const event = (id: string, title: string, body: string, data: unknown) => {
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, data, source, visibility, created_at)
      VALUES (?, 'ch', 'm1', 'event', ?, ?, ?, 'steward', 'table', 6)`).run(id, title, body, JSON.stringify(data));
    return { ...(db.query("SELECT * FROM chronicle WHERE id = ?").get(id) as any), proposed: false };
  };

  test("a watcher knows the deed itself, not only that he watched — and can tell it; the first name in the title decides nothing", () => {
    seed();
    db.query("UPDATE chats SET location = 'the Wicker Inn' WHERE id = 'ch'").run();
    const chat = db.query("SELECT * FROM chats WHERE id = 'ch'").get();
    const e = event("eh", "Jaime's rival Locke takes the lady's hand", "With Locke, Jaime Lannister, a maid.", { by: ["Locke"], saw: ["Jaime Lannister", "a maid"] });
    witnessScene(chat, [e], { ...getSettings(), gossip_level: "chaotic" });
    const k = knows();
    const jaime = k.find((x) => x.subject === "Jaime Lannister")!;
    expect(jaime.title).toBe("Jaime's rival Locke takes the lady's hand");
    expect(jaime.d).toMatchObject({ source: "saw", of: "eh", by: ["Locke"] });
    expect(k.find((x) => x.subject === "Locke")!.d.spreads).toBe(false);
    // The place's own maid heard it there, and holds it there.
    expect(k.find((x) => x.subject === "a maid")!.d).toMatchObject({ source: "saw", at: "the Wicker Inn", by: ["Locke"] });
  });

  test("a hearer of a telling keeps the words they heard, at where the scene is now; the teller keeps the deed (D-0045)", () => {
    seed();
    db.query("UPDATE chats SET location = 'the kitchen yard' WHERE id = 'ch'").run();
    const chat = { ...(db.query("SELECT * FROM chats WHERE id = 'ch'").get() as any), location: "the gate" }; // read before the PLACE moved it
    db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, data, evidence, source, visibility, created_at)
      VALUES ('et', 'ch', 'm1', 'event', 'Locke plants a rumour with a maid', 'With Locke, a maid.', ?, 'Lord Mace wears a corset under his doublet', 'steward', 'table', 6)`)
      .run(JSON.stringify({ by: ["Locke"], saw: ["a maid"] }));
    const e = { ...(db.query("SELECT * FROM chronicle WHERE id = 'et'").get() as any), proposed: false };
    witnessScene(chat, [e], { ...getSettings(), gossip_level: "chaotic" });
    const maid = knows().find((x) => x.subject === "a maid")!;
    expect(maid.title).toBe("Locke plants a rumour with a maid: “Lord Mace wears a corset under his doublet”");
    expect(maid.d.at).toBe("the kitchen yard");
    expect(knows().find((x) => x.subject === "Locke")!.title).toBe("Locke plants a rumour with a maid");
  });

  test("a rumour planted in the ledger is hearsay held by whom it was told to: origin and claimed source apart, never an event", async () => {
    seed();
    setSettings({ gossip_level: "chaotic" });
    db.query("UPDATE chats SET location = 'the Wicker Inn' WHERE id = 'ch'").run();
    const plant = (b: unknown) => ask("/api/chats/ch/offstage/whispers/plant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
    expect((await plant({ claim: "x", to: "Locke" })).status).toBe(400);
    expect((await plant({ claim: "Jaime Lannister is sleeping with Renly", to: "Cersei Lannister" })).status).toBe(400); // not in this story
    const r = await (await plant({ claim: "Jaime Lannister is sleeping with Renly Baratheon", to: "a stable boy", from: "Locke" })).json() as any;
    expect(r.ok).toBe(true);
    const seedK = knows().find((x) => x.subject === "a stable boy")!;
    expect(seedK.d).toMatchObject({ source: "told", from: "Locke", of: r.of, at: "the Wicker Inn", distortion: 0, by: [] });
    const origin = db.query("SELECT kind, visibility, data FROM chronicle WHERE id = ?").get(r.of) as any;
    expect(origin.kind).toBe("rumour");
    expect(origin.visibility).toBe("private");
    // The ledger's hand, not her character's; and Locke's name is only what the boy was told.
    expect(JSON.parse(origin.data)).toMatchObject({ planted: true, origin: "", claimed: "Locke", to: "a stable boy" });
    expect(db.query("SELECT COUNT(*) n FROM chronicle WHERE kind = 'event' AND title LIKE '%Renly%'").get()).toEqual({ n: 0 });
    expect(db.query("SELECT COUNT(*) n FROM chronicle WHERE kind = 'knows' AND subject = 'Locke' AND title LIKE '%Renly%'").get()).toEqual({ n: 0 });
    // Not on the story's pages; in the sealed ledger, with where it really began.
    const pages = await (await ask("/api/chats/ch/chronicle")).json() as any;
    expect(JSON.stringify(pages.entries)).not.toContain("Renly");
    const ledger = await (await ask("/api/chats/ch/offstage")).json() as any;
    expect(ledger.planted).toEqual([expect.objectContaining({ of: r.of, claimed: "Locke", origin: "", holders: 1 })]);
    // The storyteller never hears who began it.
    expect(await narrator()).not.toContain("planted");
    // Withdrawn while nobody has passed it on: gone, origin and all.
    expect((await ask(`/api/chats/ch/offstage/whispers/plant/${r.of}/withdraw`, { method: "POST" })).status).toBe(200);
    expect(knows().filter((x) => x.subject === "a stable boy")).toEqual([]);
  });

  test("planted by her own character: she began it and is its source; once passed on it cannot be withdrawn", async () => {
    seed();
    setSettings({ gossip_level: "chaotic" });
    const r = await (await ask("/api/chats/ch/offstage/whispers/plant", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ claim: "Locke owes the Iron Bank a fortune", to: "Jaime Lannister", mine: true }) })).json() as any;
    expect(knows()[0].d).toMatchObject({ from: "Yvenna Hightower", source: "told" });
    expect(JSON.parse((db.query("SELECT data FROM chronicle WHERE id = ?").get(r.of) as any).data).origin).toBe("Yvenna Hightower");
    db.query(`INSERT INTO chronicle (id, chat_id, kind, subject, title, data, source, visibility, created_at) VALUES ('k2', 'ch', 'knows', 'Locke', 'Locke owes the Iron Bank a fortune', ?, 'offstage', 'private', 9)`)
      .run(JSON.stringify({ of: r.of, source: "told", from: "Jaime Lannister", spreads: true, day: 0, by: [] }));
    expect((await ask(`/api/chats/ch/offstage/whispers/plant/${r.of}/withdraw`, { method: "POST" })).status).toBe(409);
  });
});
