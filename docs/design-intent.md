# Hearth — Design intent

*What each part of Hearth is for, and the author's rulings that protect it. Started in December 2026 from the author's rulings during the application audit. Restructured the same month for the final rulings (R1–R12). **When code and this document disagree, either the code is wrong or this document is out of date. Ask; don't guess.***

## How to use this document

- **Before proposing a change:**
  - Find the system here and check the proposal against its purpose and its "never" list.
  - Then check [`decisions.md`](decisions.md): a rejected proposal must not come back.
- **Before adding a registry, table, tracker, workflow, setting or subsystem:**
  - Trace what already exists: [`architecture.md`](architecture.md) has each system's tables, producers and consumers.
  - Say why it is insufficient.
- **Rulings are not a work order.** A ruling says what a system must be if it is changed. It does not authorise building every enhancement it permits; [`issues.md`](issues.md) holds what is scheduled.
- **Never promote a suggestion (§C) to a ruling (§A)** without the author's approval. Mark the source of anything you add.

| § | Contains | Authority |
|---|---|---|
| **A** | The author's approved rulings | Binding |
| **B** | Implementation decisions made while building approved work | Open to review |
| **C** | Suggestions awaiting a ruling | None until approved |
| **D** | Rejected proposals | Binding (do not re-propose) |
| **E** | Unresolved questions | — |
| **F** | Current implementation vs future or unmerged work | Fact, as of the commit named |

---

## A · Approved rulings

### A1 · Modes (R1)
- **Story and Tabletop are global modes**, chosen at the title and through the animated door. **There is no per-conversation mode**, and none will be introduced.
- **Entering a conversation exclusive to the other mode plays the animated transition** and switches the room. **"Both" characters cause no transition.** This is what `openChat` does today.
- **Classification (story / tabletop / both) is compatibility**, meaning which room a card belongs in. It is not the mode.
- **The Table panel in Story mode stays** as the way into Tabletop.
- **Tabletop-exclusive management (e.g. Kinds) is hidden in Story mode.**
- **All tabletop capabilities are preserved.**
- **Mode-neutral world features work in both modes, from one authoritative state, never a second pipeline:**
  - persistent NPCs (the running cast);
  - location;
  - faction standing;
  - ambience.
- **Mechanics stay at the table:** dice by default, hit points, turns, fights, locked edits and capped swipes.

### A2 · People: the running cast is the foundation (R2)

The existing infrastructure, which every people proposal must start from:

| What | Where | What it is |
|---|---|---|
| Library | `characters` (with `world`) | Every card across every story. **Not** a list of people in this story. |
| Group membership | `chat_members` (`muted` = away) | Who can *speak* in this chat: the speaker strip. |
| **Running cast** | `npcs` (per chat) | Everyone this story has met or knows of, beyond the speakers. Shown in "The scene", listed in the prompt, read by the Steward and the Offstage. |
| Founder | `chats.character_id` | The card the chat was started from. |
| The player | `chats.persona_id` | |

- **The running cast plus group membership is Story World's list of people.** Expand it intelligently. **Never build a second registry beside it.**
- **Keep these distinct:**
  - library membership;
  - world membership (the cast);
  - group membership;
  - scene presence;
  - speaking participation;
  - Offstage relevance;
  - individual knowledge.
- **Known-of ≠ met ≠ present.**
  - Someone spoken of is known of: part of the world, able to act offstage and be heard of.
  - They are never counted as present on no evidence.
  - Adding someone to the world never makes them a speaking member.
- **No manual approval for ordinary discoveries.** Ask the author only about genuine ambiguity, and only after consulting the existing evidence (A4, A5).
- **Provenance:**
  - Automatic additions keep their source and the message that brought them.
  - A change to those words takes back what they brought (A6).
  - The Steward re-reading the same words does not.
  - Anything the user wrote, edited or hid is the user's, and nothing automatic removes it or brings it back.
- **A mention is not an address.** Speaker selection reads who is being addressed; interruptions, spontaneous reactions and silence are all legitimate.

