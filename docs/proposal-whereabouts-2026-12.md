# Proposal: whereabouts in gossip, witnesses and the Offstage (I-W27)

Status: **proposal, awaiting approval.** Approved in principle by the author on 20 Dec 2026, with distinctions recorded below; nothing implemented.

## 1 · The author's distinctions (20 Dec)

- Unknown whereabouts are neither near nor far. Uncertainty is kept, as in the presence rulings (here / away / unknown, D-0031).
- In-person telling needs evidence that both people are in the same place. An unknown place never qualifies anyone as a local listener.
- A letter needs a route: a known destination or an established address. Distance costs story time. Sent, in transit and received are distinct, and nobody acts on a letter before it arrives.
- A home, or usual base, is worth recording, but it is distinct from current and last known location. It is a default only when nothing contradicts it, and never overrides travel, relocation or confirmed presence elsewhere. Look for existing sources before adding a field; there must be no competing source of location truth.
- Offstage: an unplaced person keeps their aims, relationships and independent activity. Actions that depend on location need a grounded place. The model must not invent proximity to make them relevant. Something happening and the player discovering it are different events.
- No general audit and no geography simulation. Reuse the existing location, chronology and delayed-news machinery.

## 2 · Where location already lives

| Source | What it holds | Use |
|---|---|---|
| `status` location (chronicle; Steward, Offstage, user edits) | Current location, newest entry wins. Its `day` dates it. | **Current or last known.** Stays the one source of current location. |
| Presence (`presenceOf`, D-0031): here / away / unknown | Whether someone is at the scene now, on evidence | Places a person at the scene's place (`placeFinder`) |
| `place` entries | The scene's own place history | Scene only, not people |
| A knowing's or hook's `at` | Where a servant heard something, or where a trace was left | Unchanged |
| Card, persona, lorebooks, apocrypha | Free text such as "Lord Emeric Hightower of Wrenhollow" | **The natural source of a home**, but nothing reads a place out of it today |
| `npcs.brief` (census) | "Who they are to this story, in a few words" | Free text; may contain a seat. Not structured. |

**Finding.** Nothing records a home today. The census already reads exactly the right material (cards, persona, lore, apocrypha) in one call, and checks every claim against a quote. In this export, nothing places Emeric at all: the only Wrenhollow evidence was in Offstage days that swipes later undid. The story implies he is away but never says where.

**Proposal: no new table, no new truth.**
- Add `home` as a sixth status field, in the same rows as `location`, with the same provenance, editing and undo.
- **Who writes it:**
  - (a) the census, in its existing call: a `HOME | name | place | "quote"` line, kept only when the quote is in a source;
  - (b) the Steward, in its existing STATUS line, only when the story itself says where someone lives or has moved to ("he has taken a house in Oldtown");
  - (c) the author, in the Story World editor that already edits status.
- **Readers keep the two apart:**
  - current location = the newest `location`;
  - home = the newest `home`;
  - a home is consulted only when no `location` exists, or the newest `location` is the home itself.
- Never written by inference ("a Hightower, so Oldtown").

**Cost.** Existing chats get a home only when the census next runs. It runs when its sources change, so it is not retroactive. Making it retroactive means one extra census call per chat, once; I'd only do that with your say-so. Without it, a home comes from the story or an author edit.

**Schema.** None. `chronicle.field` is free text and is filtered against `STATUS_FIELDS` in code, so this is a code change. `SCHEMA_LEVEL` does not change.

## 3 · Consumers that treat unknown as near

These are the only consumers that compare whereabouts. All were found by tracing the four helpers (`apart`, `placeOf`, `samePlace`, `placeFinder`).

| # | Consumer | Today | Proposed |
|---|---|---|---|
| C1 | Gossip told (`gossipDay`) | `apart()`: "Unknown is not apart", so an unplaced listener counts as a local. **This is the Emeric record.** | **In person** only when both are placed at the same place, by current location or presence at the scene. **By letter** (the existing `far` rule: named to named, close or kin, never servants) when the sender is placed and the listener has a known destination: current location, or home with no contradicting location. **Neither** when the listener's place is unknown and they have no home. The teller's own place unknown: they tell only by letter to a known destination. |
| C2 | Gossip found (traces) | A trace with no place lets any named person find it | A trace with no place is found only by an unnamed member of the household, never a named person. I-W13 already requires a known place for named finders when the trace's place is known. |
| C3 | Offstage witness | A named witness is turned away only when both places are known and differ, so an unplaced actor's witness always counts | A named witness counts only when the actor's place is known and the witness is known to be there. Unnamed locals of the actor's known place as today. With the actor's place unknown, only the actor's own household (a role). |
| C4 | Rumour audit (`untold` in `index.ts`) | `far` only when both are known | Same tri-state as C1, so the audit and the spreader agree |
| C5 | Offstage decision prompt | No line about where the person is. The model guessed King's Landing for Emeric. | One line: **where they are** (current location, with its day), or **their home, with no word of travel**, or **whereabouts unknown**. For unknown: "Decide only what they could do wherever they are — their own household, their own affairs, letters. Do not place them, or anyone of theirs, near {player}; that needs the story to have sent them." |
| C6 | Ripple tracing into the player's scene | `(at X)` only when known; unplaced actors are unmarked, so the model treats them as near | The same three-way line per act. For unknown or far actors: "what they did happens where they are; it reaches her only by a route — a letter, a rider, talk — and only as fast as that travels. Nobody of theirs appears where she is unless the act sent them." Days are taken from the answer as today. |
| C7 | Offstage REACHES | Days to the player, from the model | Unchanged. It already enters the delayed-news queue (`due`, `travelling` → `arrived`), and D-0047/48 already keep news out of the storyteller's prompt until it is let in. |

