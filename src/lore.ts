/**
 * World info / lorebook activation.
 *
 * Entries carry keywords. Before a generation we scan the recent transcript,
 * work out which entries the conversation has touched, and splice their content
 * into the prompt. SillyTavern's field names and numeric enums are preserved on
 * import so books move across unchanged.
 */

export type Logic = "and_any" | "not_all" | "not_any" | "and_all";
export type Position = "before_char" | "after_char" | "at_depth";

export type LoreEntry = {
  id: string;
  keys: string[];
  secondary: string[];
  logic: Logic;
  content: string;
  comment: string;
  constant: boolean;      // always on, no keyword needed
  enabled: boolean;
  order: number;          // lower inserts earlier
  position: Position;
  depth: number;          // for at_depth: how many messages up from the end
  probability: number;    // 0–100
  caseSensitive: boolean;
  wholeWords: boolean;
  scanDepth: number | null;
  excludeRecursion: boolean;  // never triggered by another entry's content
  preventRecursion: boolean;  // its own content never triggers others
  recap: boolean;         // a recap of where the story stands, not a fact: only the latest is how things are now
  added_at: number;       // when it was first saved here; 0 for entries from before this was kept, or imported
  changed_at: number;     // when what it says last changed; 0 likewise
  /** A note's provenance: the takes it was written from, as "messageId@swipe" (R7). Empty for anything else. */
  from: string[];
  /** Why a note was switched off automatically: the take it came from was swiped away or deleted. "" otherwise. */
  superseded: string;
};

const ST_LOGIC: Record<number, Logic> = {
  0: "and_any", 1: "not_all", 2: "not_any", 3: "and_all",
};
// ST positions: 0 before char, 1 after char, 2/3 author's note, 4 at depth.
const ST_POSITION: Record<number, Position> = {
  0: "before_char", 1: "after_char", 2: "at_depth", 3: "at_depth", 4: "at_depth",
};

const arr = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim())
  : typeof v === "string" && v.trim() ? v.split(",").map((x) => x.trim()).filter(Boolean)
  : [];

let seq = 0;
const nextId = () => `e${Date.now().toString(36)}${(seq++).toString(36)}`;

/**
 * Whether an entry nobody has marked either way is a recap: Hearth's own carry-over summaries, and entries
 * named as one — "Current state", "Recap", "The story so far", "Previously on". Marking it in the
 * editor settles it for good.
 */
export function looksLikeRecap(comment: string, content: string): boolean {
  // Not "Summary": books name their facts that way too ("Summary: House Stark"), and taking those for recaps
  // would leave all but the newest of them unread.
  return /^\s*(carried on from|current state|recap|(the )?story so far|previously on|where (things|we) stand)\b/i.test(comment)
    || /^\s*what has happened so far in\b/i.test(content);
}

/**
 * Accepts a SillyTavern world-info entry, an entry from a card's embedded `character_book` (the V2 card spec spells
 * several fields differently — `secondary_keys`, `case_sensitive`, `insertion_order` — and SillyTavern keeps its own
 * extras for a card's book under `extensions`), or one of ours. Reading only the world-info spellings lost a card
 * book's secondary keys and case sensitivity on the way in.
 */
export function normaliseEntry(raw: any): LoreEntry {
  const num = (v: unknown, d: number) => (Number.isFinite(+v!) ? +v! : d);
  const x = raw?.extensions && typeof raw.extensions === "object" ? raw.extensions : {};
  const first = (...vs: unknown[]) => vs.find((v) => v !== undefined && v !== null);
  // A card book's own `position` can only say before or after the character; SillyTavern keeps the real one (at a
  // depth, say) in `extensions.position`, so that one wins when it is there.
  const pos = first(x.position, raw.position);
  const whole = first(raw.wholeWords, raw.matchWholeWords, x.match_whole_words);
  const scan = first(raw.scanDepth, x.scan_depth);
  return {
    id: String(raw.id ?? raw.uid ?? nextId()),
    keys: arr(raw.keys ?? raw.key),
    secondary: arr(raw.secondary ?? raw.keysecondary ?? raw.secondary_keys),
    logic: typeof raw.logic === "string" ? raw.logic : ST_LOGIC[num(first(raw.selectiveLogic, x.selectiveLogic), 0)] ?? "and_any",
    content: String(raw.content ?? ""),
    comment: String(raw.comment ?? raw.title ?? raw.name ?? ""),
    constant: !!(raw.constant ?? false),
    enabled: raw.enabled !== undefined ? !!raw.enabled : !(raw.disable ?? false),
    order: num(raw.order ?? raw.insertion_order, 100),
    position: typeof pos === "string" ? (pos as Position) : ST_POSITION[num(pos, 1)] ?? "after_char",
    depth: num(first(raw.depth, x.depth), 4),
    probability: first(raw.useProbability, x.useProbability) === false ? 100 : num(first(raw.probability, x.probability), 100),
    caseSensitive: !!(raw.caseSensitive ?? raw.case_sensitive ?? x.case_sensitive ?? false),
    wholeWords: whole !== undefined ? !!whole : true,
    scanDepth: scan === undefined ? null : num(scan, 4),
    excludeRecursion: !!(raw.excludeRecursion ?? x.exclude_recursion ?? false),
    preventRecursion: !!(raw.preventRecursion ?? x.prevent_recursion ?? false),
    recap: raw.recap !== undefined ? !!raw.recap : looksLikeRecap(String(raw.comment ?? raw.title ?? ""), String(raw.content ?? "")),
    added_at: num(raw.added_at, 0),
    changed_at: num(raw.changed_at, 0),
    from: Array.isArray(raw.from) ? raw.from.map(String).slice(0, 200) : [],
    superseded: typeof raw.superseded === "string" ? raw.superseded : "",
  };
}

