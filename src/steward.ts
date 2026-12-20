/**
 * The Steward: the one who keeps the records while the story is being told.
 *
 * A second, quieter model call that runs after replies, reads what has just
 * happened, and reports it — so that Story World knows what day it is and what
 * has happened without the story model having to remember four hundred
 * messages of it. It can be a different, cheaper model from the one telling
 * the story, and most of the time it will be: GLM, DeepSeek, Kimi, Gemma.
 * Everything in this file assumes that model is having a bad day.
 *
 * So the Steward is never trusted, only checked:
 *
 * - **It answers in lines, not JSON.** `TIME | three days | "quote"`. A small
 *   model gets a line right far more often than a nested object, and one bad
 *   line costs that line, not the whole answer.
 * - **Every line quotes the story.** The quote has to actually be there — in
 *   the text the Steward was shown, outside any tracker block — or the line
 *   is dropped. That one rule throws out most invented events, and it also
 *   says which message a fact came from.
 * - **It never does arithmetic.** It says how long, and src/calendar.ts
 *   decides whether that can be read at all.
 * - **It never names anybody new by typing.** It is given a numbered list of
 *   who is in the story and answers with numbers, so "Jamie" and "Ser Jaime"
 *   cannot become two more Jaimes.
 * - **Anything big waits for a person.** A jump past the chosen limit is
 *   proposed, not applied.
 *
 * And it never writes into a message. What it finds goes into the chronicle
 * and nowhere else; the story on screen is exactly what the story model wrote.
 *
 * Pure: calling the model and storing what survives is index.ts's business.
 */

import { HORIZON_PICK, HORIZON_RULE, LIFELONG_RULE, aimFields, mayEnd } from "./horizon";
import { fielded } from "./fields";
import { later, readSpan, type Calendar, type Moment } from "./calendar";
import { BOND_STEP, STATUS_FIELDS, type StatusField } from "./chronicle";
import { namedAsThing } from "./persons";
import { isRole } from "./whispers";

/** Someone the Steward may refer to, by number. */
export type Person = {
  name: string;
  note?: string;
  /** In the scene now. Only they have their status tracked. */
  present?: boolean;
  /** Tracked somewhere else when last seen: still tracked, but told so, so the scene is not laid at their door. */
  elsewhere?: string;
  /** Tracked, and where they are is not established (A17): neither here nor away. */
  unplaced?: boolean;
  /** What the tracker already says about them, so only changes are reported. */
  known?: Partial<Record<StatusField, string>>;
};

/** One message as the Steward is shown it. */
export type Passage = { id: string; who: string; text: string };

export type Claim =
  | { kind: "time"; span: number; said: string; evidence: string; message_id: string; proposed: boolean }
  | { kind: "event"; title: string; people: string[]; evidence: string; message_id: string; by?: string[]; saw?: string[] }
  | { kind: "status"; subject: string; field: StatusField; value: string; evidence: string; message_id: string }
  | { kind: "bond"; from: string; to: string; amount: number; label: string; evidence: string; message_id: string }
  | { kind: "faction"; name: string; description: string; symbol: string; evidence: string; message_id: string }
  | { kind: "thread"; name: string; open: boolean; evidence: string; message_id: string }
  | { kind: "scene"; evidence: string; message_id: string; to?: string }
  | { kind: "death"; subject: string; evidence: string; message_id: string }
  | { kind: "person"; name: string; who: string; here: boolean; evidence: string; message_id: string }
  /** The party rose or fell in a known faction's eyes: one step (Story mode; at the table the narrator marks it). */
  | { kind: "standing"; faction: string; step: 1 | -1; evidence: string; message_id: string }
  /** Where the scene now is (Story mode; at the table the narrator marks it). */
  | { kind: "place"; where: string; evidence: string; message_id: string }
  /** Where one of the chat's own characters is, physically (A17): here or away on the story's words, or unsure. */
  | { kind: "who"; subject: string; state: "here" | "away" | "unsure"; evidence: string; message_id: string }
  /**
   * An aim moved by the story itself (D-0038): one held already achieved or dropped, by its id; or a new one taken up
   * openly by one of the chat's own characters. The same agenda entries the Offstage keeps.
   */
  | { kind: "aim"; change: "achieved" | "dropped" | "new"; subject: string; aim?: string; goal?: string; why?: string; horizon?: string; evidence: string; message_id: string };

export type Dropped = { line: string; why: string };

/** How far time may move on its own before a person is asked; -1 for never ask. */
export type Limits = { askAboveMinutes: number; maxEvents: number; maxStatus: number; maxBonds: number; maxFactions: number; maxThreads?: number };

export const DEFAULT_LIMITS: Limits = { askAboveMinutes: 7 * 1440, maxEvents: 5, maxStatus: 12, maxBonds: 6, maxFactions: 3, maxThreads: 3 };

/**
 * Whether the Steward keeps the tracker, or a preset does and it should stay
 * out of it; and the factions already known, so it does not propose them again.
 */
export type Options = {
  tracking: boolean;
  factions?: string[];
  threads?: string[];
  /** Matters moving out of sight that the story may have brought out. A thread opened under one of these names is that one. */
  surfacing?: string[];
  /**
   * The planned scene a followed apocryphon is in, so the Steward can say when
   * it has ended — and the scenes planned after it, numbered, so it can say the
   * story has already moved on into one of them.
   */
  scene?: { title: string; ending: string; ahead?: { id: string; title: string; setting?: string }[] };
  /**
   * Story mode: the Steward also keeps the world facts the table's narrator marks keep there (R1, one state):
   * where the scene is, and the party's standing with the factions already known.
   */
  world?: boolean;
  /**
   * The chat's own characters, whose physical whereabouts the Steward assesses in the same reading (A17): WHO lines,
   * here or away with a quote, or unsure. In both modes; at the table not the narrator.
   */
  presence?: string[];
  /**
   * At the table, the founding card: it narrates, and it is also a character of its own. Asked about like the others,
   * with narrating set apart from being there.
   */
  narrator?: string;
  /**
   * Aims (D-0038): those held now, numbered in this order, and who may take up a new one — the chat's own characters.
   * Absent, nothing about aims is asked.
   */
  aims?: { id: string; who: string; goal: string; horizon?: string }[];
  aimHolders?: string[];
};

/**
 * Blocks a preset has the story model write its working-out into. They are
 * folded away on screen, and they are cut out of what the Steward reads:
 * a tracker's "Location: the stables" is the story model's guess about the
 * story, not the story, and a quote taken from one proves nothing.
 */
const SCAFFOLD = /<(status|tracker|thinking|think|thoughts|true_thoughts|analysis|reasoning|scene_plan|scene-plan|sceneplan|plan|notes|momentum|threads|summary|details)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;

/** A message as the Steward should read it: the story, without the scaffolding. */
/**
 * A tracker written as headed text rather than tags — `@Status` on a line of
 * its own and the entries under it, to the next blank line. The model's own
 * bookkeeping, which can be wrong, and never the story it is keeping.
 */
