/**
 * Who a story person is, worked out from the story's own evidence (design-intent A3, D-0019).
 *
 * A name match only makes a card a candidate. It becomes theirs when this story corroborates it:
 *   - shared world (decisive): the card is bound to a lorebook this chat or a card in the room is also bound to;
 *   - supporting, two needed:
 *       relationship — a card in the room, or the player's persona, names them;
 *       reciprocal   — the candidate card names someone in the room or the player;
 *       lore         — a lorebook bound to this chat or the room names them;
 *       description  — what the story says of them agrees with the card (two distinctive words in common);
 *       company      — the card shared an earlier chat with a card in the room (supporting only: R3).
 * More than one candidate qualifying is a conflict: nobody is linked, and the story's own words stand.
 * Nothing here asks the user anything; an unlinked person is not an error.
 */

export type Candidate = {
  id: string;
  name: string;
  text: string;           // description + personality + scenario
  books: string[];        // lorebooks bound to this card
  sharedChat: boolean;    // shared an earlier chat with a card in the room
};

export type Story = {
  roomNames: string[];    // cards in the room and the persona
  roomText: string;       // their descriptions
  books: string[];        // lorebooks bound to this chat or to the room's cards
  loreText: string;       // the text of those books' entries
};

export type Verdict = { id: string | null; signals: Record<string, string[]>; conflict: boolean };

const STOP = new Set(("that this with from have their there they them were what when where which while would could should " +
  "about after again also been before being both does each into just like more most much only other over same some such " +
  "than then these those very will your yours lord lady king queen ser sir house").split(" "));

function words(text: string, exclude: Set<string>): Set<string> {
  return new Set((text.toLowerCase().match(/[a-z']{4,}/g) ?? []).filter((w) => !STOP.has(w) && !exclude.has(w)));
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A whole name, or its first word when that word is long enough to be a name and not a title. */
function names(text: string, name: string): boolean {
  const n = name.trim();
  if (!n || !text) return false;
  if (new RegExp(`\\b${esc(n)}\\b`, "i").test(text)) return true;
  return false;
}

export function signalsFor(c: Candidate, s: Story, brief: string): string[] {
  const out: string[] = [];
  if (c.books.some((b) => s.books.includes(b))) out.push("world");
  if (names(s.roomText, c.name)) out.push("relationship");
  if (s.roomNames.some((r) => r && r.toLowerCase() !== c.name.toLowerCase() && names(c.text, r))) out.push("reciprocal");
  if (names(s.loreText, c.name)) out.push("lore");
  const nameWords = new Set(c.name.toLowerCase().split(/\s+/));
  const a = words(brief, nameWords), b = words(c.text, nameWords);
  if ([...a].filter((w) => b.has(w)).length >= 2) out.push("description");
  if (c.sharedChat) out.push("company");
  return out;
}

export const qualifies = (signals: string[]) => signals.includes("world") || signals.length >= 2;

export function decide(cands: Candidate[], s: Story, brief: string): Verdict {
  const signals: Record<string, string[]> = {};
  for (const c of cands) signals[c.id] = signalsFor(c, s, brief);
  const ok = cands.filter((c) => qualifies(signals[c.id]));
  return { id: ok.length === 1 ? ok[0].id : null, signals, conflict: ok.length > 1 };
}