### A3 · Identity: linking story people to library cards (R3)
- **There is no name-only library fallback.** A name match alone never links a card.
- **A shared previous conversation is not definitive.** Alternate universes exist, and the same card can be a different person in another story.
- **Tags are supporting evidence only.**
- **Current-conversation evidence comes first.**
- **When a card can't be linked reliably, use the NPC information and lore from the current story.**
- **Preserve aliases. Distinguish versions of the same character.**
- **Identity is established automatically (author, 17 Dec 2026).** From conversation-specific evidence, established relationships, linked lore, character descriptions and existing world membership. When the evidence is insufficient the person stays an unlinked NPC and the story's own information is used; **an unlinked character is not an error.** Ask only when an unresolved identity conflict has meaningful narrative consequences. **No routine name-match suggestions during play.** Manual linking is an optional capability in character management, not a recurring responsibility.

### A4 · Census: finding people the story hasn't reached yet (R4, approved with conditions)
- **Reuse the Steward and the cast.**
- **Sources:**
  - character descriptions;
  - linked lorebooks;
  - relationships, aims and takes;
  - appropriate Apocrypha.
- **No unrelated library scanning.** **Run only when a source changes.**
- **Existence ≠ relevance.** Not every incidental name in a lorebook becomes a person.
- **Never as speaking members.**
- **Preserve Apocrypha's current-scene and spoiler boundaries.**
- **Reconcile with existing campaign lore.**
- **No approval for ordinary discoveries.** Ask about genuine ambiguity only after consulting the evidence. **No administrative workflow.**

### A5 · Contradictions (R5)
- **Reconcile against the evidence first.**
- **Priority:**
  1. user lore and authoritative sources over model assumptions;
  2. the user's alternate-universe lore over franchise canon.
- **Preserve uncertainty.** Unsupported relationships do not propagate.
- **Omission on re-reading is not contradiction.**

### A6 · Swipes, edits and branches (R6)
- **The selected reply is canonical.**
- **The effects of a replaced reply deactivate**, unless they are supported elsewhere. **Reselecting restores them without Steward rediscovery.**
- **This covers:**
  - NPCs;
  - locations and scenes;
  - events and statuses;
  - knowledge and witnesses;
  - relationships and objectives;
  - derived memories and lore;
  - tabletop state.
- **Reversible, repeatable, no duplicates.**
- **Typo fixes don't invalidate.** An edit can change events without removing names. Handle the semantics and multiple sources.
- **Preserve:**
  - manual corrections;
  - hidden NPCs;
  - explicit undo states;
  - branch independence.

### A7 · Auto-lore (R7)
- **Invalidated notes are marked superseded, not destroyed**, and excluded from recall and context.
- **They are recoverable when their source is restored, without duplicates.**
- **Curated lore is never silently removed.**
- **The systems stay distinct** (A9).

### A8 · Knowledge (R8)

| Perspective | Knows |
|---|---|
| **Narrator / DM** | What it needs to orchestrate: private aims, takes, the current Apocrypha scene, offstage developments. **Never restricted.** |
| **Individual NPC** | Only what they witnessed, were told or could infer. **Private aims are attributed.** "May have noticed" is not "knows". |
| **Player character** | What happened in front of them and what they were told. |
| **User** | Whatever they choose to see. **Spoiler-free is user-facing only.** |
| **Multiplayer guest** | Only what the host's table shows: an allow-list (A11). |

**Presence ≠ witnessed everything.** When the record can't say who saw something, the answer is "unknown", never "everyone present". **Uncertainty stays uncertain.**

### A9 · Story World systems: distinct responsibilities

| System | Responsibility | Never |
|---|---|---|
| **Archives** (lorebooks) | What is so: the user's reference material, activated by keywords | Silently rewritten or emptied by anything automatic |
| **Auto-lore** | Notes the story established, filed for later recall | Merged into the Steward to save calls |
| **Steward** | Typed state from the story: time, events, statuses, bonds, threads, factions, people | Deciding the plan. It only *proposes* "scene done". |
| **Memory** (recall) | What to remind the narrator of, from what was recorded | A store of its own |
| **Apocrypha** | **Authorial guidance:** the plan of chapters and scenes. The narrator sees only the current scene; the person advances it; blind mode hides scenes ahead from the user only. | A repository of character beliefs. Keep authorial intent, objective world state and individual knowledge apart. |
| **Offstage** | The world moving out of sight: people pursuing their aims, news travelling | Moving people who don't belong to the story |

