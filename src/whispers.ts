/**
 * Whispers & Rumours: who knows what, and how it gets around.
 *
 * Nothing here is ever the thing itself. What happened is in the ledger and
 * stays as it was; what someone knows is a separate record pointing back at
 * it — their version, who they had it from, how garbled it has got, and
 * whether they will pass it on. A rumour can be wrong, can blame the wrong
 * person, can fade; the truth under it is never touched.
 *
 * Three things are kept apart, because a mystery needs all three:
 *   - a trace lying somewhere (a pin under a table — a hook, in the ledger);
 *   - someone finding it, or having seen something (a record of their own);
 *   - someone being told (another record, one step further from the truth).
 * A trace can lie unfound for days.
 *
 * All of it is decided in code with the dice it is handed, once per story
 * day, and written as records tied to the message that turned the day — so a
 * swipe takes back the gossip with everything else.
 */

export const GOSSIP = ["off", "natural", "court", "chaotic"] as const;
export type Gossip = (typeof GOSSIP)[number];
export const gossipOf = (v: unknown): Gossip => (GOSSIP.includes(v as Gossip) ? (v as Gossip) : "natural");

/**
 * Per story day. Natural: gossip exists, but it is not what the story is
 * about. Court: information is currency. Chaotic: everyone talks, and much of
 * it is wrong.
 */
export const GOSSIP_RATES: Record<Exclude<Gossip, "off">, { find: number; spread: number; refuse: number; misinfo: number; perDay: number }> = {
  natural: { find: 0.2, spread: 0.35, refuse: 0.3, misinfo: 0.1, perDay: 3 },
  court: { find: 0.3, spread: 0.55, refuse: 0.15, misinfo: 0.15, perDay: 5 },
  chaotic: { find: 0.4, spread: 0.7, refuse: 0.05, misinfo: 0.3, perDay: 8 },
};

/** The people nobody names who still find things and talk: a household's eyes and ears. */
export const ROLES = ["a servant", "a maid", "a guard", "a page", "a stable boy", "a washerwoman"];

export type Knowing = {
  /** Who holds it: someone in the story, or a role. */
  holder: string;
  /** Their version of it, in words. */
  version: string;
  /** What it is ultimately about: the trace or the deed, in the ledger. Every retelling keeps this. */
  of: string;
  /** How they came by it. */
  source: "saw" | "found" | "told";
  /** Who told them, when they were told. */
  from: string;
  /** How far from the truth it has drifted, 0 to 100. */
  distortion: number;
  /** Misinformation: whom they wrongly think was behind it. */
  blames: string;
  /** Whether they will pass it on. Decided once, when they come by it; those who did it never tell. */
  spreads: boolean;
  /** The day they came by it. */
  day: number;
  /** Who did the thing it is about: they are never blamed by mistake, and never tell it on. */
  by: string[];
  /** Seen in the player's own scene, with the player there: the story already has it, and it is news only elsewhere. */
  scene?: boolean;
  /**
   * Where a role holds it: "a servant" at the Red Keep and "a servant" at the Eyrie are not the same servant, and what
   * one hears below stairs in King's Landing does not reach the other. Named people are where the record has them.
   */
  at?: string;
  /**
   * By letter (I-W27): the story day it was sent and the day it lands. Until then it is in transit: held by nobody for
   * any purpose — not told on, not in any brief, not acted on. A telling in person has neither.
   */
  sent?: number;
  arrives?: number;
  /** Who told the teller, while a telling is being put into words (I-W16): their words are theirs. Not kept. */
  via?: string;
  /**
   * How the teller passed it on, as the retelling has it (D-0043): as they had it ("passed"), with a conclusion of their
   * own drawn from what they knew ("guessed"), or twisted knowingly — something they do not themselves believe
   * ("invented"). Hearsay all three: none of it is what happened. Unset is "passed".
   */
  telling?: "passed" | "guessed" | "invented";
  /**
   * Misinformation, while a telling is put into words: those it could plausibly be laid at the door of, for the
   * retelling to choose from, or not (D-0043). Not kept: what is kept is `blames`.
   */
  suspects?: string[];
};

export type Trace = { id: string; text: string; by: string[]; day: number; at?: string };

