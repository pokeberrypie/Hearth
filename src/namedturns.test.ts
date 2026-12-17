/**
 * "The first person named in the latest message answers", as people write: whoever has plainly just spoken counts as
 * there, whatever the record says of where they were last; someone far off who is only written to does not answer.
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
  // Was "the first named" (Jaime): the defect of audit §2.4. Turned to, she speaks to Brienne.
  ["narration naming two: the one she turns to, not the first named", () => { spoke("j"); player("Yvenna ignored Jaime entirely and turned to Brienne, chin raised."); }, "Brienne of Tarth"],
  ["the first she names, spoken to", () => { spoke("j"); player("\"Enough of that, Jaime.\" She looked to Davren. \"Well? You were there.\""); }, "Jaime Lannister"],
  ["the record is a reply behind: Brienne spoke a moment ago, the record still has her in the yard", () => {
    where("Yvenna Hightower", "the solar"); where("Brienne of Tarth", "the training yard"); spoke("b", "\"My lady.\""); spoke("j"); player("Yvenna glanced at Brienne.");
  }, "Brienne of Tarth"],
  ["my message names nobody: whoever I am answering, not someone their reply mentioned", () => { spoke("j", "Jaime thought of Davren's warning and poured the wine."); player("\"According to you something is at my door, so I guess I'm running barefoot.\""); }, "Jaime Lannister"],
  ["my message names nobody, and their reply named nobody: still them, not the next down the list", () => { spoke("a"); spoke("j", "\"Something is at your door.\""); player("\"Bad news. They're not in my bedroom.\""); }, "Jaime Lannister"],
  ["unless their reply spoke to someone: then the one asked answers", () => { spoke("j", "\"Davren, get the crate from under the bed.\""); player("She pulled on her socks."); }, "Davren Baratheon"],
  ["a letter to someone far away does not summon him", () => { where("Yvenna Hightower", "the solar"); where("Davren Baratheon", "Storm's End"); spoke("j"); player("Yvenna wrote to Davren at Storm's End, then looked up at Arys."); }, "Arys Oakheart"],
];
for (const [name, set, want] of cases) test(name, () => { seed(); set(); expect(next()).toBe(want); });