/**
 * R7: notes whose take is gone are set aside, not destroyed. `gone(ref)` says whether a "messageId@swipe" is gone.
 * Only notes that are on are set aside (a note the user switched off stays theirs); returns how many changed.
 */
export function supersedeNotes(entries: LoreEntry[], gone: (ref: string) => boolean, why: string): number {
  let n = 0;
  for (const e of entries) if (e.enabled && !e.superseded && e.from.some(gone)) { e.enabled = false; e.superseded = why; n++; }
  return n;
}

/** The take is back: notes set aside for it, and for nothing else still gone, are on again. */
export function restoreNotes(entries: LoreEntry[], back: (ref: string) => boolean, stillGone: (ref: string) => boolean): number {
  let n = 0;
  for (const e of entries) if (e.superseded && e.from.some(back) && !e.from.some(stillGone)) { e.enabled = true; e.superseded = ""; n++; }
  return n;
}

/**
 * When each entry came in and last changed, kept by the server against what was stored before — so it is
 * right whichever page or feature saved the book, and whatever the client sent for these fields. A new id
 * is new as of when it was made, or now; one whose words or title changed has changed now; the rest keep what they had.
 */
export function stampEntries(before: LoreEntry[], after: LoreEntry[], t: number): LoreEntry[] {
  const was = new Map(before.map((e) => [e.id, e]));
  return after.map((e) => {
    const old = was.get(e.id);
    // New to this book — but if its id says when it was made (copied from another book, say), then.
    if (!old) { const born = bornOf(e.id) || t; return { ...e, added_at: born, changed_at: born }; }
    const changed = old.content !== e.content || old.comment !== e.comment;
    return { ...e, added_at: old.added_at, changed_at: changed ? t : old.changed_at };
  });
}

/**
 * When an entry was made, from its id, for entries saved before they were dated: Hearth's own ids carry the
 * time — a note's is "e" and the time in base 36, one added in the editor "new" and the time. An imported
 * entry's (SillyTavern numbers them 0, 1, 2…) does not, and gives 0. Ids may be prefixed by their book.
 */
export function bornOf(id: string): number {
  const own = id.slice(id.lastIndexOf(":") + 1);
  const t = /^e([0-9a-z]{8})/.exec(own) ? parseInt(own.slice(1, 9), 36) : /^new(\d{13})/.exec(own) ? Number(own.slice(3, 16)) : 0;
  return t > Date.UTC(2020, 0, 1) && t < Date.now() + 86_400_000 ? t : 0;
}

/** How recent an entry is, for "the latest notes": when it last changed or came in, or was made; 0 if unknown. */
export const recencyOf = (e: LoreEntry) => Math.max(e.changed_at || 0, e.added_at || 0) || bornOf(e.id);

export function normaliseBook(raw: any): LoreEntry[] {
  const list = Array.isArray(raw) ? raw : Array.isArray(raw?.entries) ? raw.entries
    : raw?.entries && typeof raw.entries === "object" ? Object.values(raw.entries) : [];
  return list.map(normaliseEntry);
}

/**
 * Our entries as a card's embedded book (the V2 card spec's `character_book`), for a card going out. The spec's own
 * fields carry what the spec has; what it has no field for goes under each entry's `extensions` in SillyTavern's
 * spelling, which is where SillyTavern looks and what normaliseEntry reads back — so a book survives the round trip.
 */