export type GossipInput = {
  level: Gossip;
  /** Added to a rumour's distortion with each telling, give or take: 0 to 50. */
  distortion: number;
  misinformation: boolean;
  /** After this many days a rumour stops spreading, though those who hold it still remember it. */
  decayDays: number;
  day: number;
  knowings: Knowing[];
  /** Traces left lying, not yet found by anyone. */
  traces: Trace[];
  /** Everyone in the story who could hear something — never the player's character. */
  people: string[];
  player: string;
  rng: () => number;
  /** How one person feels about another, 0 to 100, one way round; 50 when nothing is known. From the story's bonds. */
  closeness?: (from: string, to: string) => number;
  /** Whether two people are counted in the same faction. */
  together?: (a: string, b: string) => boolean;
  /**
   * Whether two people know each other at all: a bond either way, a faction, a scene shared, a place shared, a
   * rumour had from one to the other. Given, nobody confides in a stranger — gossip goes from person to person along
   * the ties the story has, not from anyone to anyone.
   */
  acquainted?: (a: string, b: string) => boolean;
  /**
   * Whom someone would confide in: a person they are warm toward. Given, gossip between people the story names goes
   * only to them, to their own faction and to their own family — not to everyone they have ever shared a room with.
   * Arys Oakheart has stood guard in the same hall as Tywin Lannister; he does not pass him the kitchen talk.
   */
  confides?: (a: string, b: string) => boolean;
  /**
   * How much people would talk about it, by what it is about: 0 nothing anyone repeats, 1 small talk, 2 worth a word,
   * 3 a scandal nobody can keep to themselves. Unrated is 2. The dull goes nowhere; the juicy goes first and furthest.
   */
  juice?: (of: string) => number | undefined;
  /**
   * Whom else a telling affects, beside those who did it: the people it names or blames (I-W16). A teller's loyalty
   * and spite run to all of them, not only to the doers. Not given, only the doers count, as before.
   */
  about?: (k: Knowing) => string[];
  /** How freely each shares what they know (D-0034). Not given, everyone follows who they are. */
  candour?: (who: string) => Candour;
  /** Where someone named is now, as the record has it; "" when it does not say. */
  where?: (who: string) => string;
  /** Whether two places are the same one. Given with where: nobody whispers to someone in another part of the world. */
  samePlace?: (a: string, b: string) => boolean;
  /**
   * Where someone named usually lives, when nothing on record contradicts it (I-W27): an address for a letter, never
   * proof that they are there. "" when there is none, or when their recorded place is elsewhere.
   */
  home?: (who: string) => string;
  /**
   * How many story days word takes from one person to another, where the record grounds it (the Offstage's own
   * reckoning of how long word of someone's doings takes to reach the player). Undefined: the fallback, LETTER_DAYS.
   */
  travelDays?: (from: string, to: string) => number | undefined;
};

/** Story days a letter takes between places when nothing better grounded says otherwise (I-W27, author's fallback). */
export const LETTER_DAYS = 3;

/** Whether a knowing is still on its way by letter on a given story day: nobody holds it yet. */
export const inTransit = (k: Pick<Knowing, "arrives">, day: number) => typeof k.arrives === "number" && k.arrives > day;

const pick = <T>(list: T[], rng: () => number): T | undefined => (list.length ? list[Math.min(list.length - 1, Math.floor(rng() * list.length))] : undefined);

/** A pick where some are likelier than others: each in proportion to its weight. */
function weighted<T>(list: { item: T; weight: number }[], rng: () => number): T | undefined {
  const live = list.filter((x) => x.weight > 0);
  const total = live.reduce((n, x) => n + x.weight, 0);
  if (!total) return undefined;
  let r = rng() * total;
  for (const x of live) { r -= x.weight; if (r < 0) return x.item; }
  return live[live.length - 1].item;
}

/**
 * Whether a holder is someone unnamed: one of the stock roles, or a description the Offstage gave its witness — "the
 * inn's stableboy", "a kitchen maid", "a Tyrell outrider" (I-W13). An article, then at least one ordinary lowercase word.
 * An epithet or a title alone ("the Hound", "the Queen") is a person, not a role.
 */
