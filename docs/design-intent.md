# Hearth — Design intent

*The standing record of what each part of Hearth is for, and the rulings that protect it. Started December 2026 from the author's rulings during the application audit. Update it whenever a ruling is made. When code and this document disagree, the code is wrong or this document is out of date: ask, don't guess.*

How to use it:
- **Before proposing a change**, find the system here and check the proposal against its purpose and its "never" list.
- **Before adding a registry, table, workflow or setting**, find what already exists (§2 lists the existing people infrastructure, which was overlooked once).
- **Rulings are not a work order.** A ruling says what a system must be if it is changed. It does not authorise building every enhancement it permits.

---

## 1 · Modes

- **Story and Tabletop are global application modes**, chosen globally through the title and the animated door. There is no per-conversation mode, and none should be introduced.
- **The animated mode transition is protected.**
- **Characters and related library content are classified story / tabletop / both.** That classification is about *compatibility*: which room a card belongs in. It is not the mode.
- Keep three things distinct:
  - the **global mode** (which room you are in);
  - **character compatibility** (which rooms a card belongs to);
  - **cross-mode navigation** (what happens when you reach something from the other room).

  Opening a conversation switching the global mode is a cross-mode navigation question. It is still open (see the audit). Do not settle it by changing the mode model.
- Capabilities that need not belong to one mode should not be locked to one. Those that should be available in Story mode wherever appropriate, from **one authoritative state, never a second pipeline**:
  - faction standing;
  - persistent NPC information (the running cast, §2);
  - location tracking;
  - dynamic ambience.

  Table mechanics stay at the table: dice by default, hit points, turns, fights, locked edits and capped swipes.

## 2 · People: the running cast is the foundation

**The existing infrastructure, which every people proposal must start from:**

| What | Where | What it is |
|---|---|---|
| Library | `characters` (with `world`) | Every card, across every story the user plays. **Not** a list of people in this story. |
| Group membership | `chat_members` (with `muted` = away) | Who can *speak* in this chat. The speaker strip. |
| **Running cast** | `npcs` (per chat) | Everyone this story has met or knows of, beyond the speakers. Name, brief, avatar, where they came from, and whether they have been met. Shown in "The scene", listed in the prompt, read by the Steward and the Offstage. |
| Founder | `chats.character_id` | The card the chat was started from. |
| The player | `chats.persona_id` | |

**Rulings**
- **The running cast is Story World's list of people.** Expand it intelligently, but do not build a second registry beside it. Sources:
  - the story itself;
  - relevant lore;
  - established relationships;
  - character descriptions;
  - Apocrypha;
  - previously encountered NPCs.
- **Keep four things distinct:**
  1. **World membership:** someone exists in this story's world. This is the cast.
  2. **Group chat membership:** someone speaks in this conversation (`chat_members`).
  3. **Scene presence:** someone is here, now.
  4. **Offstage relevance:** someone is worth the world moving this turn.

  Adding someone to the world never makes them a speaking participant.
- **Someone spoken of is known of, not met.** Being talked about is not being in the room. A known-of person is part of the world, can act offstage and be heard of, and is never counted as present on no evidence.
- **No manual approval for ordinary discoveries.** The innkeeper, the lord spoken of and the sister who writes join the cast on their own. **Ask the author only for genuine ambiguity:**
  - conflicting information;
  - whether a library character belongs to this universe;
  - two people who may be one.
