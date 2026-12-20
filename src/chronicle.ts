/**
 * The chronicle: what has actually happened in one chat.
 *
 * The bookshelf already keeps two kinds of book apart — the Archives, which
 * are true, and the Apocrypha, which are plans. The chronicle is the third
 * thing, and it is not a book at all: it is this chat's own record of its
 * story, which belongs to the chat and to nothing else. Two branches of one
 * story have two chronicles from the moment they part, which is exactly what
 * a shared lorebook could never give them.
 *
 * It is a list of entries, appended to and never rewritten. Nothing in it is
 * a stored "current value": the story's date is worked out by reading the
 * list from the top, and so will a bond's standing and a character's state be
 * when those arrive. That is the whole defence against a bad update — from a
 * small model having an off day, or from anyone. A wrong entry is one more
 * line, and taking it back marks that line undone; there is no earlier value
 * it could have overwritten, so there is nothing for it to have destroyed.
 *
 * Each entry is tied to the message it belongs to. That tie is what lets a
 * branch inherit precisely the history it was cut from: everything up to the
 * fork comes along, nothing after it does, and from then on the two diverge.
 *
 * Pure: storing all of this is index.ts's business.
 */

import { later, type Calendar, type Moment } from "./calendar";

export const KINDS = ["event", "time", "set", "status", "bond", "faction", "standing", "thread", "scene",
  // The Offstage (src/offstage.ts): goals, what people did, what could be noticed, what became true, and threats to be played out.
  "agenda", "offstage", "hook", "consequence", "threat",
  // Word of something done offstage on its way to the player's character: how it travels, what they will hear, when.
  "news",
  // How careful someone is (set by the author), and who knows what — never the thing itself, always a version of it.
  "trait", "knows",
  // Something offstage that makes a planned scene impossible as written: a question for the author.
  "conflict",
  // What someone in the scene privately made of what just happened there: their own take, never told.
  "take",
  // How much people would talk about something someone knows: rated once, it decides how far the rumour goes.
  "gossip",
  // Where a planted rumour really began (D-0045): its claim, who started it and whom it was said to come from. Never
  // an event: what it claims is nobody's fact. The knowings of it point here, as a told thing points at its deed.
  "rumour",
  // Who the Steward read as physically in the scene, away, or not to be told (A17): data { here, away, unsure }.
  "presence",
  // Where the scene was set from a message's words, and what it replaced (I-W/I-D6): taken back with the words.
  "place"] as const;

/**
 * Bonds run from 0 to 100 and start in the middle: a stranger is neither
 * friend nor enemy. The Steward moves one by a single step at a time; only a
 * person sets one outright. Small steps are the point — a model that misreads
 * one scene can nudge a relationship, never overturn it.
 */
export const BOND_START = 50;
export const BOND_STEP = 5;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * What the tracker keeps for each person. Fixed, so a model cannot invent a
 * seventh thing to track, and named for what a reader would call them. `home` is where someone usually lives
 * (I-W27): an address and a default, never where they are — `location` alone says that.
 */
export const STATUS_FIELDS = ["physical", "mental", "clothes", "location", "inventory", "home"] as const;
export type StatusField = (typeof STATUS_FIELDS)[number];
export type Kind = (typeof KINDS)[number];

/**
 * Who may read an entry once a chat is shared. `table` is everyone sitting at
 * it. `hidden` is something the players' characters have not learned yet: the
 * model knows it, the host can reveal it, and until then nobody at the table
 * reads it — the host included, who is a player too when the AI is running
 * the game. A chat nobody else is sitting at shows everything to its owner,
 * who is writing the story and is spoiled by nothing in it.
 *
 * `private` is the Offstage's ledger: what someone plans and does when nobody
 * is watching. Not even the narrator reads it — a secret is kept by not being
 * said — and the author reads it only by unsealing the ledger.
 */
export const VISIBILITY = ["table", "hidden", "private"] as const;
export type Visibility = (typeof VISIBILITY)[number];