Already correct, no change:
- acquaintance (needs both placed);
- `localTalk` and the scene brief (need a known `at`);
- news `away` (needs both known);
- `placeFinder` itself: it places only on evidence and never for membership (D-0031).

## 4 · Letters take time (C1)

This reuses the news machinery's shape rather than building a second queue.

- A telling by letter is written as a `knows` entry with `data.sent` (the day sent) and `data.arrives` (the day it lands).
  - The delay comes from a fixed table: the same place or the scene's place counts as local; anything else costs `LETTER_DAYS` (3, the default the news parser already uses when a model gives no figure).
  - There is no geography. A future edit could let the Offstage's own REACHES days inform it; out of scope.
- **Sent / in transit / received:** a knowing with `arrives > today` is *in transit*.
  - `knowingsOf` excludes it from everything that acts on knowledge: the briefs, the Offstage's "what they know", further spreading, aims and takes.
  - The ledger shows it as "on its way to Emeric (sent day 1, arrives day 4)".
  - Received = `arrives <= today` on the story clock, which only the story advances (`clockOf`), so elapsed story time is respected and real time is not.
- Nothing new is recorded on receipt. The same entry simply starts counting, so there is nothing to undo twice.

## 5 · Rollback

Everything proposed is a chronicle entry, or a field on one, created with the message it came from. So the existing machinery covers it:
- **Swipe, regenerate, edit:** `DEPENDENT` and `messageRefs` already undo every entry made from a reply. An in-transit letter made by that reply's gossip day goes with it.
- **Branching:** `forBranch` copies live entries. A letter in transit is copied in transit; it lands by the branch's own clock.
- **Census home:** *new logic, small.* The census today writes cast rows (`npcs`), not chronicle entries. A census home is a status entry with `source: "census"` and the source's key, made with no message. When the census next runs and the quote is no longer in that source, the entry is undone. Nothing else in the census changes.
- **Steward home:** tied to its message like any STATUS line.
- **Author edit:** as status edits today.

There are no migrations, and no existing record is rewritten. Records already made under the old rule, like Emeric's, stay as history. The rumour audit (C4) will now flag them as impossible tellings in the ledger, where the author can remove them; it does not delete them itself.

## 6 · Regression tests (written first, each shown to fail on today's code)

Unit (`whispers.test.ts`):
1. A washerwoman at the Red Keep cannot tell an unplaced lord in person, and he has no home. **This is the Emeric case.**
2. The same with his home recorded as Wrenhollow:
   - no in-person telling, because a servant writes no letters;
   - Lancel, close to him and placed at the Red Keep, *can* write to him.
3. A letter is in transit until `arrives`. It is absent from the briefs, from his Offstage "known" and from further spreading, then present on the arrival day by the story clock, not real time.
4. Home is never consulted when his current location contradicts it: placed at the Red Keep today, he hears in person there, not by letter to Wrenhollow.
5. An unplaced teller tells only by letter to a known destination.
6. A trace with no place is found by a role, never a named person.

Route (`offstage.test.ts`, `whispers` route tests):

7. A named witness to an act by an unplaced actor is not recorded; a household role is.
8. The Offstage prompt says "whereabouts unknown" with the rule for an unplaced person, "at X (day N)" for a placed one, and "home at X, no word of travel" for a home-only one.
9. The ripple prompt marks an unplaced actor and gives the route rule.
10. Rollback: swiping the reply whose gossip day sent a letter removes the in-transit letter; a branch keeps it in transit.
11. The rumour audit flags the old Emeric-style record.
12. Census: a quoted `HOME` line becomes a `home` status entry; an unquoted one is dropped; the persona's "of Wrenhollow" is read as a home for Emeric only when the quote names him.
13. Existing gossip tests stay green unchanged, with placed people behaving as before.

Live, only where tests cannot reach: one Offstage day for an unplaced lord on a disposable copy, read for invented proximity. One call, with its usage reported.

## 7 · Out of scope

- Distances and routes between places.
- Travel simulation.
- Inferring homes from house names.
- A location field in the cast table.
- A general location audit.
- The pacing items (I-W26) and the preset macro rendering (I-W28), which are separate decisions.