- **Intentions have horizons.** Immediate intentions, ongoing objectives, long-term ambitions, promises and unresolved plotlines differ. **A scene end or a new day never retires a significant objective**; at most an immediate intention is *proposed* for retirement.

### A10 · Recovery (R9)
- **Extend the existing recycle bin.** No second recovery system.
- **Distinguish restore, reset-to-built-in and permanent delete.**
- **Cover classes, races, lorebooks, regex and other user content.** Investigate restoring references.
- **Never silently remove user content.**

### A11 · Connections, presets and regex (R10)
- **Approved:**
  - background models (Steward, Offstage, auto-lore, scene reactions) configurable independently;
  - a **central model overview** in Connection, with inheritance from the primary connection;
  - an **independent scene-reactions toggle**;
  - **regex configurable per background system**, never applied indiscriminately;
  - **display-only and model-facing regex stay distinct**;
  - **optional Hearth preset markers**, with SillyTavern compatibility and the **default placement** (after the transcript) kept.
- **Imported preset content must not be ignored.** Hearth keeps its orchestration while respecting enabled user blocks and override behavior.
- **Low priority:** the STT model picker.

### A12 · Backups and multiplayer (R11)
- **The default portable backup excludes secrets.** A credential-inclusive option is offered and clearly explained. **All secret storage is audited.**
- **Multiplayer:**
  - Music and ambience, and paid voice, are **each host-configurable independently**, and each listener keeps **individual playback controls**.
  - **Closing a table revokes access.**
  - **A valid invitation or cookie never grants unrelated library content or private host information.**
- **Scene-responsive music is optional; manual control is always preserved.**

### A13 · Interface (R12)
- **Protected. Change the inside, never these:**
  - the radial launcher (geometry, icons, opening animation);
  - the physical bookshelf;
  - the animated mode transition;
  - the home title mode switch;
  - the chat title rename;
  - date → Story World;
  - the existing contextual controls and gestures.
- **Open:**
  - panel organisation;
  - mobile ergonomics;
  - readability and density;
  - styling.

  Hearth is **mobile-first**. The current colour scheme need not be preserved.
- **The visual redesign is deferred** (Phase 6). Its direction: ornate, immersive fantasy, an elven tavern crossed with Art Deco. Not a generic minimal dashboard. **Do not begin it** without the author's go-ahead.
- **Before any interface change,** check the inventory (`docs/inventory-2026-12.md`; regenerate with `scripts/inventory/`), so no control, setting, interaction or entry point is lost.

### A14 · Process (Directive Parts I and V)
- Trace what exists before proposing anything new; reuse and extend.
- Distinguish an intentional design from a defect. Where intent can't be established, flag the uncertainty; don't present an assumption as an improvement.
- **Investigation ≠ implementation.** Keep experiments isolated. **No merge, build or distribution without the author's approval.**
- The full practice rules are in [`CLAUDE.md`](../CLAUDE.md).

### A15 · Phase 4 rulings (author, 19 December 2026)
- **Location-based knowledge (I-W13):** record where knowledge was acquired, **inside the existing knowledge system**. Knowledge records who has it (unnamed background people included, with no card or cast membership), where and when, how (witnessed, overheard, told, inferred, rumoured), and whether it has spread to others or elsewhere. At a location, the storyteller receives the relevant local knowledge, rumours and observations. Knowledge is not confined to its place: people travel, letters arrive, rumours spread. **Automatic; no user-facing controls.**
- **Aim retirement (I-W14):** never on an assumed or invented accomplishment. Intended, underway, accomplished and abandoned/superseded are distinct; use established narrative evidence and current world state. **Insufficient evidence keeps the aim.** Long-term and lifelong aims survive changes of place, scene and circumstance without a real narrative reason.
- **Shared table audio:** approved defaults: ambience on, music off, voices off. The host controls what is available; each guest controls what they listen to.
- **Preset markers:** `hearthWorld`, `hearthTable`, `hearthScene` approved. Existing presets stay compatible; user-facing names stay descriptive.
- **`namedturns.test.ts`:** the changed expectation is accepted. Keep regression coverage for both explicit address and ambiguous conversation.
- **Aim timescales:** validate with representative live scenarios (immediate, long-term, lifelong), combining cases to save paid calls.
- **Token accounting:** Offstage and Steward take part in the existing accounting wherever the provider reports usage. No separate dashboard.
- **Routes:** check every new route against the existing route inventory before implementing it.
- **Malformed model output:** find whether it comes from the raw response, the prompt, parsing or later processing before blaming the model. Whatever the source, it must not silently corrupt persistent world state.
- **Offstage in the narrative (Story first):** the acceptance test is a continuous scenario: an offstage action; someone witnesses or learns of it; it spreads through a plausible channel; the player meets someone or somewhere with access to it; the storyteller works it in, **unprompted**, when a natural opening arises. Offstage changes behaviour, relationships, decisions, circumstances and the world, not only dialogue and gossip. Check whether existing instructions, relevance filters or context assembly discourage its use before adding anything.
- **Still outstanding, documented:** a real device, real ElevenLabs guest playback, several simultaneous guests.