/** Where an entry came from, so a bad run can be found and taken back as a whole. */
export const SOURCES = ["user", "scene", "steward", "narrator", "offstage"] as const;
export type Source = (typeof SOURCES)[number];

export type Entry = {
  id: string;
  kind: Kind;
  /** The message this belongs to; null once that message is gone. */
  message_id: string | null;
  /** For "set": the moment the clock is set to. For an event: when it happened. */
  day: number | null;
  minute: number | null;
  /** For "time": how many minutes passed. */
  span: number;
  title: string;
  body: string;
  visibility: Visibility;
  source: Source;
  /** The words in the story this was read from, for anything not written by hand. */
  evidence: string;
  /** The Apocrypha or campaign scene this records, if it records one. */
  scene_id: string | null;
  /** For a status: whose it is, and which of STATUS_FIELDS. The value is the title. */
  subject: string | null;
  field: StatusField | null;
  /** For a bond: whom it is towards. (The subject is whom it is from.) */
  object: string | null;
  /** For a bond or a standing: how far it moves, in points. */
  amount: number;
  /** For a faction: the rest of it — arms, members — as JSON. */
  data: string;
  created_at: number;
  /** Set when taken back. An undone entry is kept, for the record, and counts for nothing. */
  undone_at: number | null;
  /** Waiting for a person to accept it, and counting for nothing until they do. */
  proposed: boolean;
};

const str = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/**
 * Words kept to a length the way a person would shorten them: at the end of a sentence if one ends late enough,
 * else at the end of a word, with "…" — never through the middle of a word. A news item cut at 200 characters
 * flat read "…Brienne was to drill with him t".
 */
export function clip(v: unknown, max: number): string {
  const t = String(v ?? "").replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const room = t.slice(0, max - 1);
  const sentence = Math.max(room.lastIndexOf(". "), room.lastIndexOf("! "), room.lastIndexOf("? "), room.lastIndexOf("; "));
  if (sentence > max * 0.6) return room.slice(0, sentence + 1).trim();
  const word = room.lastIndexOf(" ");
  return (word > max * 0.5 ? room.slice(0, word) : room).replace(/[\s,;:—–-]+$/, "") + "…";
}
const intOrNull = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? n : null;
};
const pick = <T extends string>(v: unknown, from: readonly T[], fallback: T): T =>
  from.includes(v as T) ? (v as T) : fallback;

/** About 1.9 million years of minutes: past anything a story needs, short of anything that breaks arithmetic. */
const MAX_SPAN = 1e12;

/** Whatever came in — a request, a row, a model's answer — made into an entry that cannot surprise anyone. */
export function normaliseEntry(raw: any): Entry {
  const span = Math.round(Number(raw?.span));
  return {
    id: str(raw?.id, 80),
    kind: pick(raw?.kind, KINDS, "event"),
    message_id: str(raw?.message_id, 80) || null,
    day: intOrNull(raw?.day),
    minute: intOrNull(raw?.minute),
    span: Number.isFinite(span) ? Math.max(-MAX_SPAN, Math.min(MAX_SPAN, span)) : 0,
    // Room for a whole piece of news or a scene's worth of what someone did; cut, if ever, between words.
    title: clip(raw?.title, 600),
    body: str(raw?.body, 4000),
    visibility: pick(raw?.visibility, VISIBILITY, "table"),
    source: pick(raw?.source, SOURCES, "user"),
    evidence: str(raw?.evidence, 600),
    scene_id: str(raw?.scene_id, 80) || null,
    subject: str(raw?.subject, 120) || null,
    field: STATUS_FIELDS.includes(raw?.field) ? raw.field : null,
    object: str(raw?.object, 120) || null,
    amount: clamp(Math.round(Number(raw?.amount)) || 0, -100, 100),
    // Room for what an entry carries — a faction's arms and its members, a news item's record of every turn it
    // waited — and never cut short: half of a JSON object is not a shorter one, it is none, and an entry whose data
    // will not read loses all of it.
    data: (() => { const d = str(typeof raw?.data === "object" && raw?.data ? JSON.stringify(raw.data) : raw?.data, 64000);
      if (d.length < 64000) return d; try { JSON.parse(d); return d; } catch { return ""; } })(),
    created_at: Math.round(Number(raw?.created_at)) || 0,
    undone_at: intOrNull(raw?.undone_at),
    proposed: !!Number(raw?.proposed ?? 0) || raw?.proposed === true,
  };
}

