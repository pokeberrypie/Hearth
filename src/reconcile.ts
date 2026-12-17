/**
 * Reconciling what the cast says about someone with the story's own sources (D-0007, R5).
 *
 * The models describe people again and again, and sometimes they disagree with themselves: Arwyn Oakheart was
 * Arys's sister in one reading and his mother in the next. The ruling: reconcile against the evidence before asking
 * anyone. The user's material (cards, persona, linked lore, the Apocrypha scene) outranks a model's assumption, an
 * unsupported relationship does not spread, uncertainty is kept, and leaving something out is not contradicting it.
 *
 * Only kinship and household relations are checked: they are the facts a reading gets wrong in a way that matters,
 * and they can be checked without a model call. Anything else is left as the cast already had it.
 */

const KIN = [
  "mother", "father", "sister", "brother", "daughter", "son", "wife", "husband", "aunt", "uncle", "niece", "nephew",
  "cousin", "grandmother", "grandfather", "granddaughter", "grandson", "stepmother", "stepfather", "betrothed",
  "widow", "widower", "twin", "half-sister", "half-brother",
];
const KIN_RE = new RegExp(`\\b(${KIN.sort((a, b) => b.length - a.length).map((k) => k.replace("-", "\\-")).join("|")})s?\\b`, "gi");

/** The kinship words in a text, singular and lowercase. */
export function kinIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of String(text ?? "").matchAll(KIN_RE)) out.add(m[1].toLowerCase());
  return out;
}

const firstName = (name: string) =>
  name.split(/\s+/).find((w) => !/^(ser|lord|lady|king|queen|prince|princess|maester|septa|sir|dame|mr|mrs|ms|dr)\.?$/i.test(w)) ?? name;

/** The sentences of the sources that name this person. */
export function sentencesNaming(name: string, sources: string[]): string[] {
  const words = [name, firstName(name)].map((w) => w.toLowerCase());
  const out: string[] = [];
  for (const text of sources) {
    for (const s of String(text ?? "").split(/(?<=[.!?\n])\s+/)) {
      const l = s.toLowerCase();
      if (words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(l))) out.push(s.trim());
    }
  }
  return out;
}

export type Ruling = { brief: string; because: "sources" | "kept" | "new" | "unchanged" };

/**
 * Which description of `name` stands. `current` is what the cast holds, `proposed` what a reading says now, and
 * `sources` the user's own material. A description whose kinship the sources contradict never wins; where the
 * sources say nothing, the description already held is kept (uncertainty preserved), and a reading that simply
 * leaves the kinship out may still replace it, as before, if it says more.
 */
export function reconcileBrief(name: string, current: string, proposed: string, sources: string[], longerWins = false): Ruling {
  current = String(current ?? "").trim();
  proposed = String(proposed ?? "").trim();
  const evidence = sentencesNaming(name, sources);
  const backed = new Set<string>();
  for (const s of evidence) for (const k of kinIn(s)) backed.add(k);
  const fits = (b: string) => [...kinIn(b)].every((k) => backed.has(k));
  const conflicts = (a: string, b: string) => {
    const ka = kinIn(a), kb = kinIn(b);
    return ka.size > 0 && kb.size > 0 && ![...kb].every((k) => ka.has(k));
  };

  if (backed.size) {
    // The sources settle it: whichever description agrees with them, else the sources' own words.
    if (current && fits(current) && (!proposed || !fits(proposed) || !(longerWins && proposed.length > current.length)))
      return { brief: current, because: "unchanged" };
    if (proposed && fits(proposed)) return { brief: proposed, because: current ? "sources" : "new" };
    const said = evidence.find((s) => kinIn(s).size) ?? evidence[0];
    return { brief: said.length > 240 ? said.slice(0, 237) + "…" : said, because: "sources" };
  }

  if (!current) return { brief: proposed, because: "new" };
  if (!proposed || conflicts(current, proposed)) return { brief: current, because: "kept" };
  if (longerWins && proposed.length > current.length) return { brief: proposed, because: "new" };
  return { brief: current, because: "unchanged" };
}
