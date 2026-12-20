/**
 * How far ahead an aim looks (audit §6.5, D-0103). Nothing is ever retired by a change of place or day: an aim ends
 * when the Offstage's judge reads it ended in the story, and the horizon tells the judge how to read that. "soon" may
 * lapse once its moment has passed; a promise ends kept, broken or released; a goal achieved or abandoned; a lifelong
 * ambition only on plain evidence.
 */
export type Horizon = "soon" | "promise" | "goal" | "lifelong";

export function horizonOf(word: string | undefined | null): Horizon | null {
  const w = String(word ?? "").toLowerCase().replace(/[^a-z\- ]/g, " ").trim();
  if (!w || w.split(/\s+/).length > 3) return null;
  if (/^(soon|now|tonight|today|immediate|immediately|short|short-term|moment)\b/.test(w)) return "soon";
  if (/^(promise|promised|vow|oath|pledge|word)\b/.test(w)) return "promise";
  if (/^(goal|objective|ongoing|aim|days|weeks|medium)\b/.test(w)) return "goal";
  if (/^(lifelong|life|long|long-term|ambition|always|years|forever)\b/.test(w)) return "lifelong";
  return null;
}

export const HORIZON_WORDS = "soon, promise, goal or lifelong";

/** What the judge is told about each horizon. */
export const HORIZON_RULE = "Each aim is marked with how far ahead it looks. (soon) is for that moment or scene: once the story has clearly moved past it, it is DROPPED as lapsed. (promise) ends when kept, broken or released in the story. (goal) when achieved or abandoned. (lifelong) only when the story plainly shows it fulfilled or renounced: never for a change of place or the passing of days.";

/**
 * One standard for every writer of the shared agenda (the Steward's AIM lines, the cast's wants, a person's day
 * offstage, the stir, scene takes; author's ruling B, 20 Dec). How far ahead an aim looks, as each writer is asked it.
 */
export const HORIZON_PICK = "how far ahead it looks: soon (this moment or scene), promise (until kept, broken or released), goal (days or weeks of effort) or lifelong (part of who they are)";

/** What the creating writers are told, besides HORIZON_PICK. */
export const LIFELONG_RULE = "A lifelong aim ends only on something that changes the person for good: fulfilled, or truly renounced or replaced as they change. Frustration, doubt, a setback, reluctance, a delay or a bad day are not that: they keep it. When a lifelong aim does change, end it with why, and give the new one.";

/** Words that say a setback is for now: never a reason to end a lifelong aim. */
const FOR_NOW = /\b(for now|for the moment|for tonight|tonight|today|not yet|at least until|until (?:morning|tomorrow|later)|later|for a while|frustrat\w*|reluctan\w*|hesitat\w*|doubt\w*|unsure|tired|weary|exhausted|angry|anger|sulk\w*|wavers?|wavering|delay\w*|postpon\w*|setback|for the time being|momentar\w*|briefly|cold feet|second thoughts)\b/i;

/**
 * Whether an aim of this horizon may end this way, on this reason (and the words quoted for it). Only a lifelong aim is
 * held to more: any end needs a reason given, and giving it up needs one that is not a setback for now. Insufficient
 * evidence keeps the aim (A15).
 */
export function mayEnd(horizon: string | undefined, change: "achieved" | "abandoned" | "dropped", reason: string, quoted = ""): boolean {
  if (horizon !== "lifelong") return true;
  const why = String(reason ?? "").replace(/\s+/g, " ").trim();
  if (words3(why) < 3) return false;
  if (change !== "achieved" && (FOR_NOW.test(why) || FOR_NOW.test(String(quoted ?? "")))) return false;
  return true;
}
const words3 = (s: string) => s.split(/\s+/).filter((w) => w.length > 2).length;

/** An aim as the storyteller is told it: the kind of aim it is in words, where that says something. */
export function aimKind(horizon: string | undefined): string {
  return horizon === "lifelong" ? "lifelong aim" : horizon === "promise" ? "promise" : horizon === "soon" ? "aim for now" : "aim";
}

/**
 * An aim's fields as a model wrote them, in either order: "what | horizon | why" as asked, or "horizon | what | why",
 * which models also write (seen live, 20 Dec: "GOAL | goal | to steady the household's affairs | …" stored an aim
 * called "goal"). A field that is only a horizon word is never the aim itself.
 */
export function aimFields(fields: string[]): { goal: string; horizon: Horizon | null; why: string } {
  const f = fields.map((x) => String(x ?? "").trim());
  const bare = (s: string) => !!horizonOf(s) && s.split(/\s+/).length <= 2;
  if (f.length > 1 && bare(f[0]) && !bare(f[1])) return { goal: f[1], horizon: horizonOf(f[0]), why: f.slice(2).join(" | ") };
  if (f.length > 2 && bare(f[1])) return { goal: f[0], horizon: horizonOf(f[1]), why: f.slice(2).join(" | ") };
  return { goal: f[0] ?? "", horizon: null, why: f.slice(1).join(" | ") };
}