/** The ones that count: not taken back, not waiting on anyone, in the order they were written. */
export function live(entries: Entry[]): Entry[] {
  const gone = fallen(entries);
  return entries.filter((e) => !e.undone_at && !e.proposed && !gone.has(e.id)).sort((a, b) => a.created_at - b.created_at);
}

/** The kinds that are about another entry, and so stand only while it does. */
export const DEPENDENT = new Set(["knows", "gossip", "news", "take"]);

/** What an entry stands on: the entry a knowing, a rumour or word on the road is of, the events a take was about. */
export function groundsOf(e: Entry): string[] {
  if (!DEPENDENT.has(e.kind) || !e.data || (!e.data.includes('"of"') && !e.data.includes('"events"'))) return [];
  try {
    const d = JSON.parse(e.data);
    if (Array.isArray(d.events)) return d.events.map(String).filter(Boolean);
    return d.of ? [String(d.of)] : [];
  } catch { return []; }
}

/**
 * Entries that are still on the record but have nothing left to stand on: every entry they are about, among these,
 * has been taken back — and what stood on those, in turn. Taking back "Arys learns the letter names a spy" used to
 * leave both knights knowing it, their thoughts about it, and the rumour of it on its way round the realm. Read so,
 * not written: put the event back and all of it stands again, with nothing to restore by hand. An entry about
 * something not among these — copied from another chat, or gone for good — is left as it is.
 */
export function fallen(entries: Entry[]): Set<string> {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const out = new Set<string>();
  // One put back by hand after its grounds were taken back stands on its own: the author's word on it outranks
  // the cascade (see the restore route). Taken back by hand, it stays taken back whatever becomes of its grounds.
  const stands = (e: Entry) => { try { return !!JSON.parse(e.data || "{}").stands; } catch { return false; } };
  const deps = entries.map((e) => [e, groundsOf(e).filter((id) => byId.has(id))] as const).filter(([e, g]) => g.length && !e.undone_at && !stands(e));
  if (!deps.length) return out;
  const down = (id: string) => !!byId.get(id)?.undone_at || out.has(id);
  for (let grew = true; grew;) {
    grew = false;
    for (const [e, g] of deps) if (!out.has(e.id) && g.every(down)) { out.add(e.id); grew = true; }
  }
  return out;
}

/**
 * How everyone is now: for each person and each field, the latest word on it
 * that counts. A status is never edited in place — a change is a new entry,
 * and taking one back lets the one before it show through again.
 */
export function statusOf(entries: Entry[]): Record<string, Partial<Record<StatusField, Entry>>> {
  const out: Record<string, Partial<Record<StatusField, Entry>>> = {};
  for (const e of live(entries)) {
    if (e.kind !== "status" || !e.subject || !e.field || !e.title) continue;
    (out[e.subject] ??= {})[e.field] = e;
  }
  return out;
}

export type Bond = {
  from: string;
  to: string;
  score: number;
  label: string;
  /** The latest reason it moved, in the story's own words where there are any. */
  memory: string;
  /** Every change, oldest first, each with what it was read from. */
  history: Entry[];
};

/**
 * Every bond, one way round: Loras towards Yvenna is not Yvenna towards
 * Loras. Each change moves the score and is kept, with its evidence, so
 * "why does he feel this way?" always has an answer.
 */
