/**
 * "Whoever was just named answers", as people write: the last one named, whoever has plainly just spoken counted as
 * there, and a reply's passing mention of someone ("Davren's warning") never handing them the turn.
 */
import { expect, test } from "bun:test";
import { db, setSettings, wipe } from "./test-support";
const { nextSpeaker } = await import("./index");
let t = 0;
function seed() {
  wipe(); t = Date.now();
  setSettings({ story_world: "1", steward_on: "0" });
  for (const [id, name] of [["j", "Jaime Lannister"], ["a", "Arys Oakheart"], ["d", "Davren Baratheon"], ["b", "Brienne of Tarth"]]) db.query("INSERT INTO characters (id, name, created_at) VALUES (?, ?, 1)").run(id, name);
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, is_group, turn_order, persona_id) VALUES ('ch', 'j', 'x', 1, 1, 1, 'named', 'y')").run();
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('m1','ch','j',0), ('m2','ch','a',1), ('m3','ch','d',2), ('m4','ch','b',3)").run();
}
const spoke = (who: string, content = "Said.") => db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at, character_id) VALUES (?, 'ch', 'assistant', '', ?, ?, ?)").run(`s${Math.random()}`, content, ++t, who);
const player = (content: string) => db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?, 'ch', 'user', '', ?, ?)").run(`u${Math.random()}`, content, ++t);
const where = (who: string, place: string) => db.query("INSERT INTO chronicle (id, chat_id, kind, subject, field, title, source, created_at) VALUES (?, 'ch', 'status', ?, 'location', ?, 'steward', ?)").run(`l${Math.random()}`, who, place, ++t);
const next = () => nextSpeaker(db.query("SELECT * FROM chats WHERE id = 'ch'").get() as any)?.name;
const cases: [string, () => void, string][] = [
  ["narration naming two: the one she turns to", () => { spoke("j"); player("Yvenna ignored Jaime entirely and turned to Brienne, chin raised."); }, "Brienne of Tarth"],
  ["she speaks to the last one", () => { spoke("j"); player("\"Enough of that, Jaime.\" She looked to Davren. \"Well? You were there.\""); }, "Davren Baratheon"],
  ["the record is a reply behind: Brienne spoke a moment ago, the record still has her in the yard", () => {
    where("Yvenna Hightower", "the solar"); where("Brienne of Tarth", "the training yard"); spoke("b", "\"My lady.\""); spoke("j"); player("Yvenna glanced at Brienne.");
  }, "Brienne of Tarth"],
  ["named in Jaime's narration only, not spoken to: down the list, not Davren", () => { spoke("j", "Jaime thought of Davren's warning and poured the wine."); player("Yvenna said nothing."); }, "Arys Oakheart"],
  ["a letter to someone far away does not summon him", () => { where("Yvenna Hightower", "the solar"); where("Davren Baratheon", "Storm's End"); spoke("j"); player("Yvenna wrote to Davren at Storm's End, then looked up at Arys."); }, "Arys Oakheart"],
];
for (const [name, set, want] of cases) test(name, () => { seed(); set(); expect(next()).toBe(want); });