### A16 · Who answers in a group story (author, 19 December 2026; I-W18, I-W19)
- **A story-only person answers through the narrator.** When the exchange calls for someone with no card (Yvenna answering Melda with "goodwife"), the storyteller takes the turn without borrowing a character card, **even with a card physically present**.
- **A card keeps its own turn when the player addresses it.** The selected turn order decides only **genuinely open** exchanges.
- **Both misfilings are covered:** Melda (no card, could not be chosen) and Arys (has a card; his answer was filed under Jaime). A generated `Name:` prefix is not evidence of who spoke.
- **Narrator turns reuse the existing narrator presentation and voice**, are readable by the player as someone's words, reach the Steward and the Offstage as one consistent transcript, and **do not count toward any card's "quietest replies next"**.
- **The unknown-location rule follows A15/D-0031:** a missing location alone does not put a card in the scene or make them a witness.
- **Reply length (I-W19):** a provider's length stop shows the existing Continue notice; the text is kept and continuing is the player's choice. A reply that ended by itself shows nothing.
- **Left alone:** model-written glyphs, stray bullets and placeholders; the NPC chip works as intended. No credits spent recreating a model glitch.

---

## B · Implementation decisions (mine, within approved work; open to review)

| Decision | Within | Where |
|---|---|---|
| SIGINT/SIGTERM exit; cleanup on `"exit"` | Part I (test environment) | `decisions.md` D-0003 |
| Every migration raises the schema level, enforced by a test; level 3 | Part IV Phase 0 (recovery point) | D-0004 |
| Test servers only through `scripts/test-server.sh` | Part I | CLAUDE.md |
| Inventory routes read from `app.routes` at runtime | Part II (reproducible inventory) | `scripts/inventory/` |
| Guest `/uploads`: only the table's own faces (founder, members, host persona), only while open | A12 (R11) | issues I-D2 |
| Keys-free backup: secret rows deleted (not blanked) in a vacuumed copy; tables closed and tokens replaced in the copy; keys via an explained checkbox | A12 (R11) | issues I-S1 |

## C · Suggestions (not approved; do not build as if they were)

- **How reselection restores effects** (re-activating undone rows vs per-swipe derived state). To be proposed in the Phase 2 review.
- The specific cues for contextual speaker selection ("asked X", "turned to X", "eyes on X", "whispers to X"). A design proposal for Phase 4.

## D · Rejected (binding)

These are listed with their reasons in [`decisions.md`](decisions.md) §Rejected. In short:
- per-conversation mode;
- a new membership or approval workflow;
- pulling library characters into a story by name;
- retiring objectives on scene change;
- mention = address;
- merging auto-lore into the Steward;
- restricting narrator knowledge;
- the witness fallback to "everyone present";
- Apocrypha as a store of beliefs.

## E · Unresolved questions

Only those R1–R12 leave open. Do not re-ask settled ones.
- `decisions.md` Q-1 (reselection mechanism) and Q-2 (restoring references from the bin).

## F · Current implementation vs future work (as of `76afbb6`)