export const isRole = (who: string) => {
  const w = String(who ?? "").trim();
  if (ROLES.includes(w)) return true;
  const m = /^(?:a|an|the|some|one of the|one of)\s+(.+)$/i.exec(w);
  return !!m && /(^|[\s'’-])[a-z][a-z'’-]{2,}/.test(m[1]);
};

/** Names a bastard or a commoner shares with strangers: two Snows are not brothers for it. */
const COMMON_NAMES = new Set(["snow", "sand", "rivers", "stone", "flowers", "hill", "pyke", "waters", "storm", "smith"]);
const surname = (n: string) => { const w = n.trim().split(/\s+/); return w.length > 1 ? w[w.length - 1].toLowerCase().replace(/[^a-z'-]/g, "") : ""; };
/** Whether two people are family by their house's name: Tywin and Jaime Lannister, Emeric and Yvenna Hightower. */
export function kin(a: string, b: string): boolean {
  const x = surname(a);
  return x.length > 2 && !COMMON_NAMES.has(x) && x === surname(b) && !isRole(a) && !isRole(b);
}

/** The spread of a rumour by how much there is to tell: nothing, small talk, a word, a scandal. */
const JUICE = [0, 0.35, 1, 1.7];
export const juiceOf = (o: Pick<GossipInput, "juice">, of: string) => Math.max(0, Math.min(3, Math.round(o.juice?.(of) ?? 2)));

/** Where a holder is: a role where their knowing puts them, someone named where the record has them. "" for unknown. */
export function placeOf(holder: string, at: string | undefined, o: Pick<GossipInput, "where">): string {
  return isRole(holder) ? at ?? "" : o.where?.(holder) ?? "";
}

/** Whether two people are known to be in different places: both placed, and not the same place. Unknown is not apart. */
export function apart(a: string, b: string, o: Pick<GossipInput, "samePlace">): boolean {
  return !!a && !!b && !!o.samePlace && !o.samePlace(a, b);
}

/** A short name for a place, for saying which servant: "the Red Keep" of "the Red Keep, King's Landing — the Small Council chamber". */
export function placeName(at: string): string {
  return at.split(/\s+[—–-]\s+|[;(]/)[0].trim().slice(0, 48);
}

/** Who holds it, said so it can be told apart: "a servant at Wrenhollow", "Tywin Lannister". */
export function holderName(k: Pick<Knowing, "holder" | "at">): string {
  return isRole(k.holder) && k.at ? `${k.holder} at ${placeName(k.at)}` : k.holder;
}

/**
 * Whom someone tells: gossip runs along the story's own ties. A friend
 * before a stranger, a sworn brother before a rival, a servant to the other
 * servants; and nobody confides in someone they loathe.
 */
export function listenerWeight(holder: string, to: string, o: Pick<GossipInput, "closeness" | "together" | "acquainted" | "confides">, far = false): number {
  const near = o.closeness?.(holder, to) ?? 50;
  const family = kin(holder, to);
  // Across the realm, only by letter: to someone they are close enough to write to, family they are not cold with, or
  // their own side — a lord's steward reports to his lord. Not rank: anyone the story names can hold a pen and a
  // route (I-W27). An unnamed washerwoman keeps no correspondence with distant lords, and nobody writes to one.
  if (far) return !isRole(holder) && !isRole(to) && near >= 30 && (near >= 70 || (family && near >= 50) || !!o.together?.(holder, to)) ? 0.3 : 0;
  if (isRole(holder) && isRole(to)) return 4; // below stairs, everyone talks to everyone
  // A servant carries what they heard upstairs, and a lord lets something slip to the help — now and then.
  if (isRole(holder) || isRole(to)) return o.acquainted || o.confides ? 0.5 : 1.5;
  // Nobody confides in someone they cannot stand, kin or not.
  if (near < 30) return o.confides ? 0 : 0.2;
  const sworn = !!o.together?.(holder, to);
  // Only to someone they have a reason to tell: a friend, their own side, their own blood.
  if (o.confides) { if (!o.confides(holder, to) && !sworn && !family) return 0; }
  else if (o.acquainted && !o.acquainted(holder, to) && !sworn) return 0;
  return 1 + Math.max(0, near - 50) / 10 + (sworn ? 2 : 0) + (family ? 1.5 : 0);
}

/** Whom someone would shield: a person they are devoted to, among those who did it. */
export function loyalTo(holder: string, by: string[], o: Pick<GossipInput, "closeness">): string | undefined {
  return by.find((a) => (o.closeness?.(holder, a) ?? 50) >= 70);
}

/**
 * Whether they will pass it on. Those who did it never do. Someone devoted
 * to whoever did it holds their tongue — except to warn them. Someone who
 * cannot stand them is glad to.
 */
function willTell(who: string, by: string[], base: number, o: GossipInput, also: string[] = []): boolean {
  if (by.includes(who)) return false;
  if (loyalTo(who, [...by, ...also], o)) return true; // they will — but only to warn (see below)
  const spite = [...by, ...also].some((a) => (o.closeness?.(who, a) ?? 50) <= 30);
  // How freely they share moves the odds of refusing, never past loyalty above.
  const keeps = 1 - Math.min(1, (1 - Math.max(0, base - (spite ? 0.25 : 0))) * CANDOUR_TELLS[o.candour?.(who) ?? "follow"]);
  return o.rng() >= keeps;
}

/** Whether someone who has just seen or found something will pass it on, by the same rules as everyone else. */
export function willSpread(who: string, by: string[], level: Gossip, o: Pick<GossipInput, "closeness" | "rng" | "candour">): boolean {
  if (level === "off") return false;
  return willTell(who, by, GOSSIP_RATES[level].refuse, o as GossipInput);
}

/** Whether a rumour is still going around, or has faded to something people only remember. */
export const active = (k: Pick<Knowing, "day">, day: number, decayDays: number) => day - k.day <= decayDays;

/**
 * One day's whispering: traces found, and things told on. Returns only what
 * is new; nothing already known is changed.
 */
export function gossipDay(o: GossipInput): Knowing[] {
  if (o.level === "off") return [];
  const rate = GOSSIP_RATES[o.level];
  const player = o.player.toLowerCase();
  const people = o.people.filter((p) => p && p.toLowerCase() !== player);
  const out: Knowing[] = [];
  // A role is a role at a place: the Eyrie's maids have not heard what the Red Keep's have.
  const knowsAlready = (who: string, at: string, of: string) => [...o.knowings, ...out].some((k) => k.of === of && k.holder === who
    && (!isRole(who) || (k.at ?? "") === at));
  const refuses = (who: string, by: string[], also: string[] = []) => !willTell(who, by, rate.refuse, o, also);
  // Places in play: the caller says where people are. Without them (the social rules alone), nobody is anywhere.
  const geo = !!o.where && !!o.samePlace;

  // Found: a trace lying unnoticed, come upon by someone — a person in the story, or one of the household.
  for (const t of o.traces) {
    if (out.length >= rate.perDay) break;
    if ([...o.knowings, ...out].some((k) => k.of === t.id)) continue;
    if (o.rng() >= rate.find) continue;
    // Found where it was left: by the household there, or someone who is there too — never someone a kingdom away.
    const there = t.at ?? placeOf(t.by[0] ?? "", undefined, o);
    // With places in play (I-W27): left nowhere the record can say, nobody finds it — no finder is invented, not even
    // a servant. Left somewhere known: the household there, or someone named who is known to be there (I-W13).
    if (geo && !there) continue;
    const knownThere = (p: string) => { const at = placeOf(p, undefined, o); return !!at && !!o.samePlace && o.samePlace(there, at); };
    const named = people.filter((p) => !t.by.includes(p) && (there ? knownThere(p) : true));
    const finder = o.rng() < 0.5 || !named.length ? pick(ROLES, o.rng)! : pick(named, o.rng)!;
    out.push({ holder: finder, version: t.text, of: t.id, source: "found", from: "", distortion: 0, blames: "",
      spreads: !refuses(finder, t.by), day: o.day, by: t.by, ...(isRole(finder) && there ? { at: there } : {}) });
  }

  // Told: each rumour still going around may be passed on, once a day, by someone willing to — a step further from the
  // truth. The juiciest first, and likelier to be passed on; what nobody would repeat is not.
  const byJuice = o.knowings.map((k, i) => ({ k, i, j: juiceOf(o, k.of) })).sort((a, b) => b.j - a.j || a.i - b.i);
  for (const { k, j } of byJuice) {
    if (out.length >= rate.perDay) break;
    if (!j || !k.spreads || !active(k, o.day, o.decayDays) || k.by.includes(k.holder) || inTransit(k, o.day)) continue;
    if (o.rng() >= Math.min(0.95, rate.spread * JUICE[j] * CANDOUR_TELLS[o.candour?.(k.holder) ?? "follow"])) continue;
    // Someone devoted to whoever did it tells no one but them: a warning, not gossip.
    // Everyone it touches counts (I-W16): Arys would shield the lady it is about as readily as a sworn brother who did it.
    const touched = [...new Set([...k.by, ...(o.about?.(k) ?? [])])].filter((p) => p !== k.holder);
    const shield = loyalTo(k.holder, touched, o);
    // The servants they could tell are the ones where they are; anyone named, wherever the record has them.
    const here = placeOf(k.holder, k.at, o);
    const candidates = [...people, ...ROLES].filter((p) => p !== k.holder && !knowsAlready(p, here, k.of) && (!shield || p === shield));
    const routes = new Map(candidates.map((p) => [p, geo ? routeTo(k.holder, here, p, o) : { how: "legacy" as const }]));
    const to = weighted(candidates.map((p) => {
      const r = routes.get(p)!;
      const weight = r.how === "none" ? 0
        : r.how === "letter" ? listenerWeight(k.holder, p, o, true)
        : listenerWeight(k.holder, p, o, r.how === "legacy" ? apart(here, isRole(p) ? here : placeOf(p, undefined, o), o) : false);
      return { item: p, weight };
    }), o.rng);
    if (!to) continue;
    const route = routes.get(to)!;
    const post = route.how === "letter" ? { sent: o.day, arrives: o.day + route.days } : {};
    const drift = Math.max(0, Math.min(50, o.distortion));
    const distortion = Math.min(100, k.distortion + drift + Math.floor(o.rng() * (drift + 1)));
    let blames = k.blames;
    let suspects: string[] | undefined;
    if (o.misinformation && o.rng() < rate.misinfo) {
      // Laid at the door of someone the hearer knows of — not a name out of the far end of the world. Whose door is the
      // retelling's to say, from what the teller knows, or nobody's: a die picking one was corruption, not a
      // misunderstanding (D-0043). Without a retelling it stays as it was.
      const known = (p: string) => !o.acquainted || o.acquainted(to, p) || o.acquainted(k.holder, p);
      const pool = people.filter((p) => !k.by.includes(p) && p !== to && p !== k.holder && p !== k.blames && known(p));
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(o.rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      if (pool.length) suspects = pool.slice(0, 5);
    }
    out.push({ holder: to, version: k.version, of: k.of, source: "told", from: k.holder, ...(k.source === "told" && k.from ? { via: k.from } : {}), distortion, blames, ...(suspects ? { suspects } : {}),
      spreads: !refuses(to, k.by, (o.about?.(k) ?? []).filter((p) => p !== to)), day: o.day, by: k.by, ...(isRole(to) && here ? { at: here } : {}), ...post });
  }
  return out;
}

/**
 * How a telling could reach someone (I-W27). Unknown is neither near nor far: in person needs both known to be in one
 * place; a letter needs a named writer, a named reader and somewhere to send it — where the reader is on record, or
 * failing that their home; otherwise it cannot reach them at all. A role at no known place tells no one.
 */
export function routeTo(holder: string, here: string, to: string, o: Pick<GossipInput, "where" | "samePlace" | "home" | "travelDays">):
  { how: "near" } | { how: "letter"; days: number } | { how: "none" } {
  const same = (a: string, b: string) => !!a && !!b && !!o.samePlace?.(a, b);
  if (isRole(to)) return here ? { how: "near" } : { how: "none" }; // a role is the household where the teller is
  const there = o.where?.(to) ?? "";
  if (same(here, there)) return { how: "near" };
  if (isRole(holder)) return { how: "none" };
  const dest = there || o.home?.(to) || "";
  if (!dest) return { how: "none" };
  // To the house the writer is in: a note by hand, there the same day. Anywhere else, or from somewhere unknown: the fallback.
  const grounded = o.travelDays?.(holder, to);
  return { how: "letter", days: same(here, dest) ? 0 : grounded !== undefined && grounded >= 0 ? Math.round(grounded) : LETTER_DAYS };
}

/**
 * How freely someone shares what they know (D-0034), the author's override; "follow" leaves it to who they are. Not
 * Carefulness (offstage.ts's `discretion`, how cautiously they pursue a plan): a meticulous schemer can talk too freely
 * over supper. What they share still turns on loyalty, trust in the listener and the moment.
 */
export const CANDOUR = ["follow", "guarded", "selective", "forthcoming"] as const;
export type Candour = (typeof CANDOUR)[number];
export const candourOf = (v: unknown): Candour => (CANDOUR.includes(v as Candour) ? (v as Candour) : "follow");
export const CANDOUR_SAID: Record<Exclude<Candour, "follow">, string> = {
  guarded: "guarded: keeps what they know to themselves, waits to be asked, deflects or answers in part, and opens up only to someone they trust, in private",
  selective: "selective: shares what serves them or those they care for, and holds the rest back; partial answers",
  forthcoming: "forthcoming: talks freely and volunteers what they know, sometimes more than is wise, though loyalty still keeps some things back",
};
/** How much likelier to pass something on, by how freely they share. */
const CANDOUR_TELLS: Record<Candour, number> = { follow: 1, guarded: 0.4, selective: 0.7, forthcoming: 1.4 };

/**
 * A bond as a broad cue, never its words: its score, and what kind of feeling its label names. "vows to guard her…"
 * is "protective of"; a score of 30 with no label, "resentful of". Nothing strong: "".
 */
export function stanceCue(score: number, label = ""): string {
  const l = label.toLowerCase();
  const kinds = [
    [/\b(protect|guard|shield|defend|watch(es)? over)/, "protective of"],
    [/\b(love|adore|devot|loyal)/, "devoted to"],
    [/\b(distrust|suspect|suspicio|wary)/, "distrustful of"],
    [/(^|[^s])\btrust/, "trusting of"],
    [/\b(resent|hate|loath|despis|scorn|jealous|envi|grudg)/, "resentful of"],
    [/\b(fear|afraid|dread)/, "afraid of"],
  ] as const;
  const named = kinds.filter(([re]) => re.test(l)).map(([, w]) => w);
  const band = score >= 80 ? "devoted to" : score >= 65 ? "warm toward" : score <= 20 ? "hostile to" : score <= 35 ? "resentful of" : "";
  return [...new Set([...named, ...(band ? [band] : [])])].join(" and ");
}

/** One knowing, as someone holding it would be described to a model. */
export function told(k: Knowing, viewer: "narrator" | "self"): string {
  const how = k.source === "saw" ? "saw" : k.source === "found" ? "found" : `heard${k.from ? ` from ${k.from}` : ""}`;
  const garbled = k.distortion >= 50 ? " — much garbled in the telling, and may be badly wrong" : k.distortion >= 20 ? " — somewhat garbled in the telling" : "";
  const blame = k.blames ? `, and ${viewer === "self" ? "they believe" : "believes"} ${k.blames} was behind it` : "";
  // What kind of hearsay it is (D-0043): the holder knows a guess when they hear one; only the narrator knows a lie.
  const teller = k.from || "the teller";
  const kind = k.telling === "guessed" ? ` — ${teller}'s own conclusion, not something seen`
    : k.telling === "invented" && viewer === "narrator" ? ` — twisted on purpose by ${teller}, who does not believe it` : "";
  return viewer === "self"
    ? `${how[0].toUpperCase()}${how.slice(1)}: “${k.version}”${garbled}${kind}${blame}${k.by.includes(k.holder) ? " (this is about something they did themselves)" : ""}`
    : `${holderName(k)} ${how}: “${k.version}”${garbled}${kind}${blame}`;
}

/**
 * How an unnamed teller talks (D-0043): servants are not all one gossip. The same holder at the same place always
 * talks the same way; most tell it plainly. Chosen by their description, not by a die, so it holds day to day.
 */
const MANNERS = [
  "tells it plainly, as they heard it",
  "tells it plainly, as they heard it",
  "a careful sort: plays it down, and keeps the names out where they can",
  "loves a good story, and improves it in the telling",
  "prim: repeats it with disapproval, and the worst reading of it",
  "sharp-tongued: enjoys seeing the great look foolish",
  "loyal to the household: tells it in its masters' favour",
  "slow to believe it: tells it as doubtful",
  "anxious: half of it in a whisper, and the frightening half larger",
];
export function mannerOf(holder: string, at = ""): string {
  let h = 2166136261;
  for (const c of `${holder.toLowerCase()}|${at.toLowerCase()}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return MANNERS[h % MANNERS.length];
}