const AT_BLOCK = /(^|\n)@[A-Z][A-Za-z'’]*(?: [A-Za-z'’]+){0,3}[ \t]*:?[ \t]*\n(?:[^\n]*\S[^\n]*(?:\n|$))+/g;

/**
 * A reply without its tracker sheets — <tracker>/<status> blocks and the
 * headed @Status kind — and nothing else touched. What the conversation sent
 * to the model keeps them only on the latest few replies: an old sheet is
 * the state as it was, which the model reads as the state as it is.
 */
const SHEET_TAGS = /<(status|tracker)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
export function withoutSheets(text: string): string {
  const t = String(text ?? "");
  if (!/<(status|tracker)\b/i.test(t) && !/(^|\n)@[A-Z]/.test(t)) return t;
  return t.replace(SHEET_TAGS, "").replace(AT_BLOCK, "$1").replace(/\n{3,}/g, "\n\n").trim();
}

const HIDDEN_BLOCKS = /<(status|tracker|think|thinking)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
export function storyOnly(text: string): string {
  return String(text ?? "")
    // A sheet or a model's thinking is not story, and neither are its contents (I-D12).
    .replace(HIDDEN_BLOCKS, " ")
    .replace(AT_BLOCK, "$1")
    .replace(SCAFFOLD, " ")
    .replace(/<\/?[a-z][\w-]*[^>]*>/gi, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** The instructions, with the tracker's part only when the Steward is the one keeping it. */
export function stewardSystem(o: Options = { tracking: true }): string {
  return [
    "You keep the records for a story. You read the latest part of it and report what it establishes, as short lines in a fixed format. You never continue the story, never explain yourself, and never answer in JSON.",
    "",
    "Write each finding on its own line, exactly like this:",
    'TIME | how much time passed | "the exact words from the story that show it"',
    'EVENT | a short title for something that happened | who did it, by person number | who saw, heard or overheard it without taking part, by person number, or as they are called if unnamed (a maid), or - | "the exact words from the story that show it"',
    ...(o.tracking ? ['STATUS | person number | what | how they are now | "the exact words from the story that show it"'] : []),
    'DEATH | person number, or their name if they are not listed | "the exact words from the story that show it"',
    'PERSON | their name | who they are, in a few words | here or away | "the exact words from the story that name them"',
    'BOND | person number | person number | + or - | what they are to each other now | "the exact words from the story that show it"',
    'FACTION | its name | what it is, in a few words | one word for its emblem, if the story gives one | "the exact words from the story that show it"',
    'THREAD | open or settled | a short name for it | "the exact words from the story that show it"',
    ...(o.world ? ['PLACE | where the scene is now, in a few words | "the exact words from the story that show it"'] : []),
    ...(o.presence?.length ? ['WHO | person number | here or away | "the exact words from the story that show it"', "WHO | person number | unsure"] : []),
    ...(o.aimHolders?.length ? [
      ...(o.aims?.length ? ['AIM | achieved or dropped | aim number | why it is over, in a few words | "the exact words from the story that show it"'] : []),
      `AIM | new | person number | what they now mean to bring about, in a few words | ${HORIZON_PICK.replace(/^how far ahead it looks: /, "")} | why, from where they stand | "the exact words from the story that show it"`,
    ] : []),
    ...(o.world && o.factions?.length ? ['STANDING | a faction already known | + or - | "the exact words from the story that show it"'] : []),
    ...(o.scene ? ['SCENE | done | "the exact words from the story that show the planned scene has reached its end"'] : []),
    ...(o.scene?.ahead?.length ? ['SCENE | number of a scene planned later | "the exact words from the story that show the story is now in that scene"'] : []),
    "",
    "Rules:",
    "- The quote must be copied exactly from the story: four to twenty-five words, in the story's own language.",
    "- TIME when the story shows time passing: \"three days later\", \"they rode until dawn\" — and also when it simply moves on to a later part of the day or the next one without saying how long: they wake to morning light (\"the next morning\"), the sun has set (\"until dusk\"), they sleep the night (\"until dawn\"). Say how long in plain words (\"3 days\", \"until dawn\", \"the next morning\"). One line for each step, in the order they happen.",
    "- EVENT only for something that actually happened in this part. Not plans, threats, guesses, dreams, or memories of the past. Something someone said is an event only as their saying it (\"Yvenna tells the maid Jaime is in love\"), never as the thing said being true.",
    "- Who did it: those who took part; someone telling another something did it, and the one told heard it: write the one told under who saw or heard it, named or as they are called (a stable boy), and say in the title what was told, not only that something was (\"Yvenna tells a stable boy Jaime keeps a lover among the septas\", never \"Yvenna plants a rumor\"). Who saw it: anyone who watched, overheard or came upon it without taking part, even hidden. Record the deed once, with its watchers; someone's watching is an event of its own only if the watching itself matters.",
    ...(o.tracking ? [
      "- STATUS only for people marked (here), or marked last known elsewhere when this part of the story shows them — arriving, leaving, seen or heard of — using their number from the list, and only when the story changes something about them or shows it for the first time. Never give someone elsewhere what was done or said in a scene they are not in.",
      "- For STATUS, \"what\" is one of: physical (injuries, health, tiredness), mental (mood, state of mind), clothes (what they wear), location (where they are), inventory (what they carry), home (where they live, only when the story says they live there or have moved there; a title, a birthplace or lands they hold are not a home). Say how they are now in a few words.",
    ] : []),
    "- DEATH when anyone dies in this part of the story — whoever and wherever they are, in the scene or far from it. Only a death that happens here: not wounded, not dying, not feared dead, not a death remembered from before.",
    "- PERSON for someone the story names who is not on the list and could matter again: someone who appears, or a real person spoken of who lives somewhere in this world — a lord, a queen, a rival, a messenger with a name. Their name as the story gives it. here only if they are present in this scene with the player — seen, speaking or acting there; away if they are only spoken of, written to, remembered, or said to be somewhere else, even nearby (Lord Leyton up in his tower while they wait at the gate is away). Not crowds, not someone only remembered as dead, not animals, not a title with no name. At most three.",
    "- BOND when how the first person feels about the second changes: + warmer, - colder. It goes one way: write it twice if both change.",
    "- FACTION only for a group the story names — a house, guild, order, company — that is not already listed. Leave the emblem empty if the story gives none.",
    "- THREAD open for something the story leaves hanging that should come back: a promise, a secret, a debt, a question, a letter not yet answered. THREAD settled when one of the open threads listed is resolved here — use its name exactly as listed.",
    ...(o.world ? ["- PLACE only when the scene moves somewhere new, or first shows where it is: the place the player is now, not somewhere only spoken of. One line at most."] : []),
    ...(o.presence?.length ? [`- WHO for each of these, once, by their number: ${o.presence.join(", ")}. here only if this part of the story shows them physically in the scene with the player at its end — seen, speaking or acting there; away if it shows them somewhere else, or leaving; unsure, with no quote, if it does not show where they are. Being spoken to, written to, called for, looked for or remembered is not being here.`] : []),
    ...(o.presence?.length && o.narrator ? [`- ${o.narrator} also narrates this story: telling it, describing a place, or speaking for other people is not ${o.narrator} being there. here only if the story shows ${o.narrator} themself, as a person, in the scene.`] : []),
    ...(o.aimHolders?.length ? [
      `- AIM only when this part of the story plainly shows it. Most parts change no aim: write none rather than guess.${o.aims?.length ? ` achieved when one of these aims has come to pass in the story; dropped when it can no longer happen or its holder plainly gives it up: ${o.aims.map((a, i) => `${i + 1}. ${a.who}: ${a.goal} (${a.horizon || "goal"})`).join("; ")}. ${HORIZON_RULE}` : ""} A new aim says ${HORIZON_PICK}. ${LIFELONG_RULE}`,
      `- AIM new only when one of these people shows, in this part, that they want something that will last — a purpose they take up, or an enduring desire they make plain, even privately, reluctantly or ashamedly, even one they take back or will not act on — not a passing remark, a feeling of the moment, a mood or one act: ${o.aimHolders.join(", ")}. An aim is what they want, not only what they have planned: a desire need not be put as a plan to count, and taking back an embarrassing confession is not giving the desire up. A lasting want is an AIM even when the same words also show a mood (STATUS) or a feeling for someone (BOND): write those too, but the want itself belongs here. Two wants are one only when they are the same want: wanting to belong to someone, or to be someone's, is not the same as a task like keeping them safe. Never for a purpose an aim of theirs already covers, and never invented to have something to say. At most two AIM lines.`,
    ] : []),
    ...(o.world && o.factions?.length ? ["- STANDING when the player's own deeds or words clearly raise (+) or lower (-) how a listed faction regards them: a favour done, an insult given, a promise to it kept or broken. Not other people's standing, not mere feelings of one member."] : []),
    ...(o.scene ? ["- SCENE done only when this part of the story actually reaches the end of the planned scene given below. Not when it is merely heading there. If reaching it also settles one of the open threads, write that THREAD settled line too, with its own quote."] : []),
    ...(o.scene?.ahead?.length ? ["- SCENE with a number only when the story has clearly already moved into one of the scenes planned later — its people, its place and what it is about are happening now."] : []),
    "- At most three TIME lines and five EVENT lines.",
    "- If nothing worth recording happened, write only: NONE",
  ].join("\n");
}

export const STEWARD_SYSTEM = stewardSystem();

/**
 * The last thing read, after the story: what to do with it. "Write your lines now" was read by a small model as
 * "go on with the story", and it did — the date, then the last two lines again. Named, with the shape of a line,
 * the same model wrote lines. The example's words are in no story: copied, its quote is found nowhere, and it is
 * dropped like any other line that does not quote what was said.
 */
export const REPORT_NOW = "That is the story to read. Now report on it, and only on it: lines in the format above, each its kind, then its parts set apart by |, ending in the story's own words in quotes, like this:\n"
  + 'EVENT | The duke sets his seal to the treaty | 2 | 3, a page | "he pressed his seal into the wax"\n'
  + "or, if nothing in it is worth recording, the single word NONE. Do not continue the story.";

/** The part of the request that changes: who is here, when it is, and what was said. */
export function stewardPrompt(people: Person[], nowText: string, passages: Passage[], o: Options = { tracking: true }): string {
  const roster = people.length
    ? people.map((p, i) => {
        const notes = [p.note, o.tracking && p.present ? (p.elsewhere ? `last known elsewhere: ${p.elsewhere}` : p.unplaced ? "whereabouts not established" : "here") : ""].filter(Boolean).join(", ");
        return `${i + 1}. ${p.name}${notes ? ` (${notes})` : ""}`;
      }).join("\n")
    : "(nobody named yet)";
  const known = o.tracking
    ? people.map((p, i) => {
        const facts = STATUS_FIELDS.filter((f) => p.present && p.known?.[f]).map((f) => `${f}: ${p.known![f]}`);
        return facts.length ? `${i + 1}. ${p.name} — ${facts.join("; ")}` : "";
      }).filter(Boolean)
    : [];
  const story = passages
    .map((p) => `${p.who}: ${storyOnly(p.text)}`)
    .filter((l) => l.trim())
    .join("\n\n");
  const already = known.length ? `\n\nAlready known about them (report only what changes):\n${known.join("\n")}` : "";
  const groups = o.factions?.length ? `\n\nFactions already known: ${o.factions.join(", ")}` : "";
  const threads = (o.threads?.length ? `\n\nOpen threads: ${o.threads.join("; ")}` : "")
    + (o.surfacing?.length ? `\n\nMatters that may have come into the open — open one, by this exact name, only if this passage plainly shows it: ${o.surfacing.join("; ")}` : "");
  const ahead = o.scene?.ahead?.length
    ? `\nScenes planned after it:\n${o.scene.ahead.map((a, i) => `${i + 1}. ${a.title || "untitled"}${a.setting ? ` (${a.setting})` : ""}`).join("\n")}`
    : "";
  const scene = o.scene ? `\n\nThe planned scene now: ${o.scene.title || "untitled"} — it ends when: ${o.scene.ending}${ahead}` : "";
  return `People in this story:\n${roster}${already}${groups}${threads}${scene}\n\nIt is now: ${nowText}\n\nThe story so far, latest part:\n\n${story}\n\n${REPORT_NOW}`;
}

/**
 * Some models will not take a system prompt at all — Gemma on Google's own
 * API refuses one outright — so for them the instructions go in front of the
 * request instead. It costs nothing for the models that would have accepted
 * it the other way, but it is only done where it is known to be needed.
 */
export function needsFoldedSystem(model: string): boolean {
  return /gemma/i.test(String(model ?? ""));
}

export function stewardRequest(model: string, people: Person[], nowText: string, passages: Passage[], o: Options = { tracking: true }) {
  const user = stewardPrompt(people, nowText, passages, o);
  const system = stewardSystem(o);
  return needsFoldedSystem(model)
    ? { system: "", messages: [{ role: "user" as const, content: `${system}\n\n---\n\n${user}` }] }
    : { system, messages: [{ role: "user" as const, content: user }] };
}

// ---- reading the answer ---------------------------------------------------

const KIND_WORDS: Record<string, "time" | "event" | "status" | "bond" | "faction" | "thread" | "scene" | "death" | "person" | "standing" | "place" | "who" | "aim" | "none"> = {
  AIM: "aim", AIMS: "aim", GOAL: "aim", AMBITION: "aim",
  STANDING: "standing", REPUTATION: "standing",
  PLACE: "place", LOCATION: "place", SETTING: "place",
  WHO: "who", PRESENCE: "who", PRESENT: "who",
  PERSON: "person", NEWPERSON: "person", CHARACTER: "person", NPC: "person", NEWCHARACTER: "person",
  DEATH: "death", DIED: "death", DEAD: "death", DIES: "death", KILLED: "death", SLAIN: "death",
  SCENE: "scene", SCENEDONE: "scene",
  THREAD: "thread", THREADS: "thread", PLOTTHREAD: "thread", HOOK: "thread", LOOSEEND: "thread",
  BOND: "bond", RELATIONSHIP: "bond", RELATION: "bond", FEELING: "bond",
  FACTION: "faction", GROUP: "faction", HOUSE: "faction", ORGANISATION: "faction", ORGANIZATION: "faction",
  TIME: "time", TIMEPASSED: "time", TIMESKIP: "time", ELAPSED: "time", DURATION: "time",
  EVENT: "event", EVENTS: "event", HAPPENED: "event",
  STATUS: "status", STATE: "status", CONDITION: "status", TRACKER: "status",
  NONE: "none", NOTHING: "none", NULL: "none",
};

/**
 * The answer with the model's thinking taken out. Reasoning models are told
 * not to think here, and some of them do anyway, inline: a `<think>` block
 * with no end means everything after it is thinking too, and none of it is
 * an answer.
 */
export function withoutThinking(raw: string): string {
  let t = String(raw ?? "");
  t = t.replace(/<(think|thinking|reasoning)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "\n");
  t = t.replace(/<(think|thinking|reasoning)\b[^>]*>[\s\S]*$/i, "\n");
  // A closing tag with no opening one: the provider stripped the opening.
  const close = t.search(/<\/(think|thinking|reasoning)\s*>/i);
  if (close >= 0) t = t.slice(t.indexOf(">", close) + 1);
  return t;
}

/** One line, made comparable: bullets, numbering, bold and odd separators gone. */
function tidyLine(line: string): string {
  return line
    .trim()
    .replace(/^(?:[-*•·>]+|\d{1,3}[.)、]|[(（]\d{1,3}[)）])\s*/, "")
    .replace(/[｜¦│┃]/g, "|")
    .replace(/\*\*|__|`/g, "")
    .trim();
}

const QUOTES = /^["'“”„«»「」『』‘’*_\s]+|["'“”„«»「」『』‘’*_\s.,;:!?。！？，]+$/g;

const unquote = (s: string) => s.replace(QUOTES, "").trim();

export type Parsed = {
  time: { said: string; evidence: string }[];
  events: { title: string; people: string; evidence: string; saw?: string }[];
  status: { who: string; field: string; value: string; evidence: string }[];
  bonds: { from: string; to: string; way: string; label: string; evidence: string }[];
  factions: { name: string; description: string; symbol: string; evidence: string }[];
  threads: { state: string; name: string; evidence: string }[];
  scene: { state: string; evidence: string }[];
  deaths: { who: string; evidence: string }[];
  people: { name: string; who: string; here: boolean; evidence: string }[];
  standing: { faction: string; way: string; evidence: string }[];
  place: { where: string; evidence: string }[];
  who: { who: string; state: string; evidence: string }[];
  aims: { change: string; ref: string; goal: string; why: string; evidence: string; horizon?: string }[];
  none: boolean;
  dropped: Dropped[];
  /** Lines that were not findings at all — chatter, headings — counted, not judged. */
  noise: number;
};

/** The answer as lines, before anything is checked against the story. */
export function parseAnswer(raw: string): Parsed {
  const out: Parsed = { time: [], events: [], status: [], bonds: [], factions: [], threads: [], scene: [], deaths: [], people: [], standing: [], place: [], who: [], aims: [], none: false, dropped: [], noise: 0 };
  const text = fielded(withoutThinking(raw).replace(/```[a-z]*\n?/gi, ""));
  for (const original of text.split(/\r?\n/)) {
    const line = tidyLine(original);
    if (!line) continue;
    const parts = line.split("|").map((p) => p.trim());
    const kind = KIND_WORDS[parts[0].toUpperCase().replace(/[^A-Z]/g, "")];
    if (!kind) {
      if (/^none\b/i.test(line)) out.none = true;
      else out.noise++;
      continue;
    }
    if (kind === "none") { out.none = true; continue; }
    // "WHO | 2 | unsure" has nothing to quote: it says the story does not show where they are.
    if (kind === "who" && parts.length >= 3 && /^(unsure|unknown|unclear|not shown)$/i.test(unquote(parts[2]).trim())) {
      out.who.push({ who: unquote(parts[1]), state: "unsure", evidence: "" }); continue;
    }
    if (parts.length < 3) { out.dropped.push({ line: original.trim(), why: "no quote from the story" }); continue; }
    const evidence = unquote(parts[parts.length - 1]);
    const first = unquote(parts[1]);
    if (!evidence) { out.dropped.push({ line: original.trim(), why: "no quote from the story" }); continue; }
    if (!first) { out.dropped.push({ line: original.trim(), why: "nothing between the bars" }); continue; }
    if (kind === "bond") {
      if (parts.length < 5) { out.dropped.push({ line: original.trim(), why: "a BOND line needs two people, which way, and a quote" }); continue; }
      out.bonds.push({ from: first, to: unquote(parts[2]), way: unquote(parts[3]), label: parts.length > 5 ? unquote(parts.slice(4, -1).join(" ")) : "", evidence });
    } else if (kind === "scene") {
      out.scene.push({ state: first, evidence });
    } else if (kind === "death") {
      out.deaths.push({ who: first, evidence });
    } else if (kind === "person") {
      // "here" or "away" before the quote, if it was given: without it, someone named is only known of — being
      // spoken of is not being in the room, and the room is the narrator's to fill, not the Steward's to assume.
      const middle = parts.slice(2, -1).map(unquote);
      const place = middle.length && /^(here|present|in the scene|away|elsewhere|absent|offstage)$/i.test(middle[middle.length - 1].trim()) ? middle.pop()!.trim() : "";
      out.people.push({ name: first, who: middle.join(" "), here: /^(here|present|in the scene)$/i.test(place), evidence });
    } else if (kind === "aim") {
      // "AIM | achieved | 2 | why | quote" or "AIM | new | 3 | what | horizon | why | quote" — the older forms, with no
      // why on an end or no horizon on a new aim, are still read (D-0042).
      if (parts.length < 4) { out.dropped.push({ line: original.trim(), why: "an AIM line needs a change, a number, and a quote" }); continue; }
      const f = aimFields(parts.slice(3, -1).map(unquote));
      const horizon = f.horizon;
      out.aims.push({ change: first.toLowerCase(), ref: unquote(parts[2]), goal: parts.length > 4 ? f.goal : "",
        why: f.why.replace(/ \| /g, " "), evidence, ...(horizon ? { horizon } : {}) });
    } else if (kind === "who") {
      if (parts.length < 4) { out.dropped.push({ line: original.trim(), why: "a WHO line needs a person, here or away, and a quote" }); continue; }
      out.who.push({ who: first, state: unquote(parts[2]).trim().toLowerCase(), evidence });
    } else if (kind === "thread") {
      if (parts.length < 4) { out.dropped.push({ line: original.trim(), why: "a THREAD line needs open or settled, a name, and a quote" }); continue; }
      out.threads.push({ state: first, name: unquote(parts.slice(2, -1).join(" ")), evidence });
    } else if (kind === "faction") {
      if (parts.length < 4) { out.dropped.push({ line: original.trim(), why: "a FACTION line needs a name, what it is, and a quote" }); continue; }
      out.factions.push({ name: first, description: unquote(parts[2]), symbol: parts.length > 4 ? unquote(parts[3]) : "", evidence });
    } else if (kind === "status") {
      if (parts.length < 5) { out.dropped.push({ line: original.trim(), why: "a STATUS line needs who, what, how and a quote" }); continue; }
      out.status.push({ who: first, field: unquote(parts[2]), value: unquote(parts.slice(3, -1).join(" | ")), evidence });
    } else if (kind === "standing") {
      if (parts.length < 4) { out.dropped.push({ line: original.trim(), why: "a STANDING line needs a faction, + or -, and a quote" }); continue; }
      out.standing.push({ faction: first, way: unquote(parts[2]), evidence });
    } else if (kind === "place") {
      out.place.push({ where: first, evidence });
    } else if (kind === "time") out.time.push({ said: first, evidence });
    // "EVENT | title | doers | watchers | quote" (D-0044), or the older "EVENT | title | people | quote".
    else if (parts.length >= 5) out.events.push({ title: first, people: parts[2], saw: parts.slice(3, -1).join(","), evidence });
    else out.events.push({ title: first, people: parts.length > 3 ? parts.slice(2, -1).join(",") : "", evidence });
  }
  return out;
}