| Area | Current (merged) | Future / unmerged |
|---|---|---|
| Running cast | `npcs` without provenance; written by `[[npc:]]` at the table and by the user | `wip/world-cast`: provenance, known-of/met, card linking. **Not merged, not approved; needs correction** (issues I-W4). |
| Undo | `undone_at` per entry; swipe, edit and delete retract by `message_id` | The dependents cascade (on `wip/world-cast`); restore on reselection (Phase 2) |
| Auto-lore | Notes without provenance | Supersession (Phase 4) |
| Mode-neutral world | Mostly tabletop verbs | Phase 4 |
| Bin | characters, chats, personas, presets | kits, lorebooks, regex (Phase 1) |
| Backups | Include all secrets | Credential-free default (Phase 1) |
| Models | One primary connection for everything | Per-system with an overview (Phase 4) |

### A17 · Who is present at reply time (author, 20 December 2026; I-W20)

- **Presence comes from the last established scene and what has changed since.** If the story placed Arys in the taproom with Yvenna, he stays present while that scene continues, even silent, and stays eligible for "quietest replies next".
- **A Steward reading from the previous message can still be accurate.** "I take the key" changes nothing. "I leave Arys downstairs" changes who is present immediately.
- **When the party moves, companions carry forward if the story establishes they went together.** If Yvenna arrives alone, or someone's whereabouts were never established, leave them out.
- **Group membership by itself establishes neither presence nor absence.**
- **One rule for both lists:** the prompt's "Also in the scene" and the automatic turn order.
- **Being in the room makes someone eligible to react,** but they still need a plausible way to hear or see what happened.
- **Turn order:** a follow-up that clearly continues an exchange can stay with the last speaker. A genuinely open question ("Does anyone know the road?") uses the selected turn order among people present.
- **The same words in two exchanges (author, 20 December):** "Where do we sleep tonight?" after Melda offers a room continues with Melda. "She looks around the campfire. Where do we sleep tonight?" is open, for the selected turn order among the people actually there. A question without "anyone" can still be open: the prior exchange and the player's action decide.
- **One shared reading, three states (author, 20 December, I-W23):** confirmed present, confirmed elsewhere, unknown whereabouts. Unknown never defaults to present and never counts as confirmed absence. Every system uses this one reading; a system may add its own eligibility requirement (D-0031's private-reaction evidence, the Offstage's "confirmed elsewhere") but may not redefine presence.
- **Message reading: precision over coverage.** An ambiguous movement waits for clarification. Collective movement carries only established companions, never every member or the library. Being spoken to, written to, called for or remembered is not being here.
- **The Steward** reads presence more fully in its existing call, without forcing here/away where the passage does not show it. A complete scene assessment can supersede earlier mistaken inferences; someone a partial update leaves out keeps their established state. No extra model calls; ordinary conversation never depends on the Steward being on.
- **Tabletop:** addressed cards get their turns and follow-ups keep continuity, as in a story; initiative in structured encounters and the founding card's narrator role are kept. An absent card is never chosen merely because no present card is available. The founder narrating is not that character physically in the scene.

### A18 · Aims, wherever their holders are (author, 20 December 2026; I-W24)

- **Goals and ambitions stay active whether a character is here, away or of unknown whereabouts.** Present characters' dialogue, behaviour, decisions and private thoughts are shaped by them, and onstage events can change them.
- **The Offstage is one way of pursuing aims outside the scene,** not a prerequisite for having or developing them.
- **The Steward and the Offstage keep the same agenda entries.** No duplicate aims, contradictory updates or repeated processing of one event. Changes are evidence-based; there is no duty to invent ambitions; existing aims stay unless there is a meaningful reason. Edits, swipes, deletions and regenerations reconcile what was derived from the words.
- **Whoever is being played is given their own active aims,** regardless of presence. That neither establishes presence nor grants knowledge.
- **The founding card:** its personal aims apply when it acts as its own character, not to neutral narration or to its portrayal of other people. Narrator capacity and character capacity are distinguished; the founder is not permanently excluded.
- **The daily assessment** must not silently lose significant developments earlier in a long in-story day; use recorded events rather than more context.
- **The founding card, established as away, may act offstage (author, 20 December):** its narrator capacity does not restrict its independent existence as a character.
- **With the Steward and the Offstage both off,** automatic aim development is off; existing aims still influence characters. No additional model calls.