/** Words that say what someone is, not who: "Ser Jaime Lannister" is Jaime Lannister. */
const HONORIFIC = /^(ser|sir|lord|lady|king|queen|prince|princess|maester|septa|septon|the|young|old|grand|master|mistress|captain|commander|my|dame|dr|mr|mrs|ms)$/;
const nameWords = (n: string) => n.toLowerCase().replace(/[^a-z0-9\u00c0-\u024f' -]+/g, " ").split(/[\s-]+/).filter((w) => w && !HONORIFIC.test(w));

/**
 * Which of a set of names are one person, and the name to show for each: "Jaime", "Jaime Lannister" and "Ser Jaime
 * Lannister" are all Jaime Lannister. A shorter name is folded into a longer one only when it starts the same way
 * and there is no other it could be — a bare "Jon" stays itself where there are both a Jon Snow and a Jon Arryn, and a
 * bare "Lannister" is never anyone in particular.
 */
export function samePeople(names: string[]): Map<string, string> {
  const groups = new Map<string, string[]>();
  for (const n of new Set(names)) {
    const k = nameWords(n).join(" ");
    if (k) groups.set(k, [...(groups.get(k) ?? []), n]);
  }
  const keys = [...groups.keys()];
  const into = new Map<string, string>();
  for (const k of keys) {
    const w = k.split(" ");
    const longer = keys.filter((o) => o !== k && o.split(" ").length > w.length && o.split(" ")[0] === w[0] && w.every((x) => o.split(" ").includes(x)));
    if (longer.length === 1) into.set(k, longer[0]);
  }
  const root = (k: string): string => (into.has(k) ? root(into.get(k)!) : k);
  // Shown as the fullest name, without a title where there is a form without one.
  const shown = new Map<string, string>();
  for (const [k, ns] of groups) {
    const r = root(k);
    for (const n of ns) {
      const was = shown.get(r);
      const better = !was || nameWords(n).length > nameWords(was).length
        || (nameWords(n).length === nameWords(was).length && n.split(/\s+/).length < was.split(/\s+/).length);
      if (better) shown.set(r, n);
    }
  }
  const out = new Map<string, string>();
  for (const [k, ns] of groups) for (const n of ns) out.set(n, shown.get(root(k)) ?? n);
  return out;
}

/**
 * How a moment moves a feeling: a whole step from the middle, less the nearer it is to the end it is moving toward.
 * Before, every warm moment was the same five points, and a romance with one in nearly every reply was at 100 in ten
 * of them — the bar full, and saying nothing more. Now it takes a great deal to get there, and one cold moment does
 * not sink a stranger for good. A bar set by hand is exactly what was set.
 */
const eased = (score: number, amount: number) => (amount > 0 ? amount * (100 - score) / 50 : amount * score / 50);

export function bondsOf(entries: Entry[]): Bond[] {
  const out = new Map<string, Bond>();
  const bonds = live(entries).filter((e) => e.kind === "bond" && e.subject && e.object);
  const name = samePeople(bonds.flatMap((e) => [e.subject!, e.object!]));
  // One moment, one move: the Steward and the scene's own reactions both reading the same reply count it once.
  const counted = new Set<string>();
  for (const e of bonds) {
    const from = name.get(e.subject!) ?? e.subject!, to = name.get(e.object!) ?? e.object!;
    if (from === to) continue;
    const key = `${from}\u0000${to}`;
    const b = out.get(key) ?? { from, to, score: BOND_START, label: "", memory: "", history: [] };
    const byHand = e.source === "user";
    const moment = `${key}\u0000${e.message_id}\u0000${Math.sign(e.amount)}`;
    if (!byHand && e.message_id && e.amount && counted.has(moment)) { b.history.push(e); out.set(key, b); continue; }
    if (!byHand && e.message_id) counted.add(moment);
    b.score = clamp(b.score + (byHand ? e.amount : eased(b.score, e.amount)), 0, 100);
    if (e.title) b.label = e.title;
    if (e.body || e.evidence) b.memory = e.body || e.evidence;
    b.history.push(e);
    out.set(key, b);
  }
  for (const b of out.values()) b.score = Math.round(b.score);
  return [...out.values()];
}

export type Faction = {
  key: string;
  name: string;
  description: string;
  /** A blazon (see src/heraldry.ts), or null for arms not yet chosen. */
  arms: unknown;
  members: string[];
  /** How the party stands with them, in tabletop: -100 to 100, starting at 0. */
  standing: number;
  entry: Entry;
};

/**
 * Every faction as it stands now. A faction is defined by its latest entry —
 * renaming one, or giving it arms, is a new entry under the same key, and
 * taking that back shows the one before. One marked gone is gone.
 */
export function factionsOf(entries: Entry[]): Faction[] {
  const out = new Map<string, Faction>();
  const standing = new Map<string, number>();
  for (const e of live(entries)) {
    if (e.kind === "standing" && e.subject) standing.set(e.subject, clamp((standing.get(e.subject) ?? 0) + e.amount, -100, 100));
    if (e.kind !== "faction" || !e.subject || !e.title) continue;
    let d: any = {};
    try { d = e.data ? JSON.parse(e.data) : {}; } catch {}
    if (d?.gone) { out.delete(e.subject); continue; }
    out.set(e.subject, {
      key: e.subject,
      name: e.title,
      description: e.body,
      arms: d?.arms ?? null,
      members: Array.isArray(d?.members) ? d.members.filter((m: unknown) => typeof m === "string").slice(0, 100) : [],
      standing: 0,
      entry: e,
    });
  }
  for (const f of out.values()) f.standing = standing.get(f.key) ?? 0;
  return [...out.values()];
}

/**
 * The story's threads: things left open — a promise, a secret, a letter not
 * yet answered — and whether each is open or settled now. A thread is its
 * entries in order, the latest saying how it stands (`amount` 1 for open,
 * -1 for settled, 0 for a development that leaves it as it was), keyed by
 * `subject` so it is the same thread however its name is cased. Open ones
 * first, most recent first; then the settled.
 *
 * A private entry belongs to the Offstage: a matter moving out of sight, or
 * what someone did to one. Left out unless asked for (`hidden`), so a thread
 * nobody in the story knows of yet does not exist anywhere the story or its
 * author's pages can see — until a public entry, on the same key, brings it
 * into the open. Even then, only its public entries show.
 */
export type ThreadNote = { text: string; move: string; by: string; day: number | null; private: boolean };
export type Thread = { key: string; title: string; open: boolean; since: number; evidence: string; id: string;
  /** Nothing about it is public yet. Only ever true when asked for hidden ones. */
  hidden: boolean;
  /** Who has had a hand in it offstage. */
  by: string[];
  /** Who it involves, as recorded when it was opened or moved — not guessed from its name later. */
  people: string[];
  /** Other threads it was moved together with: the same matter seen from another side. */
  related: string[];
  notes: ThreadNote[] };

export function threadsOf(entries: Entry[], o: { hidden?: boolean } = {}): Thread[] {
  const out = new Map<string, Thread>();
  for (const e of live(entries)) {
    if (e.kind !== "thread" || !e.subject) continue;
    const secret = e.visibility === "private";
    if (secret && !o.hidden) continue;
    const was = out.get(e.subject);
    let d: Record<string, any> = {};
    try { d = e.data ? JSON.parse(e.data) : {}; } catch {}
    const by = was?.by ?? [];
    if (d.by && !by.includes(d.by)) by.push(String(d.by));
    const notes = was?.notes ?? [];
    const people = was?.people ?? [];
    for (const n of Array.isArray(d.people) ? d.people : []) if (n && !people.includes(String(n))) people.push(String(n));
    const related = was?.related ?? [];
    for (const k of Array.isArray(d.related) ? d.related : []) if (k && k !== e.subject && !related.includes(String(k))) related.push(String(k));
    if (e.amount === 0 || e.body) notes.push({ text: e.body || e.title, move: String(d.move ?? (e.amount === 0 ? "advance" : e.amount > 0 ? "open" : "settle")), by: String(d.by ?? ""), day: e.day, private: secret });
    out.set(e.subject, {
      key: e.subject,
      title: e.amount === 0 ? was?.title || e.title || e.subject : e.title || was?.title || e.subject,
      open: e.amount === 0 ? was?.open ?? true : e.amount > 0,
      since: e.created_at,
      evidence: e.amount === 0 ? was?.evidence ?? "" : e.evidence,
      id: e.id,
      hidden: (was?.hidden ?? true) && secret,
      by,
      people,
      related,
      notes,
    });
  }
  return [...out.values()].sort((a, b) => Number(b.open) - Number(a.open) || b.since - a.since);
}

/** What is waiting for a person to say yes or no. */
export function pending(entries: Entry[]): Entry[] {
  return entries.filter((e) => e.proposed && !e.undone_at).sort((a, b) => a.created_at - b.created_at);
}

/** Where every story starts until told otherwise: its first day, at the start of it. */
export const START: Moment = { day: 0, minute: 0 };

/**
 * The story's date: read from the top. A "set" puts the clock somewhere; a
 * "time" moves it on; events do not move it. With `upTo`, the date as it was
 * just after that entry — which is what an event is stamped with.
 */
export function clockOf(cal: Calendar, entries: Entry[], upTo?: string): Moment {
  let at = START;
  for (const e of live(entries)) {
    if (e.kind === "set" && e.day !== null) at = later(cal, { day: e.day, minute: e.minute ?? 0 }, 0);
    else if (e.kind === "time") at = later(cal, at, e.span);
    if (upTo && e.id === upTo) break;
  }
  return at;
}

/**
 * What a branch takes with it.
 *
 * `kept` maps each message the branch copied to the id it has in the branch,
 * because a branch's messages are new rows. An entry tied to one of those comes
 * along, re-tied to the copy. An entry tied to a message that is no longer
 * anywhere — deleted, or left behind by carrying on — comes along if it was
 * written before the fork. Taken-back entries come too, still taken back, so
 * the branch's record says the same thing its parent's did.
 */
export function forBranch(entries: Entry[], kept: Map<string, string>, forkAt: number): Entry[] {
  return entries
    .filter((e) => (e.message_id ? kept.has(e.message_id) : e.created_at <= forkAt))
    .map((e) => ({ ...e, message_id: e.message_id ? kept.get(e.message_id)! : null }))
    .map((e) => afterTheFork(e, kept))
    // And what is about something the branch does not have — the end of a goal taken up after the fork, a rumour
    // of a trace left after it — is about nothing there.
    .filter((e, _i, all) => {
      if (e.kind !== "agenda" && e.kind !== "knows") return true;
      let of: unknown;
      try { of = e.data ? JSON.parse(e.data)?.of : undefined; } catch { return true; }
      return typeof of !== "string" || !of || all.some((x) => x.id === of);
    });
}

/**
 * What a reply did to an entry, carried into a branch by the reply's copy there — or undone, when that reply came
 * after the fork and so never happened in the branch: a threat it played is still to come, news it brought in is
 * still on its way, and a chance it let go by was never let go. Before, the branch kept them played, brought in
 * and let go by messages it did not have: the attack was lost there, and nothing could ever give it back.
 */
function afterTheFork(e: Entry, kept: Map<string, string>): Entry {
  if (e.kind !== "threat" && e.kind !== "news") return e;
  let d: any;
  try { d = e.data ? JSON.parse(e.data) : {}; } catch { return e; }
  if (!d || typeof d !== "object") return e;
  let undone = e.undone_at;
  if (e.kind === "threat" && typeof d.played_by === "string") {
    if (kept.has(d.played_by)) d.played_by = kept.get(d.played_by);
    else { delete d.played_by; undone = null; }
  }
  if (e.kind === "news") {
    if (Array.isArray(d.tried)) {
      d.tried = d.tried.filter((x: string) => kept.has(x) || String(x).startsWith("earlier-")).map((x: string) => kept.get(x) ?? x);
      d.tries = d.tried.length;
      if (d.state === "lost" && d.tries < 8) d.state = "travelling";
    }
    if (typeof d.by === "string" && d.by) {
      if (kept.has(d.by)) d.by = kept.get(d.by);
      else if (d.state === "arrived") { d.state = "travelling"; d.by = ""; }
    }
  }
  return { ...e, undone_at: undone, data: JSON.stringify(d) };
}

/**
 * Carrying on is the same story in a new chat with none of the old messages,
 * so everything comes, untied.
 */
export function forCarryOn(entries: Entry[]): Entry[] {
  return entries.map((e) => ({ ...e, message_id: null, data: messageRefs(e.data, () => null) }));
}

/**
 * The messages an entry's own record names — the reply that played a threat, the one that brought news in, the
 * ones that let it go by — moved to wherever those messages are now: a branch's copies, an export's places in the
 * file, an import's new rows. One with nowhere to go keeps what it did and loses only the name: the threat stays
 * played, the news brought in, each chance let go still counted.
 */
export function messageRefs(data: string, to: (id: string) => string | null): string {
  if (!data) return data;
  let d: any;
  try { d = JSON.parse(data); } catch { return data; }
  if (!d || typeof d !== "object") return data;
  let changed = false;
  if (typeof d.played_by === "string" && d.played_by) {
    const n = to(d.played_by); changed = true;
    if (n) d.played_by = n; else delete d.played_by;
  }
  if (typeof d.by === "string" && d.by && (d.state === "arrived" || d.state === "travelling" || d.state === "lost" || d.state === "skipped")) {
    d.by = to(d.by) ?? ""; changed = true;
  }
  if (Array.isArray(d.tried)) {
    d.tried = d.tried.map((x: string, i: number) => (String(x).startsWith("earlier-") ? x : to(String(x)) ?? `earlier-${i}`)); changed = true;
  }
  return changed ? JSON.stringify(d) : data;
}

export type Viewer = { shared: boolean; host: boolean };

/** An entry the host is allowed to know exists, but not to read. */
export type Sealed = Pick<Entry, "id" | "kind" | "message_id" | "created_at" | "source"> & { sealed: true };

/**
 * The chronicle as one person sees it.
 *
 * Alone, everything. At a shared table, hidden entries are left out entirely
 * for guests, and shown to the host only as sealed — that something is there,
 * when it was written, and a way to reveal it — because the host has to be
 * able to reveal a secret without first being made to read it.
 */
export function view(entries: Entry[], who: Viewer): (Entry | Sealed)[] {
  const out: (Entry | Sealed)[] = [];
  for (const e of live(entries)) {
    if (!who.shared || e.visibility === "table") out.push(e);
    else if (who.host) {
      out.push({ id: e.id, kind: e.kind, message_id: e.message_id, created_at: e.created_at, source: e.source, sealed: true });
    }
  }
  return out;
}

/**
 * Whether two short lines say the same thing (I-W9, I-W10): one contains the other, or most of their words of any
 * weight are shared. For aims taken up twice in other words and takes that repeat the last one.
 */
export function alike(a: string, b: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  const x = norm(a), y = norm(b);
  if (!x || !y) return false;
  if (x === y || (Math.min(x.length, y.length) >= 12 && (x.includes(y) || y.includes(x)))) return true;
  // Words of weight: three letters count ("man", "son", "oath") — only the little words that carry none do not (D-0038:
  // "learn who the thin man answers to" and "… serves" are one aim).
  const LIGHT = new Set(["the", "and", "for", "who", "his", "her", "its", "but", "not", "are", "was", "has", "had", "him", "she", "they", "with", "that", "this", "from", "into", "what", "when", "will", "them", "their"]);
  const words = (s: string) => new Set(s.split(" ").filter((w) => w.length >= 3 && !LIGHT.has(w)));
  const A = words(x), B = words(y);
  if (A.size < 2 || B.size < 2) return false;
  const shared = [...A].filter((w) => B.has(w)).length;
  return shared / Math.min(A.size, B.size) >= 0.75;
}