- **Never pull unrelated library characters into a story.** A card is linked to a cast member only when it plainly belongs to this story (for example, it has been in this story's company). A name match alone is not enough.
- **Story World should find relevant people who are not yet in the cast,** including people established by the source material (cards, linked lore, Apocrypha) who have not yet appeared or been mentioned. Relationship data (bonds, aims, takes, knowings) should help find who matters offstage.
- **Provenance:**
  - Automatic additions keep where they came from (the narrator's mark, the Steward's reading, lore, a card, Apocrypha) and the message that brought them.
  - A change to those words (a swipe, an edit, a delete) takes back whom they brought.
  - The Steward reading the same words again does not.
  - Anything the user wrote, edited or hid is the user's, and nothing automatic removes it or brings it back.
- **A mention is not an address.** Naming someone doesn't mean speaking to them. Speaker selection should read who is being addressed: interruptions, spontaneous reactions and silence are all legitimate.

## 3 · Knowledge boundaries

Separate boundaries, never merged:

| Perspective | Knows |
|---|---|
| **Narrator / DM** | Everything it needs to orchestrate: private aims, takes, the current Apocrypha scene, offstage developments. **Never restrict narrator knowledge** in ways that compromise orchestration. Spoiler-free presentation is a *user-facing* option and must not reach the narrator. |
| **Individual NPC** | Only what they witnessed, were told or could plausibly have heard. Uncertainty is preserved: "may have noticed" is not "knows", and nobody is a witness merely for being in the scene. |
| **Player character** | What happened in front of them and what they were told. |
| **User** | Whatever they choose to see. They may play blind to plans and secrets. |
| **Multiplayer guest** | Only what the host's table shows them; an allow-list, not a deny-list. |

Witnesses: when the record cannot say who saw something, the answer is "unknown". It is never "everyone present".

## 4 · Story World systems: distinct responsibilities

| System | Responsibility | Never |
|---|---|---|
| **Archives** (lorebooks) | What is so: the user's reference material, activated by keywords | Silently rewritten or emptied by anything automatic |
| **Auto-lore** | Notes the story established, filed into the chat's notes book for later recall | Merged into the Steward to save calls. It is a different product (prose for recall, not typed state). |
| **Steward** | Typed state from the story: time, events, statuses, bonds, threads, factions, people met | Deciding the plan. It only *proposes* "scene done". |
| **Memory** (recall) | What to remind the narrator of, from what was recorded | A store of its own |
| **Apocrypha** | **Authorial narrative guidance:** the plan of chapters and scenes, its setting, cast, purpose, beats and ending, at a chosen steering strength | A repository of character beliefs or alternate perceptions. Keep authorial intent, objective world state and individual knowledge apart. |
| **Offstage** | The world moving out of sight: people pursuing their aims, news travelling | Moving people who don't belong to the story |

- **Generated lore keeps its provenance and follows the canon.** A note the story no longer supports should not stand as fact.
- **Manually authored or curated lore is never silently removed.**
- **Intentions have horizons.** Immediate intentions, ongoing objectives, long-term ambitions, promises and unresolved plotlines are different things. A scene change or a new day never retires a long-term objective. At most an immediate intention is *proposed* for retirement.
- **Apocrypha:**
  - the narrator sees only the current scene;
  - the person advances the plan;
  - blind mode hides scenes ahead from the user only.

## 5 · Models and connections

- Background systems (Steward, Offstage, auto-lore, scene reactions) get **independently configurable models where appropriate**.
- A **central model overview in Connection**, with each system inheriting the primary connection unless set, is welcome.

## 6 · Presets and regex

- **Display-only and model-facing regex stay distinct.**
- Applicability to background systems (Steward, Offstage, auto-lore) should be **configurable per system**, not every script applied everywhere.
- **Optional Hearth-specific preset markers**, so a preset can place Story World, the tale and the table block, are welcome. The **existing default placement** (after the transcript) and SillyTavern compatibility stay.

## 7 · Music, voice and multiplayer

- **Scene-responsive music is optional.** Manual control is always preserved.
- **The host decides, independently:**
  - whether guests share the atmosphere (music and ambience);
  - whether guests can use paid voice.
- Each listener keeps **individual playback controls**.

## 8 · Data

- **Backups are offered with and without credentials**, and the difference is explained plainly where you choose.

## 9 · Interface: protected and open

**Protected. Change the inside, never these:**
- the radial launcher: its geometry, iconography and animations;
- the physical bookshelf;
- the animated mode transition;
- the contextual title and date interactions (the title switches modes at home and renames inside a chat; the date opens Story World).

**Open to improvement:**
- internal panel organisation;
- mobile usability (touch targets, the icon-only rail, density).

**Before any redesign,** check `docs/inventory-2026-12.md`. Every existing control, setting, interaction and entry point is listed there, so none is lost by accident.

## 10 · Process

- Trace what exists before proposing anything new; reuse and extend.
- Distinguish an intentional design from a defect. Where intent can't be established, ask; don't assume.
- Complete the assessment before beginning remediation, when asked for one.
