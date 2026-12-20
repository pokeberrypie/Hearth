/**
 * The census: people the story's own sources name, before the story itself reaches them (D-0006, design-intent A4).
 *
 * Sources: the room's cards (who they are and their scenario), the player's persona, lorebooks bound to this chat or
 * the room, the Apocrypha scene the story is in now (never one ahead: spoilers), and what the story's people want and
 * think (aims and takes) — the names they care about. Each source is fingerprinted; only a changed one is read, so the
 * cost is once per change, not per message. What it finds joins the running cast as known of, never as a speaker.
 * No question to the user: an ordinary discovery is simply recorded (A4).
 *
 * Pure: assembling, fingerprinting, the ask and reading the answer. index.ts gathers the sources and writes the cast.
 */

export type Source = { key: string; kind: "card" | "persona" | "lore" | "apocrypha" | "relation"; label: string; text: string };
export type Found = { name: string; who: string; evidence: string; from: Source };
/** Where someone usually lives, as a source plainly says it (I-W27). */
export type Home = { name: string; place: string; evidence: string; from: Source };

/** A short fingerprint of a source's text: FNV-1a, enough to tell changed from unchanged. */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/** The sources whose text changed since the fingerprints were taken. */
export function changed(sources: Source[], seen: Record<string, string>): Source[] {
  return sources.filter((s) => s.text.trim() && seen[s.key] !== fingerprint(s.text));
}

export const CENSUS_SYSTEM = "You read the background material of a story and list the people it names who matter to that story. You never continue the story and never explain yourself.";

export function censusPrompt(sources: Source[], known: string[], player: string): string {
  return [
    ...sources.map((s, i) => `Source ${i + 1} — ${s.label}:\n${s.text}`),
    `Already known to the story (leave them out): ${[...known, player].filter(Boolean).join(", ") || "nobody yet"}.`,
    "List each other person these sources name who matters to this story — family, household, allies, rivals, rulers, " +
      "people someone here wants something from or is bound to. Not every passing name: someone mentioned once in a list " +
      "of the long dead, a name in an old song, or a crowd is not a person in this story. Not groups or houses as such.",
    "Write each on its own line, exactly like this:",
    'PERSON | their name as the source gives it | who they are to this story, in a few words | "the exact words from the source that name them"',
    "And for anyone these sources name — known to the story or not — whose usual home the source states plainly (where they " +
      "live, keep house or reside), one line. Only an established home: a title (Lord of the Reach), a family name, where " +
      "they were born, lands or estates they hold, or where they once were is not where they live. Most people get none.",
    'HOME | their name | where they live, in a few words | "the exact words from the source that say they live there"',
    "Nothing else. NONE if nobody qualifies.",
  ].join("\n\n");
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();

/**
 * The people in an answer whose quoted words really are in one of the sources (and name them), and who are not
 * already known. At most `most`, in the order given.
 */
export function readCensus(answer: string, sources: Source[], known: string[], player: string, most = 8): Found[] {
  const out: Found[] = [];
  const taken = new Set([...known, player].filter(Boolean).map(norm));
  for (const raw of answer.split(/\r?\n/)) {
    // With or without the PERSON label: models drop it (seen live), and the quote check is what guards the line.
    const m = /^\W*(?:PERSON\W*\|\s*)?([^|]+)\|\s*([^|]*)\|\s*(["“].+)$/i.exec(raw.trim());
    if (!m) continue;
    const name = m[1].replace(/[*_"]/g, "").trim().slice(0, 60);
    const who = m[2].trim().slice(0, 200);
    const evidence = m[3].trim().replace(/^["“]|["”]\s*$/g, "").trim();
    if (!name || name.split(/\s+/).length > 6 || /^(none|nobody|unknown)$/i.test(name) || taken.has(norm(name))) continue;
    if (norm(evidence).split(" ").length < 2) continue;
    const from = sources.find((s) => norm(s.text).includes(norm(evidence)));
    // The words must be the source's, and must name them — by their name, or the first word of it.
    if (!from) continue;
    const first = norm(name).split(" ").find((w) => w.length > 2 && !/^(lord|lady|ser|sir|king|queen|prince|princess|maester|septa|the)$/.test(w)) ?? norm(name);
    if (!norm(evidence).includes(norm(name)) && !norm(evidence).split(" ").includes(first)) continue;
    taken.add(norm(name));
    out.push({ name, who, evidence, from });
    if (out.length >= most) break;
  }
  return out;
}

/**
 * The homes in an answer, each kept only when its quoted words are in a source, name the person, name the place, and
 * say living there — a residence, not a title or holding ("Lord Emeric Hightower of Wrenhollow" is not a home; "Emeric
 * keeps house at Wrenhollow" is). The model is asked for that; this holds it to it.
 */
export function readHomes(answer: string, sources: Source[]): Home[] {
  const out: Home[] = [];
  for (const raw of answer.split(/\r?\n/)) {
    const m = /^\W*HOME\W*\|\s*([^|]+)\|\s*([^|]+)\|\s*(["“].+)$/i.exec(raw.trim());
    if (!m) continue;
    const name = m[1].replace(/[*_"]/g, "").trim().slice(0, 60), place = m[2].trim().slice(0, 120);
    const evidence = m[3].trim().replace(/^["“]|["”]\s*$/g, "").trim();
    const e = norm(evidence);
    const from = sources.find((s) => norm(s.text).includes(e));
    if (!name || !place || !from || e.split(" ").length < 3) continue;
    const first = norm(name).split(" ").find((w) => w.length > 2 && !/^(lord|lady|ser|sir|king|queen|prince|princess|maester|septa|the)$/.test(w)) ?? norm(name);
    const placeWord = norm(place).split(" ").find((w) => w.length > 3 && !/^(the|castle|keep|hall|house|manor|city|town)$/.test(w)) ?? norm(place);
    if (!e.split(" ").includes(first) && !e.includes(norm(name))) continue;
    if (!e.includes(placeWord)) continue;
    if (!/\b(lives?|living|resides?|residing|residence|dwells?|dwelling|home|household|keeps? house|kept house|makes? (?:his|her|their) home|quarters|apartments|chambers|rooms|stays?|staying|lodges?|lodging)\b/.test(e)) continue;
    out.push({ name, place, evidence, from });
  }
  return out;
}

const COMMON = new Set(("I The A An And But Or If When Then He She They His Her Their It We You My Our Lord Lady Ser Sir King Queen Prince " +
  "Princess Maester Septa Grand Old Young High Father Mother Brother Sister Son Daughter Uncle Aunt House Day Night " +
  "Monday Tuesday Wednesday Thursday Friday Saturday Sunday God Gods Seven").split(" "));

/**
 * Of the lines about what people want, think and feel, those that name someone not yet known: the only ones worth
 * the census's time (R3.4). The holder's own name, at the head of the line, does not count.
 */
export function unknownNamesIn(lines: string[], known: string[]): string[] {
  const knownWords = new Set(known.flatMap((n) => n.split(/\s+/)).map((w) => w.replace(/[^A-Za-z'’]/g, "")));
  return lines.filter((line) => {
    const body = line.replace(/^[^:]*:\s*/, "");
    return (body.match(/\b[A-Z][a-z'’]{2,}\b/g) ?? []).some((w) => !COMMON.has(w) && !knownWords.has(w));
  });
}
