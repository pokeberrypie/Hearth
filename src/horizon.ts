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