export function toCharacterBook(name: string, entries: LoreEntry[]) {
  const ST_LOGIC_NUM: Record<string, number> = { and_any: 0, not_all: 1, not_any: 2, and_all: 3 };
  const ST_POS_NUM: Record<string, number> = { before_char: 0, after_char: 1, at_depth: 4 };
  return {
    name,
    extensions: {},
    entries: entries.map((e, i) => ({
      id: i,
      keys: e.keys,
      secondary_keys: e.secondary,
      comment: e.comment,
      content: e.content,
      constant: e.constant,
      selective: e.secondary.length > 0,
      insertion_order: e.order,
      enabled: e.enabled,
      position: e.position === "before_char" ? "before_char" : "after_char",
      case_sensitive: e.caseSensitive,
      extensions: {
        position: ST_POS_NUM[e.position] ?? 1,
        depth: e.depth,
        probability: e.probability,
        useProbability: true,
        selectiveLogic: ST_LOGIC_NUM[e.logic] ?? 0,
        match_whole_words: e.wholeWords,
        scan_depth: e.scanDepth,
        exclude_recursion: e.excludeRecursion,
        prevent_recursion: e.preventRecursion,
      },
    })),
  };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function hit(haystack: string, key: string, caseSensitive: boolean, wholeWords: boolean) {
  const flags = caseSensitive ? "" : "i";
  // Whole-word matching only makes sense for keys that start and end on a word
  // character; "don't" or ":3" would never match with \b bolted on.
  const wordish = /^\w/.test(key) && /\w$/.test(key);
  const pattern = wholeWords && wordish ? `\\b${escapeRe(key)}\\b` : escapeRe(key);
  return new RegExp(pattern, flags).test(haystack);
}

function matches(entry: LoreEntry, text: string): boolean {
  const primary = entry.keys.some((k) => hit(text, k, entry.caseSensitive, entry.wholeWords));
  if (!primary) return false;
  if (!entry.secondary.length) return true;

  const found = entry.secondary.map((k) => hit(text, k, entry.caseSensitive, entry.wholeWords));
  switch (entry.logic) {
    case "and_any": return found.some(Boolean);
    case "and_all": return found.every(Boolean);
    case "not_any": return !found.some(Boolean);
    case "not_all": return !found.every(Boolean);
  }
}

export type Activated = { entry: LoreEntry; via: "constant" | "keyword" | "recursion" };

export type ScanOptions = {
  scanDepth?: number;       // messages of history to search
  maxChars?: number;        // rough budget for injected text
  maxRecursion?: number;
  roll?: () => number;      // injectable for tests
};

/**
 * Works out which entries fire for a given transcript.
 * Runs repeatedly so an activated entry's own text can trigger others.
 */
export function activate(
  entries: LoreEntry[],
  history: { role: string; content: string }[],
  opts: ScanOptions = {},
): Activated[] {
  const scanDepth = opts.scanDepth ?? 4;
  const maxChars = opts.maxChars ?? 8000;
  const maxRecursion = opts.maxRecursion ?? 3;
  const roll = opts.roll ?? (() => Math.random() * 100);

  const live = entries.filter((e) => e.enabled && e.content.trim());
  const chosen = new Map<string, Activated>();
  let budget = maxChars;

  // Each entry's chance is rolled once a reply: rolled again in each pass that met its keys, an entry set to come up
  // three times in ten came up most of the time.
  const rolled = new Set<string>();
  const take = (entry: LoreEntry, via: Activated["via"]) => {
    if (chosen.has(entry.id)) return false;
    if (entry.probability < 100) {
      if (rolled.has(entry.id)) return false;
      rolled.add(entry.id);
      if (roll() >= entry.probability) return false;
    }
    if (entry.content.length > budget) return false;
    budget -= entry.content.length;
    chosen.set(entry.id, { entry, via });
    return true;
  };

  for (const e of live) if (e.constant) take(e, "constant");

  const recent = (depth: number) =>
    history.slice(-Math.max(1, depth)).map((m) => m.content).join("\n");

  for (const e of live) {
    if (e.constant || chosen.has(e.id)) continue;
    if (matches(e, recent(e.scanDepth ?? scanDepth))) take(e, "keyword");
  }

  for (let pass = 0; pass < maxRecursion; pass++) {
    const seed = [...chosen.values()]
      .filter((a) => !a.entry.preventRecursion)
      .map((a) => a.entry.content)
      .join("\n");
    if (!seed) break;

    let added = false;
    for (const e of live) {
      if (chosen.has(e.id) || e.constant || e.excludeRecursion) continue;
      if (matches(e, seed) && take(e, "recursion")) added = true;
    }
    if (!added) break;
  }

  return [...chosen.values()].sort((a, b) => a.entry.order - b.entry.order);
}

/** Groups activated entries by where they want to sit in the prompt. */
export function place(active: Activated[]) {
  const text = (list: Activated[]) => list.map((a) => a.entry.content.trim()).join("\n\n");
  return {
    beforeChar: text(active.filter((a) => a.entry.position === "before_char")),
    afterChar: text(active.filter((a) => a.entry.position === "after_char")),
    atDepth: active
      .filter((a) => a.entry.position === "at_depth")
      .map((a) => ({ depth: a.entry.depth, content: a.entry.content.trim() })),
  };
}
