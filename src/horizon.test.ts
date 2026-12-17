/**
 * Aims have horizons (audit §6.5, D-0103): labelled when a scene take writes them, shown to the Offstage's judge,
 * which is the only thing that ends an aim. Nothing is retired by a change of place or day.
 */
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { horizonOf, HORIZON_RULE } from "./horizon";
import { db, setSettings, wipe } from "./test-support";

const { sceneTakes, castWantsOf, forgetPresence } = await import("./index");
const realFetch = globalThis.fetch;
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
afterAll(wipe);

function seed() {
  wipe(); forgetPresence();
  setSettings({ mode: "story", provider: "openrouter", key_openrouter: "sk", model: "story/model", steward_on: "0" });
  db.query("INSERT INTO characters (id, name, description, personality, created_at) VALUES ('l', 'Locke', 'A Bolton man.', 'Cruel, patient.', 1)").run();
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, persona_id) VALUES ('ch', 'l', 'The Hall', 1, 1, 'y')").run();
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m1', 'ch', 'user', 'Yvenna Hightower', 'I slap Locke across the face in front of the whole hall.', 2)").run();
  db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, title, body, source, visibility, created_at)
    VALUES ('e1', 'ch', 'm1', 'event', 'Yvenna slaps Locke in front of the hall', 'With Locke.', 'steward', 'table', 5)`).run();
}
const aims = () => (db.query("SELECT title, body, json_extract(data, '$.horizon') AS horizon FROM chronicle WHERE chat_id = 'ch' AND kind = 'agenda' AND title != '' ORDER BY created_at").all() as any[]);
const ended = () => (db.query("SELECT json_extract(data, '$.status') AS status FROM chronicle WHERE chat_id = 'ch' AND kind = 'agenda' AND title = '' AND undone_at IS NULL").all() as any[]);

describe("horizons", () => {
  test("read from the word a model gives, or nothing", () => {
    expect(["soon", "Promise", "long-term", "goal", "tonight", "a very long and winding road"].map(horizonOf)).toEqual(["soon", "promise", "lifelong", "goal", "soon", null]);
  });
  test("a scene take's AIM keeps its horizon, and an answer in the old form is still read as a goal", async () => {
    seed();
    answers = ["AIM | Locke | make Yvenna regret the slap | lifelong | his pride"];
    await sceneTakes("ch");
    expect(aims()).toEqual([{ title: "make Yvenna regret the slap", body: "his pride", horizon: "lifelong" }]);
    expect(JSON.stringify(sent[0].messages)).toContain("soon, promise, goal or lifelong");
    seed();
    answers = ["AIM | Locke | make Yvenna regret the slap | his pride"];
    await sceneTakes("ch");
    expect(aims()).toEqual([{ title: "make Yvenna regret the slap", body: "his pride", horizon: "goal" }]);
  });
  test("the judge sees each aim's horizon and the rule; a lifelong one is not dropped without the story's reason", async () => {
    seed();
    answers = ["AIM | Locke | make Yvenna regret the slap | lifelong | his pride"];
    await sceneTakes("ch");
    answers = ["DROPPED | Locke | make Yvenna regret the slap |"];
    await castWantsOf("ch");
    const asked = JSON.stringify(sent.at(-1).messages);
    expect(asked).toContain("make Yvenna regret the slap (lifelong)");
    expect(asked).toContain(HORIZON_RULE.slice(0, 60));
    expect(ended()).toEqual([]);
    answers = ["DROPPED | Locke | make Yvenna regret the slap (lifelong) | Lord Bolton orders him north and he swears to forget the girl"];
    await castWantsOf("ch");
    expect(ended()).toEqual([{ status: "abandoned" }]);
  });
  test("a soon aim can lapse through the judge", async () => {
    seed();
    answers = ["AIM | Locke | corner Yvenna before supper ends | soon | the hall is still watching"];
    await sceneTakes("ch");
    answers = ["DROPPED | Locke | corner Yvenna before supper ends | supper is long over"];
    await castWantsOf("ch");
    expect(ended()).toEqual([{ status: "abandoned" }]);
  });
});
