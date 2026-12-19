/**
 * Who in a story is someone: who can hear a rumour, pass it on, be blamed for one, want something or do it.
 *
 * The Steward writes down how everything the story dwells on is — a pregnancy, a dragon, the bones of one — and
 * everything with a status was counted as a person. So "Yvenna's unborn babe" was told things by a stable boy and
 * blamed for a plot, and Nagga, a sea dragon's bones, heard the court's gossip. What cannot talk is left out here:
 * by what it is called ("unborn", "babe", "dragon", "bones"), by what the record says it is ("not yet born", "a
 * direwolf", "a skeleton"), and above all by the author, who can set a name aside as no one, or take it back.
 */
import type { Entry } from "./chronicle";

/** Kept on a "trait" record's `object`: the author's word on whether a name is someone. */
export const NOT_A_PERSON = "not-a-person";
export const A_PERSON = "a-person";
/** A trait that is someone's Discretion, how freely they share what they know (D-0034); unmarked traits are Carefulness. */
export const CANDOUR_MARK = "candour";

// What a name says it is, when it can only be no one. Never an animal: in Westeros the Hound, the Young Wolf, the
// Blackfish and every crow on the Wall are people.
const NAMED = /\b(unborn|babe|baby|infant|newborn|stillborn|f[oe]etus|womb|bones|skull|skeleton|corpse|carcass|statue)\b/i;
// What the record of how something is says it is, from its first words: "unborn, quickening", "a sea dragon's
// skeleton", "a direwolf, white". Only what it IS — "burned by a dragon" is someone who met one.
const RECORDED = new RegExp("^\\W*(?:still |yet )?(?:unborn|not yet born|in (?:the|her|his mother'?s?) womb|quickening|newborn|" +
  "an? (?:infant|babe|newborn|unborn)|swaddled|" +
  "(?:an? |the )?(?:sea |great |young |old |grey |white |black )?(?:dragon|direwolf|wolf|horse|hound|dog|mare|stallion|gelding|beast|kraken|raven)\\b|" +
  "(?:an? |the )?(?:dragon'?s? )?(?:bones|skeleton|skull|corpse|carcass|statue|ship)\\b)", "i");

/** Whether a name, by itself, says it is no one who can talk. */
export function namedAsThing(name: string): boolean {
  return NAMED.test(String(name ?? ""));
}

/**
 * The names in a story that are no one: set aside by the author, or plainly not people by their names or by what
 * the records say they are — less any the author has said are someone after all.
 */
export function nonPeople(entries: Entry[], status: Record<string, Partial<Record<string, Entry>>> = {}): Set<string> {
  const said = new Map<string, boolean>();
  for (const e of entries) {
    if (e.kind !== "trait" || !e.subject || e.undone_at) continue;
    if (e.object === NOT_A_PERSON) said.set(e.subject, false);
    else if (e.object === A_PERSON) said.set(e.subject, true);
  }
  const out = new Set<string>();
  for (const [who, person] of said) if (!person) out.add(who);
  const names = new Set<string>([...Object.keys(status), ...entries.filter((e) => e.kind === "knows").flatMap((e) => {
    try { const d = JSON.parse(e.data || "{}"); return [e.subject ?? "", String(d.blames ?? ""), String(d.from ?? "")]; } catch { return [e.subject ?? ""]; }
  })]);
  for (const who of names) {
    if (!who || said.get(who) === true) continue;
    const st = status[who] ?? {};
    if (namedAsThing(who) || RECORDED.test(st.physical?.title ?? "")) out.add(who);
  }
  return out;
}