/**
 * A finished answer at the end of a model's thinking, or "" (I-W25). Some services hand a thinking model's answer
 * back as its thinking and leave the answer empty; the thinking before it is drafts — "WHO | 1 | here — no wait",
 * "Skip", "I'll include" — and none of that is the Story World's. So only the thinking's last lines, and only when
 * every one of them is a whole line of the answer's form (or NONE): read from the end, stopping at the first line
 * that is not. Called only for a reading the model finished; one cut off proves nothing about where it would end.
 */
export function completedAnswer(thought: string): string {
  return finalLines(thought, (line) => {
    const p = parseAnswer(line);
    return p.noise === 0 && p.dropped.length === 0
      && (p.none || [p.time, p.events, p.status, p.bonds, p.factions, p.threads, p.scene, p.deaths, p.people, p.standing, p.place, p.who, p.aims].some((x) => x.length));
  });
}

/**
 * The block of whole answer lines a finished reading's thinking ends with (I-W25, D-0040; the Offstage's readers too,
 * D-0041): read from the end, each line must be one `whole` says is a line of the answer's form, and none may be talk to
 * itself ("— no wait", "Hmm", "I'll include", a question). Drafts above the block are never read.
 */
export function finalLines(thought: string, whole: (line: string) => boolean): string {
  const lines = withoutThinking(String(thought ?? "")).split(/\r?\n/);
  const kept: string[] = [];
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (!line) { if (kept.length) break; continue; }
    if (!whole(line) || /\b(no wait|hmm|i'll|i will|maybe|actually|skip|let me|should i)\b|\?\s*$/i.test(line)) break;
    kept.unshift(line);
  }
  return kept.join("\n");
}

// ---- checking it against the story ---------------------------------------

/*
 * No \p{...} in here, and nothing else that needs ICU. The phone's Node is
 * built without it, and there a Unicode property escape is not a slow regex
 * but a syntax error in the whole bundle: Node stops before the first line
 * runs and the app dies with nothing recorded. Plain ranges do the same job.
 * PUNCTUATION is ASCII and Latin-1 symbols, the general and supplemental
 * punctuation blocks, CJK punctuation and the full-width forms; the apostrophe
 * is left out of it on purpose.
 */
const PUNCTUATION = /[\u0000-\u0026\u0028-\u002F\u003A-\u0040\u005B-\u0060\u007B-\u00BF\u00D7\u00F7\u2000-\u206F\u2E00-\u2E7F\u3000-\u303F\uFF00-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]+/g;

/** NFKC where the runtime can do it; the text as it is where it cannot. */
function folded(text: string): string {
  try { return text.normalize("NFKC"); } catch { return text; }
}

/** Text reduced to its words: case, accents of punctuation, quotes and dashes no longer matter. */
function words(text: string): string[] {
  return folded(String(text ?? ""))
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(PUNCTUATION, " ")
    .replace(/'/g, "")
    .split(/\s+/)
    .filter(Boolean);
}

/** Languages written without spaces are compared by characters instead of words. */
const unspaced = (s: string) => /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF\u3040-\u309F\u30A0-\u30FF\u31F0-\u31FF\uFF66-\uFF9F\u0E00-\u0E7F]/.test(s);

function lcs(a: string[], b: string[]): number {
  let prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Which message a quote came from, or null if it did not come from any.
 *
 * Exact, once case and punctuation are set aside — or as near as a model
 * copying by hand gets: every word but one or two, in order, inside a single
 * message. A quote too short to mean anything ("he left") proves nothing and
 * is refused. When a quote appears in more than one message, the latest is
 * the one it is about.
 */
export function findEvidence(quote: string, passages: Passage[]): string | null {
  const q = words(quote);
  const tokens = unspaced(quote) ? [...q.join("")] : q;
  if (unspaced(quote) ? tokens.length < 6 : tokens.length < 3) return null;
  if (tokens.length > 60) return null;
  for (let i = passages.length - 1; i >= 0; i--) {
    const body = words(storyOnly(passages[i].text));
    const hay = unspaced(quote) ? [...body.join("")] : body;
    const joinedQ = tokens.join(" ");
    if (` ${hay.join(" ")} `.includes(` ${joinedQ} `)) return passages[i].id;
  }
  // Near misses: a dropped article, "the" for "a". Only within a stretch of
  // the message about as long as the quote — the same words scattered across
  // a long reply are not a quotation of anything.
  const allowed = tokens.length >= 8 ? 2 : 1;
  const want = new Set(tokens);
  for (let i = passages.length - 1; i >= 0; i--) {
    const body = words(storyOnly(passages[i].text));
    const hay = unspaced(quote) ? [...body.join("")] : body;
    for (let s = 0; s < hay.length; s++) {
      if (!want.has(hay[s])) continue;
      const kept = lcs(tokens, hay.slice(s, s + tokens.length + allowed));
      if (tokens.length - kept <= allowed && kept / tokens.length >= 0.85) return passages[i].id;
    }
  }
  return null;
}

/** Which of the listed people a reference means: a number from the list, or a name that matches one. */
export function whoIs(ref: string, people: Person[]): Person | null {
  const r = String(ref ?? "").trim().replace(/^#/, "");
  if (/^\d+$/.test(r)) return people[Number(r) - 1] ?? null;
  const want = r.toLowerCase();
  if (!want) return null;
  return people.find((p) => p.name.toLowerCase() === want)
    ?? people.find((p) => p.name.toLowerCase().split(/\s+/)[0] === want)
    ?? null;
}

/**
 * The answer, checked: what survives, what was thrown out and why.
 *
 * Time is read by the calendar, not the model — words it cannot read move
 * nothing — and a jump bigger than the limit comes back as a proposal. Only
 * the first readable time line is kept: two in one answer means the model is
 * describing one passage of time twice, or two it has confused.
 */
export function checkAnswer(
  raw: string,
  passages: Passage[],
  people: Person[],
  cal: Calendar,
  now: Moment,
  limits: Limits = DEFAULT_LIMITS,
  o: Options = { tracking: true },
): { claims: Claim[]; dropped: Dropped[]; none: boolean; noise: number } {
  const p = parseAnswer(raw);
  const claims: Claim[] = [];
  const dropped = [...p.dropped];

  // Time, in the order the story tells it: a night and then a morning in one stretch are two steps,
  // each counted from where the last one left the clock — never both from the start.
  let clock = now;
  let lastAt = -1;
  for (const t of p.time) {
    const line = `TIME | ${t.said} | "${t.evidence}"`;
    const times = claims.filter((c) => c.kind === "time");
    if (times.length >= 3) { dropped.push({ line, why: "more than three TIME lines" }); continue; }
    if (times.some((c) => c.kind === "time" && c.proposed)) { dropped.push({ line, why: "after a jump that has to be asked about first" }); continue; }
    const span = readSpan(cal, t.said, clock);
    if (!span) { dropped.push({ line, why: "how long could not be read" }); continue; }
    const at = findEvidence(t.evidence, passages);
    if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
    if (times.some((c) => c.kind === "time" && words(c.evidence).join(" ") === words(t.evidence).join(" "))) { dropped.push({ line, why: "the same words counted twice" }); continue; }
    const where = passages.findIndex((x) => x.id === at);
    if (where < lastAt) { dropped.push({ line, why: "earlier in the story than the time before it" }); continue; }
    const proposed = limits.askAboveMinutes >= 0 && span > limits.askAboveMinutes;
    claims.push({ kind: "time", span, said: t.said, evidence: t.evidence, message_id: at, proposed });
    clock = later(cal, clock, span);
    lastAt = where;
  }

  const seen = new Set<string>();
  for (const e of p.events) {
    const line = `EVENT | ${e.title} | "${e.evidence}"`;
    const title = e.title.replace(/\s+/g, " ").slice(0, 120);
    const key = words(title).join(" ");
    if (!key) { dropped.push({ line, why: "no title" }); continue; }
    if (seen.has(key)) { dropped.push({ line, why: "the same event twice" }); continue; }
    if (seen.size >= limits.maxEvents) { dropped.push({ line, why: "more events than allowed in one go" }); continue; }
    const at = findEvidence(e.evidence, passages);
    if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
    seen.add(key);
    const named = e.people.split(/[,;]+/).map((r) => whoIs(r, people)?.name).filter((n): n is string => !!n);
    // Watchers apart from doers (D-0044): who saw it is not who did it, and the first name in a title decides neither.
    // An unnamed listener ("a maid") is kept as they are called: one of the place's own people (D-0045).
    const watched = (e.saw ?? "").split(/[,;]+/).map((r) => r.trim()).filter((r) => r && r !== "-")
      .map((r) => whoIs(r, people)?.name ?? (isRole(r.replace(/^["“]|["”]$/g, "")) ? r.replace(/^["“]|["”]$/g, "").toLowerCase().slice(0, 40) : undefined))
      .filter((n): n is string => !!n && !named.includes(n));
    claims.push({ kind: "event", title, people: [...new Set([...named, ...watched])], evidence: e.evidence, message_id: at,
      ...(e.saw !== undefined ? { by: [...new Set(named)], saw: [...new Set(watched)] } : {}) });
  }

  const tracked = new Set<string>();
  for (const s of p.status) {
    const line = `STATUS | ${s.who} | ${s.field} | ${s.value} | "${s.evidence}"`;
    if (!o.tracking) { dropped.push({ line, why: "a preset keeps the tracker in this chat" }); continue; }
    const person = whoIs(s.who, people);
    if (!person) { dropped.push({ line, why: "not someone on the list" }); continue; }
    if (!person.present) { dropped.push({ line, why: `${person.name} is not in the scene` }); continue; }
    const field = fieldOf(s.field);
    if (!field) { dropped.push({ line, why: "not one of the things the tracker keeps" }); continue; }
    const value = s.value.replace(/\s+/g, " ").slice(0, 160);
    if (!words(value).length) { dropped.push({ line, why: "no description of how they are" }); continue; }
    const key = `${person.name}\u0000${field}`;
    if (tracked.has(key)) { dropped.push({ line, why: "the same thing about the same person twice" }); continue; }
    if (tracked.size >= limits.maxStatus) { dropped.push({ line, why: "more changes than allowed in one go" }); continue; }
    // Already so: not a change, and not a mistake either. Nothing to record.
    if (words(person.known?.[field] ?? "").join(" ") === words(value).join(" ")) { tracked.add(key); continue; }
    const at = findEvidence(s.evidence, passages);
    if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
    tracked.add(key);
    claims.push({ kind: "status", subject: person.name, field, value, evidence: s.evidence, message_id: at });
  }

  const paired = new Set<string>();
  for (const b of p.bonds) {
    const line = `BOND | ${b.from} | ${b.to} | ${b.way} | ${b.label} | "${b.evidence}"`;
    const from = whoIs(b.from, people);
    const to = whoIs(b.to, people);
    if (!from || !to) { dropped.push({ line, why: "not someone on the list" }); continue; }
    if (from.name === to.name) { dropped.push({ line, why: "a bond is between two people" }); continue; }
    const step = wayOf(b.way);
    if (step === null) { dropped.push({ line, why: "not + or -" }); continue; }
    const key = `${from.name}\u0000${to.name}`;
    if (paired.has(key)) { dropped.push({ line, why: "the same bond twice" }); continue; }
    if (paired.size >= limits.maxBonds) { dropped.push({ line, why: "more bonds than allowed in one go" }); continue; }
    const at = findEvidence(b.evidence, passages);
    if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
    paired.add(key);
    // One step, whatever was asked: "++", "much warmer", "+50" all move it by one.
    claims.push({ kind: "bond", from: from.name, to: to.name, amount: step * BOND_STEP, label: b.label.replace(/\s+/g, " ").slice(0, 60),
      evidence: b.evidence, message_id: at });
  }

  const known = new Set((o.factions ?? []).map(groupKey));
  const named = new Set<string>();
  for (const f of p.factions) {
    const line = `FACTION | ${f.name} | ${f.description} | "${f.evidence}"`;
    const name = f.name.replace(/\s+/g, " ").slice(0, 80);
    const key = groupKey(name);
    if (!key) { dropped.push({ line, why: "no name" }); continue; }
    if (known.has(key)) { dropped.push({ line, why: "already known" }); continue; }
    if (named.has(key)) { dropped.push({ line, why: "the same faction twice" }); continue; }
    if (named.size >= limits.maxFactions) { dropped.push({ line, why: "more factions than allowed in one go" }); continue; }
    const at = findEvidence(f.evidence, passages);
    if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
    named.add(key);
    claims.push({ kind: "faction", name, description: f.description.replace(/\s+/g, " ").slice(0, 200),
      symbol: f.symbol.slice(0, 40), evidence: f.evidence, message_id: at });
  }

  // Story mode's world facts. A standing only with a faction already known, one step, once per faction; one place,
  // the latest the story shows.
  if (o.world) {
    const stood = new Set<string>();
    for (const s of p.standing) {
      const line = `STANDING | ${s.faction} | ${s.way} | "${s.evidence}"`;
      const f = (o.factions ?? []).find((x) => groupKey(x) === groupKey(s.faction));
      if (!f) { dropped.push({ line, why: "not a faction already known" }); continue; }
      const w = s.way.trim();
      const step = /^(\+|up|rises?|raised?|higher|better|warmer|gains?|improves?)/i.test(w) ? 1
        : /^(-|−|–|down|falls?|fell|lower|worse|colder|loses?|drops?)/i.test(w) ? -1 : 0;
      if (!step) { dropped.push({ line, why: "neither + nor -" }); continue; }
      if (stood.has(groupKey(f)) || stood.size >= 2) { dropped.push({ line, why: "more standing than allowed in one go" }); continue; }
      const at = findEvidence(s.evidence, passages);
      if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
      stood.add(groupKey(f));
      claims.push({ kind: "standing", faction: f, step: step as 1 | -1, evidence: s.evidence, message_id: at });
    }
    let place: Claim | null = null;
    for (const pl of p.place) {
      const line = `PLACE | ${pl.where} | "${pl.evidence}"`;
      const where = pl.where.replace(/\s+/g, " ").trim().slice(0, 80);
      const at = findEvidence(pl.evidence, passages);
      if (!at || !where) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
      if (place) dropped.push({ line: `PLACE | ${(place as any).where}`, why: "a later place was given" });
      place = { kind: "place", where, evidence: pl.evidence, message_id: at };
    }
    if (place) claims.push(place);
  } else {
    for (const s of p.standing) dropped.push({ line: `STANDING | ${s.faction} | ${s.way}`, why: "kept by the narrator here" });
    for (const pl of p.place) dropped.push({ line: `PLACE | ${pl.where}`, why: "kept by the narrator here" });
  }

  // Threads: a new one opened, or one already open settled — by its listed name.
  const open = new Map((o.threads ?? []).map((t) => [groupKey(t), t]));
  const surfacing = new Map((o.surfacing ?? []).map((t) => [groupKey(t), t]));
  const touched = new Set<string>();
  for (const t of p.threads) {
    const line = `THREAD | ${t.state} | ${t.name} | "${t.evidence}"`;
    const state = /^(open|opens|opened|new|start|starts|started|begin|begins|raised|added)\b/i.test(t.state) ? "open"
      : /^(settled?|settles|resolved?|resolves|closed?|closes|done|ended?|ends|answered|finished|paid)\b/i.test(t.state) ? "settled" : null;
    if (!state) { dropped.push({ line, why: "not open or settled" }); continue; }
    const name = t.name.replace(/\s+/g, " ").trim().slice(0, 120);
    const key = groupKey(name);
    if (!key) { dropped.push({ line, why: "no name" }); continue; }
    if (touched.has(key)) { dropped.push({ line, why: "the same thread twice" }); continue; }
    if (state === "open" && open.has(key)) { dropped.push({ line, why: "already open" }); continue; }
    if (state === "settled" && !open.has(key)) { dropped.push({ line, why: "not one of the open threads" }); continue; }
    if (touched.size >= (limits.maxThreads ?? 3)) { dropped.push({ line, why: "more threads than allowed in one go" }); continue; }
    const at = findEvidence(t.evidence, passages);
    if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
    touched.add(key);
    claims.push({ kind: "thread", name: state === "settled" ? open.get(key)! : surfacing.get(key) ?? name, open: state === "open", evidence: t.evidence, message_id: at });
  }

  // The planned scene, over: only if there is one, only "done", once, and quoted.
  for (const sc of p.scene) {
    const line = `SCENE | ${sc.state} | "${sc.evidence}"`;
    if (!o.scene) { dropped.push({ line, why: "no planned scene to end" }); continue; }
    const n = Number(String(sc.state).replace(/[^\d]/g, ""));
    const done = /^(done|over|ended?|ends|finished|complete[sd]?|reached)\b/i.test(sc.state);
    const to = !done && Number.isInteger(n) && n >= 1 ? o.scene.ahead?.[n - 1] : undefined;
    if (!done && !to) { dropped.push({ line, why: "not done, and not one of the scenes listed" }); continue; }
    if (claims.some((c) => c.kind === "scene")) { dropped.push({ line, why: "the scene ended twice" }); continue; }
    const at = findEvidence(sc.evidence, passages);
    if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
    claims.push(to ? { kind: "scene", evidence: sc.evidence, message_id: at, to: to.id } : { kind: "scene", evidence: sc.evidence, message_id: at });
  }

  // Deaths: of anyone, in the scene or not — a king dying in another city is the one change the world must
  // never miss. Someone on the list, or a name the story itself uses; quoted, like everything else.
  const story = words(passages.map((x) => `${x.who} ${x.text}`).join(" "));
  const died = new Set<string>();
  for (const dth of p.deaths) {
    const line = `DEATH | ${dth.who} | "${dth.evidence}"`;
    const listed = whoIs(dth.who, people);
    const name = listed?.name ?? dth.who.replace(/\s+/g, " ").trim().slice(0, 60);
    const own = words(name);
    if (!listed && (!own.length || own.length > 5 || !/^[A-Z]/.test(name) || !story.includes(own[0]))) {
      dropped.push({ line, why: "not someone the list or the story names" }); continue;
    }
    if (died.has(name)) { dropped.push({ line, why: "the same death twice" }); continue; }
    if (died.size >= 4) { dropped.push({ line, why: "more deaths than allowed in one go" }); continue; }
    if (/\b(dead|died|slain|killed)\b/i.test(listed?.known?.physical ?? "")) { died.add(name); continue; }
    const at = findEvidence(dth.evidence, passages);
    if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
    died.add(name);
    claims.push({ kind: "death", subject: name, evidence: dth.evidence, message_id: at });
  }

  // Someone new to the world: named in the story, not on the list, and a name rather than a description.
  const met = new Set<string>();
  for (const n of p.people) {
    const line = `PERSON | ${n.name} | ${n.who} | ${n.here ? "here" : "away"} | "${n.evidence}"`;
    const name = n.name.replace(/\s+/g, " ").replace(/^(the|a|an)\s+/i, "").trim().slice(0, 60);
    const own = words(name);
    if (whoIs(name, people)) { dropped.push({ line, why: "already on the list" }); continue; }
    if (!own.length || own.length > 5 || !/^[A-Z\u00C0-\u024F]/.test(name) || !story.includes(own[own.length - 1])) {
      dropped.push({ line, why: "not a name the story uses" }); continue;
    }
    if (namedAsThing(name)) { dropped.push({ line, why: "not someone who can talk" }); continue; }
    if (died.has(name) || claims.some((c) => c.kind === "death" && c.subject === name)) { dropped.push({ line, why: "dies here" }); continue; }
    if (met.has(own.join(" "))) { dropped.push({ line, why: "the same person twice" }); continue; }
    if (met.size >= 3) { dropped.push({ line, why: "more new people than allowed in one go" }); continue; }
    const at = findEvidence(n.evidence, passages);
    if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
    met.add(own.join(" "));
    claims.push({ kind: "person", name, who: n.who.replace(/\s+/g, " ").trim().slice(0, 120), here: n.here, evidence: n.evidence, message_id: at });
  }

  // Where the chat's own characters are (A17): only those asked about, once each; here or away on a quote, the
  // latest the story shows; unsure with none. Whoever it leaves out is not news.
  const assessed = new Set<string>();
  for (const w of p.who) {
    const line = `WHO | ${w.who} | ${w.state}${w.evidence ? ` | "${w.evidence}"` : ""}`;
    if (!o.presence?.length) { dropped.push({ line, why: "not asked for" }); continue; }
    const person = whoIs(w.who, people);
    if (!person || !o.presence.includes(person.name)) { dropped.push({ line, why: "not one of those asked about" }); continue; }
    if (assessed.has(person.name)) { dropped.push({ line, why: "the same person twice" }); continue; }
    const state = /^(here|present|in the scene)$/.test(w.state) ? "here" : /^(away|elsewhere|absent|gone|left|offstage)$/.test(w.state) ? "away" : w.state === "unsure" ? "unsure" : null;
    if (!state) { dropped.push({ line, why: "not here, away or unsure" }); continue; }
    const at = state === "unsure" ? passages[passages.length - 1]?.id : findEvidence(w.evidence, passages);
    if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
    assessed.add(person.name);
    claims.push({ kind: "who", subject: person.name, state, evidence: w.evidence, message_id: at });
  }

  // Aims (D-0038): only when asked; one change to an aim, one new aim to a person, two in all; each quoted.
  const aimed = new Set<string>();
  let aimLines = 0;
  for (const a of p.aims) {
    const line = `AIM | ${a.change} | ${a.ref}${a.goal ? ` | ${a.goal}` : ""} | "${a.evidence}"`;
    if (!o.aimHolders?.length) { dropped.push({ line, why: "not asked for" }); continue; }
    const change = /^(achieved|done|met|fulfilled|succeeded|won|accomplished|complete[d]?)$/.test(a.change) ? "achieved"
      : /^(dropped|abandoned|given up|lost|failed|ended|over)$/.test(a.change) ? "dropped"
      : /^(new|takes up|taken up|begins?|started?|adopted|added)$/.test(a.change) ? "new" : null;
    if (!change) { dropped.push({ line, why: "not achieved, dropped or new" }); continue; }
    if (aimLines >= 2) { dropped.push({ line, why: "more aims than allowed in one go" }); continue; }
    let subject = "", aim: string | undefined, goal: string | undefined, why: string | undefined, horizon: string | undefined;
    if (change === "new") {
      const person = whoIs(a.ref, people);
      if (!person || !o.aimHolders.includes(person.name)) { dropped.push({ line, why: "not one of those who may take up an aim" }); continue; }
      goal = a.goal.replace(/\s+/g, " ").trim().slice(0, 120);
      if (words(goal).length < 2) { dropped.push({ line, why: "no aim given" }); continue; }
      if (aimed.has(`new:${person.name}`)) { dropped.push({ line, why: "two new aims for one person" }); continue; }
      subject = person.name; why = a.why.replace(/\s+/g, " ").trim().slice(0, 300);
      horizon = a.horizon ?? "goal";
      aimed.add(`new:${person.name}`);
    } else {
      const n = Number(String(a.ref).replace(/[^\d]/g, ""));
      const held = Number.isInteger(n) && n >= 1 ? o.aims?.[n - 1] : undefined;
      if (!held) { dropped.push({ line, why: "not one of the aims listed" }); continue; }
      if (aimed.has(held.id)) { dropped.push({ line, why: "the same aim twice" }); continue; }
      // The same standard as the Offstage's judge (D-0042): a lifelong aim ends only with a reason that changes the person,
      // never on a quote of frustration or reluctance alone. Not enough: the aim stays.
      const reason = a.goal || a.why;
      if (!mayEnd(held.horizon, change === "achieved" ? "achieved" : "abandoned", reason, a.evidence)) {
        dropped.push({ line, why: "a lifelong aim needs a lasting reason to end" }); continue;
      }
      why = reason.replace(/\s+/g, " ").trim().slice(0, 300);
      subject = held.who; aim = held.id;
    }
    const at = findEvidence(a.evidence, passages);
    if (!at) { dropped.push({ line, why: "the quote is not in the story" }); continue; }
    if (aim) aimed.add(aim);
    aimLines++;
    claims.push({ kind: "aim", change, subject, aim, goal, why, evidence: a.evidence, message_id: at, ...(horizon ? { horizon } : {}) });
  }

  return { claims, dropped, none: p.none && !claims.length, noise: p.noise };
}

/** +1, -1 or null: which way a bond moved, however a model wrote it. Never more than one step. */
export function wayOf(word: string): 1 | -1 | null {
  const w = String(word ?? "").trim().toLowerCase();
  if (/^\++\d*$|^(up|warmer|better|closer|improves?|improved|positive|increase[sd]?)\b/.test(w)) return 1;
  if (/^[-−–]+\d*$|^(down|colder|worse|cooler|further|worsens?|worsened|negative|decrease[sd]?)\b/.test(w)) return -1;
  return null;
}

/** A faction's name as compared: case, a leading "the", and punctuation set aside. */
export function groupKey(name: string): string {
  return words(name).filter((w, i) => !(i === 0 && w === "the")).join(" ");
}

const FIELD_WORDS: Record<string, StatusField> = {
  physical: "physical", body: "physical", health: "physical", injury: "physical", injuries: "physical", wounds: "physical", condition: "physical",
  mental: "mental", mood: "mental", mind: "mental", emotion: "mental", emotions: "mental", feeling: "mental", feelings: "mental",
  clothes: "clothes", clothing: "clothes", outfit: "clothes", wearing: "clothes", dress: "clothes", attire: "clothes",
  location: "location", place: "location", where: "location", position: "location",
  inventory: "inventory", items: "inventory", carrying: "inventory", holding: "inventory", belongings: "inventory", gear: "inventory",
  home: "home", residence: "home", lives: "home",
};

/** Which of the tracker's fields a word means, if any. */
export function fieldOf(word: string): StatusField | null {
  return FIELD_WORDS[String(word ?? "").toLowerCase().replace(/[^a-z]/g, "")] ?? null;
}
