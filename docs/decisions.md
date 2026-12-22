# Hearth — Architectural decision history

*Why Hearth is the way it is. Each record has a status, the reason, the systems it affects and the constraints it puts on future work. **Rejected proposals are kept on purpose, so they are not proposed again.** Add a record whenever a structural choice is made or turned down. Never change a record's status from "rejected" or "approved" without the author's ruling; supersede it with a new record instead.*

**Status vocabulary**

| Status | Meaning |
|---|---|
| **Approved** | The author ruled it. Binding. |
| **Implementation** | A choice made while building something approved, within its ruling. Open to review; not a ruling. |
| **Proposed** | A suggestion awaiting a ruling. Not to be built as if approved. |
| **Rejected** | Turned down by the author. Do not re-propose without new evidence, and then say what is new. |
| **Superseded** | Replaced by the record named. |

The rulings themselves, in full, are in [`design-intent.md`](design-intent.md). This file records the decisions and their reasons. The rulings of December 2026 are cited as R1–R12, by their number in the directive.

---

## Approved

### D-0001 · Story and Tabletop are global modes · Approved (R1)
- **Decision:**
  - The mode is global and chosen at the title.
  - Entering a conversation exclusive to the other mode plays the animated transition.
  - Classification (story / tabletop / both) is compatibility.
  - "Both" characters cause no transition.
  - The Table panel in Story mode stays the way into Tabletop.
  - Tabletop-only management (Kinds) is hidden in Story mode.
- **Why:** the two rooms are different experiences with a deliberate threshold between them.
- **Affects:** `app.js` mode switching, `worldWhere()`, every mode-gated route and verb.
- **Constraint:** no per-conversation mode (D-0101). Mode-neutral world features (persistent NPCs, location, faction standing, ambience) must work in both modes **from one state**; mechanics stay at the table.

### D-0002 · The running cast is the people foundation · Approved (R2)
- **Decision:** `npcs` plus `chat_members` are Story World's people.
- **Keep distinct:**
  - library membership;
  - world membership;
  - group (speaking) membership;
  - scene presence;
  - speaking participation;
  - Offstage relevance;
  - individual knowledge.

  Known-of ≠ met ≠ present.
- **Why:** this infrastructure already exists and is read by the prompt, the Steward and the Offstage. A second registry would split the truth.
- **Constraint:** no new people registry (D-0102).

### D-0003 · A signal stops the server · Implementation (Phase 0, commit `6c0c553`)
- **Decision:** SIGINT and SIGTERM call `process.exit`. Cleanup lives on `"exit"` (`stopOnSignals` in `hosting.ts`).
- **Why:** registering a signal listener cancels the runtime's default exit. The previous handlers tidied up and never exited, so Ctrl+C did nothing and a test server told to stop kept running. That caused the stale-server incident (`issues.md` I-P1).
- **Affects:** `serve.ts`, `desktop.ts`, `door.ts`, `hosting.ts`.
- **Constraint:** never add a SIGINT/SIGTERM listener that does not exit. Put cleanup on `"exit"`.

### D-0004 · Every migration raises the schema level · Implementation (Phase 0, commit `76afbb6`)
- **Decision:** `SHAPE_AT_LEVEL` records the schema's size per level, and a test fails if the schema grows without a level bump. Level raised to 3.
- **Why:** the copy taken before a migration (`hearth.db.before-level-N`) only happens on a level change. Eight columns had arrived without one. R-Part IV requires a recovery point before migrations.
- **Constraint:** a schema change must raise `SCHEMA_LEVEL` and record its shape. Migrations stay additive (existing test).

### D-0005 · Identity linking of cards to story people · Approved (R3)
- **Decision:**
  - Remove the name-only library fallback.
  - A shared previous conversation is **not** definitive, because alternate universes exist.
  - Tags are supporting evidence only.
  - Current-conversation evidence comes first.
  - When a card can't be linked reliably, use the story's own NPC information and lore.
  - Preserve aliases.
  - Distinguish versions of the same character.
- **Affects:** `wip/world-cast` (`cardOf`, `cardOfThisStory`). Phase 2.

### D-0006 · Census of people from the story's sources · Approved with conditions (R4)
- **Decision:** discover people from:
  - character descriptions;
  - linked lorebooks;
  - relationships, aims and takes;
  - appropriate Apocrypha.
- **Conditions:**
  - Reuse the Steward and the cast.
  - No unrelated library scanning.
  - Run only when a source changes.
  - Existence ≠ relevance.
  - Not every incidental name.
  - Never as speaking members.
  - Preserve Apocrypha's current-scene and spoiler boundaries.
  - Reconcile with existing campaign lore.
  - No approval step for ordinary discoveries.
  - Ask only about genuine ambiguity after consulting evidence.
  - No administrative workflow.
- **Phase:** 4 (after the cast review).

### D-0007 · Contradictions are reconciled against evidence · Approved (R5)
- **Priority:**
  1. User lore and authoritative sources over model assumptions.
  2. The user's alternate-universe lore over franchise canon.
- **Rules:**
  - Uncertainty is preserved.
  - Unsupported relationships don't propagate.
  - Omission on re-reading is not contradiction.
- **Example:** Arwyn sister/mother. Reconcile against the evidence first. Do not frame it as a question for the author before doing so.

### D-0008 · The selected reply is canonical · Approved (R6)
- **Decision:**
  - Effects of a replaced reply deactivate unless supported elsewhere.
  - Reselecting restores them **without** Steward rediscovery.
  - This covers NPCs, locations and scenes, events, statuses, knowledge and witnesses, relationships, objectives, derived memories and lore, and tabletop state.
  - Reversible, repeatable, no duplicates.
  - Typo edits don't invalidate.
  - Manual corrections, hidden NPCs, explicit undo and branch independence are preserved.
- **Current state:** `architecture.md` §1. Gaps: `issues.md` I-D6, I-D7, I-AL1.

### D-0009 · Auto-lore supersession · Approved (R7)
- **Decision:**
  - Invalidated notes are marked superseded, not destroyed, and excluded from recall and context.
  - They are recoverable on source restore without duplicates.
  - Curated lore is never silently removed.
  - Auto-lore, the Steward and the Archives stay distinct systems (D-0105).

### D-0010 · Knowledge boundaries · Approved (R8)
- **Decision:**
  - The narrator keeps what it needs.
  - Characters act only on what they know or could infer.
  - Private aims are attributed.
  - Presence ≠ witnessed everything.
  - Uncertainty stays uncertain.
  - Spoiler-free is user-facing only.

### D-0011 · Recovery extends the existing recycle bin · Approved (R9)
- **Decision:**
  - Extend `BIN_TABLES`; no new recovery system.
  - Distinguish restore, reset-to-built-in and permanent delete.
  - Cover classes, races, lorebooks, regex and others.
  - Investigate restoring references.
  - Never silently remove user content.
- **Phase:** 1.

### D-0012 · Cast rework stays isolated until reviewed · Approved process (Part IV, Phase 2)
- **Decision:** `wip/world-cast` is corrected (per D-0005, D-0008), reviewed and **not merged** without approval.
- **Known blockers:**
  - the name-only fallback;
  - `stillNamed` (superseded by semantic edit handling);
  - no schema-level bump (D-0004 now enforces it).

### D-0013 · Connections, presets and regex · Approved (R10)
- **Approved:**
  - Background models.
  - A central model overview with inheritance.
  - An independent scene-reactions toggle.
  - Configurable regex per background system (not indiscriminate).
  - The display/model regex separation stays.
  - Optional Hearth preset markers. (Done, D-0029.)
  - SillyTavern compatibility and default placement stay.
- **Imported presets:** imported preset content must not be ignored. Hearth keeps its orchestration while respecting enabled user blocks and override behavior. This makes I-D1 a defect, not a design choice.
- **Low priority:** the STT picker.

### D-0014 · Backups, secrets and multiplayer privacy · Approved (R11)
- **Backups:** the default portable backup excludes secrets. A credential-inclusive option is explained plainly. All secret storage is audited.
- **Multiplayer:**
  - Atmosphere and paid voice are independently host-configurable, with individual playback.
  - Closing a table revokes access.
  - A valid invitation or cookie does not grant unrelated library content or private host information.

### D-0015 · Interface protection · Approved (R12)
- **Protected:**
  - the radial launcher (geometry, icons, opening animation);
  - the physical bookshelf;
  - the animated transition;
  - the home title mode switch;
  - the chat title rename;
  - date → Story World;
  - the existing contextual controls and gestures.
- **Open:**
  - panel organisation;
  - mobile ergonomics;
  - readability and density;
  - styling. The colour scheme need not be preserved.
- Hearth is mobile-first.

### D-0016 · A card exports as it came, with Hearth's edits laid over it · Implementation (I-D4, Phase 1)
- **Chosen:** export starts from `raw_card` and overwrites only the fields Hearth edits. Anything Hearth doesn't model (creator notes, version, other programs' `extensions`, V3 fields) passes through untouched, and the spec version is kept.
- **Not chosen:** adding columns for each card field. It would be a schema change for data Hearth never reads, and it would still lose whatever the next spec adds.
- **The book is the live bound book, not the stored one.** Edits made on the shelf must leave with the card; a book the user deleted must not come back on export.
- **Whether the book came in is a column, `characters.card_book_at` (level 4).** Traced first: the only existing record was the `character` link, which the shelf's unbind control and the bin's purge both delete, after which the card would offer its book again (a duplicate) and export its original over the user's choice. No existing field records it, and `raw_card` must stay the untouched original. Books bound before the column are marked at start (`markCardBooksIn`); a data fix is not allowed in `ALTER_TABLES` (the additive-migrations test).
- **A book left behind by older imports is offered, not added.** Bringing lore into an existing character silently would change what a campaign under way is told (R7's spirit: lore is not altered behind the author's back). The offer is a line in the character editor; it disappears once taken or once a bound book has been deleted. No setting and no reimport.

### D-0017 · Preset framing and post-history follow SillyTavern's override rules · Implementation (I-D1, R10)
- **Chosen:** the preset's Main Prompt and Post-History Instructions are sent; a card's own system prompt / PHI replaces them as SillyTavern's defaults do (`prefer_character_*` on unless the file says otherwise; `forbid_overrides` respected; `{{original}}` expanded). This is "respecting override behaviour" in R10, read as SillyTavern's behaviour because the presets come from there.
- **Hearth keeps its orchestration:** with no preset text, Hearth's framing is used (SillyTavern would send nothing). The PHI stays after the transcript, as before, wherever the list puts it. Flagged: if the author wants an empty Main in an imported preset to mean "no framing", that is a one-line change in `mainOf`.
- **No new setting:** the override switches are read from the imported file; a preset made in Hearth has none, so the card's own text wins, as it always has.
- **Deferred:** the visual redesign (Phase 6). Its direction: ornate immersive fantasy, elven tavern plus Art Deco, not a minimal dashboard.

---

## Rejected — do not re-propose

### D-0101 · Per-conversation mode · Rejected
The audit's B3 proposed letting each chat carry its own mode. **Rejected:** modes are global (D-0001). Cross-mode navigation is handled by the transition, not by changing the mode model.

### D-0102 · A new character membership / approval workflow · Rejected
- **What was proposed:** an audit proposal (rev 2 §6.6, "recruit library characters") for a separate world-membership registry, populated from the library and approved by the user.
- **Why rejected:**
  - It duplicated the running cast.
  - It would pull unrelated library characters into stories.
  - It added an administrative burden.
- **Instead:** D-0002, D-0006.

### D-0103 · Retiring objectives on scene change or a new day · Rejected
Intentions have horizons. A scene change never retires a significant objective. At most an *immediate* intention may be proposed for retirement.

### D-0104 · "Mention = address" for speaker selection · Rejected
Naming someone is not speaking to them. Speaker selection should read who is addressed (contextual selection, Phase 4).

### D-0105 · Merging auto-lore into the Steward to save calls · Rejected
They are different products: prose for recall versus typed state. They stay distinct.

### D-0106 · Restricting narrator knowledge · Rejected
The narrator keeps what it needs to orchestrate. Spoiler-free presentation is for the user only.

### D-0107 · Witness fallback to "everyone present" · Rejected
When the record can't say who saw something, the answer is "unknown", never "everyone present".

### D-0108 · Apocrypha as a repository of character beliefs · Rejected
Apocrypha is authorial guidance (the plan). Authorial intent, objective world state and individual knowledge are kept apart.

### D-0109 · Name-only matching of story people to library cards · Rejected (R3)
It was built on `wip/world-cast` as the last fallback in `cardOf`. It must be removed (D-0005).

---

## Open questions

Only those not settled by R1–R12. Do not re-ask settled ones.

- **Q-1:** Exactly how reselecting a swipe restores effects: re-activating undone rows, or keeping per-swipe derived state. This is a design choice inside D-0008, for the Phase 2/4 review.
- **Q-2 (answered, I-D5):** soft delete keeps references, so restore brings back a book's links and a script's preset binding; delete-for-good drops a book's links. No extra mechanism needed.

### D-0018 · A swipe parks its take; a card is offered, never assumed · Implementation (Phase 2: I-D7, I-W4, Q-1)

- **Per-take rows.** `npcs` and `chronicle` gain `swipe` (the take that made them) and `parked`. Swiping away parks the current take's Steward/narrator/Offstage rows (chronicle rows are also `undone_at`); choosing that take again un-parks them and skips the re-read. Considered: re-reading on reselect (costs a model call and can disagree with what the user already saw; R6 rules out rediscovery as the mechanism). Limit: news, threats and the Offstage day are re-derived, not restored.
- **No name-only card links.** Superseded in part by D-0019: the scene-card "Their card?" suggestion (build 197) was withdrawn by the author.
- **Edits take nobody back** (R6). Swipes and deletions still do.

### D-0019 · Card identity is worked out from the story's evidence · Implementation (A3, author's ruling of 17 Dec 2026)

- `src/identity.ts` (pure) decides; `resolveIdentity` in `index.ts` gathers the evidence and runs when the Steward or the narrator brings someone in, and again when `cardOf` meets an unlinked person (so evidence that arrives later counts). No model call.
- A same-named card is only a candidate. **Decisive:** the card is bound to a lorebook that this chat or a card in the room is also bound to. **Otherwise two of:** a room card or the persona names them; the card names someone in the room; lore bound to the story names them; the story's brief and the card share two distinctive words (titles and the name excluded); an earlier chat shared with a room card (R3: never enough alone).
- Two qualifying cards are a conflict: nobody is linked; the story's brief is used. **Not surfaced to the user yet:** nothing currently makes such a conflict consequential enough to ask (I-D16).
- Manual linking lives in the character editor ("In stories"): linked people with "Not them", and a picker of unlinked people, same names first. "Not them" stores `character_id = ''`, which the resolver never overrides. Considered and rejected: a scene-card suggestion (a recurring chore during play).

### D-0020 · Files go to a bin folder, recorded in one table · Implementation (I-D15, R9)

- Rows that people make (Apocrypha books, tracks, sheets) use `deleted_at` like the other bin tables. A sheet is binned by `owner_id`; making a new one for the same owner replaces the binned one.
- Files (wallpapers, avatar packs, own emblems) are moved, not copied, to `uploads/.bin/<id>-<name>` and recorded in `binned_files (kind, name, label, meta)`, so the bin, undo and purge treat them like rows and a backup carries them. Considered: a JSON index beside the folder (a second registry outside the database).

### D-0021 · The census reads background material once, by fingerprint · Implementation (D-0006, A4)

The Steward's turn ends with a census: room cards, persona, linked lore, the current Apocrypha scene and relation lines naming unknown people are fingerprinted (`chats.census`, level 7), and only changed sources (at most 4 per turn) go to the Steward's model. A person is added to the running cast as heard-of (`seen 0`, `source` = the material's kind) only if the quoted evidence is in the source and names them, and they are not already known. No user step; identity then resolves as D-0019. The leading `PERSON |` label is optional because the live model dropped it; the quote check is the guard. The tabletop narrator lists met and heard-of people separately so census people never push out met ones.

### D-0022 · Kinship is reconciled against the user's material; identity ties stay quiet · Implementation (D-0007, R5, I-D16)

Every write of a cast description (the Steward's people and the narrator's `[[npc:]]` marks) goes through `reconcileBrief`. It checks only kinship words, the facts readings get wrong in ways that matter and that can be checked without a model call. If sentences in the cards, persona, linked lore or Apocrypha scene that name the person carry kinship, a description they contradict never stands, and with no fitting description the source's own sentence is used. With no evidence, the description already held is kept against a contradiction, and a reading that leaves kinship out is not a contradiction. Model-made relation lines are not evidence. No question to the author. **I-D16:** an identity tie leaves the person unlinked with the story's own description; under §5b that state is acceptable, so no prompt is built. This is flagged as a judgment, not a ruling.

### D-0023 · Story's world facts come from the Steward, into the table's records · Implementation (R1, I-W12)

The audit suggested teaching the narrator's world marks in Story too. That was not done: in Story the Steward already records people, time, events and factions, so a second producer would duplicate them. Instead the Steward, only in Story mode, also reports PLACE (where the scene is now) and STANDING (a known faction, + or −). These go into the same `chats.location` and `standing` chronicle records that the table's `[[scene:]]` and `[[standing:]]` marks write. Standing is tied to its message, so a swipe takes it back. A place, like the table's, stays until the next one, and ambience follows it through `dressTheScene` when `scene_follows` is on. The world brief now carries "Where the scene is" in Story (the table's block already said it) and faction standing in both modes; before this, standing was in no prompt at all. Mechanics stay at the table, and the Story card shows the value read-only, with the +/− buttons kept table-only.

### D-0024 · Witnesses are the named; aims carry horizons ended only by the judge · Implementation (R8, D-0103, I-W7, I-W10)

**Witnesses.** `witnessScene` grants "saw" only to the people an event names (the Steward's "With …") and to whoever did it. Others present are unknown, not witnesses. There is no "may have noticed" record: under R8 that is not knowing.

**Horizons.** A scene take's AIM now carries soon, promise, goal or lifelong, in `data.horizon`, and old answers read as goal. No sweep was added. The Offstage's existing goal judge (`castWantsOf`) remains the only thing that ends an aim. It is shown each aim's horizon, with a rule saying how each ends: soon lapses once its moment has clearly passed, and lifelong only on plain evidence, needing a given reason in code. The audit's suggestion to propose retirement to the user was not taken: under §5b an aim that lapses through the judge needs no question, and it can be put back from the ledger as before.

### D-0025 · Notes record their takes; setting aside is switching off with a reason · Implementation (D-0009, R7, I-AL1)

Each auto-lore note keeps `from`, the takes it was written from as `messageId@swipe`. When one of those takes is swiped away or regenerated, or its message is deleted, the note is set aside: switched off, with `superseded` giving the reason. Because it is switched off, every existing filter excludes it without new code: activation, recaps and the census. When its take is chosen again it comes back, but only if none of its other takes is still gone, and nothing is duplicated. A note the user had switched off is never marked, so it stays theirs. Edits supersede nothing, because a prose note can't be checked cheaply against a typo fix (R6). A note with no provenance (curated, imported, or older than this change) is never touched. Branches copy messages under new ids, so a branch's swipes can't reach the original's notes.

### D-0026 · Regex per background reader, chosen on the script · Implementation (A11, R10)

Before this, the background readers (Steward, Offstage, scene reactions, auto-lore) applied no regex, only `storyOnly`. Each script now carries `systems`, empty by default, and a reader applies only the scripts that name it (`readAs` → `applyForSystem`), by placement and depth. Prompt, display and reader scripts stay distinct: a "sent" script never reaches a reader unless it is chosen for one. A script with neither shown nor sent but with a reader is just that. It is not read as SillyTavern's "rewrite" (both), a case the browser check caught. A Hearth export carries `systems`; SillyTavern ignores it. The choice is a fold in the spell editor's Targets pane, closed unless in use. Not a setting, and not on any frequently used view.

### D-0027 · Who is spoken to is read from the telling's address cues · Implementation (audit §2.4, D-0104)

In "named" turn order, after a vocative (`addressed`), `turnedTo` now looks for cues in the narration (quotes blanked) that mean speaking to someone: asked/told/answered X, said/whispered/murmured/turned/leaned (close) to X, eyes/gaze on X. The first cue wins; after that comes the first name mentioned, as before. Gaze verbs that are not address (glances at, looks at) are deliberately left out, consistent with D-0104 ("mention ≠ address"). This is deterministic, with no model call. Interruptions and choosing silence are not attempted.

### D-0028 · Every background model is choosable and inherits; one read-only overview · Implementation (A11, R10)

The Steward and the Offstage already had their own provider and model, inheriting in the order Offstage → Steward → storyteller. Scene reactions now have their own too (`takes_*`, inheriting from the Offstage, whose model they used silently before), and so do auto-lore notes (`notes_*`, inheriting from the storyteller). The new pickers sit where each system is already set: reactions beside the Offstage's in Living World, notes in the Archives' "How lore fires". Connection gains a read-only fold, "Which model does what", served by `GET /api/model-overview` from the same functions the systems call, so it cannot drift. It has no controls, so there is no second place to set a model. The route was first written as `/models` and shadowed the provider model list. The inventory check caught this, and a test now pins both routes.

### D-0029 · Optional preset markers place Hearth's world, table and scene; the default placement stays · Implementation (A11)

A preset may carry three new markers: `hearthWorld` (Story World), `hearthTable` (who is playing) and `hearthScene` (the planned scene). Where one is in the block list, switched on and before the history, the section is written there and `/inspect` labels it "… (where the preset put it)". Otherwise the section goes where it always went, after the transcript. So SillyTavern presets and existing presets behave exactly as before, and nothing is added to `DEFAULT_BLOCKS`. They are added from "Add a block", which now offers "Your own text" plus a "Place for …" row for each missing marker, inserted before Chat History. They are removed like any block. **The marker names are a suggestion for the author to confirm**: design-intent lists them as unsettled Phase 4 design.

### D-0030 · What a shared table hears: three host switches per table; each guest plays with their own controls · Implementation (A12, R11)

The ruling asks that music, ambience and paid voice be host-configurable independently, and that each listener keep individual playback controls. The switches sit per table (`shares.sharing`), beside "Take it in turns", because a host decides them for a particular group, not for every table. **The defaults are a judgment, flagged for the author:** ambience is on, since it is synthesised in each guest's browser from a name, costs nothing and reveals nothing; music is off (the host's own files, on the host's connection); voice is off (paid, on the host's key). Guests do not play in lockstep with the host: each guest's ♪ plays the shared playlist on their own play, skip and volume, and switches the ambience off for themselves alone. Nothing starts before the guest presses something. Voice is ▶ on a reply, never automatic, so a guest's cost to the host is a press per line. The guest routes take a message id and a line number, never text, so the host's key cannot be used as a general speech service, and a cached line is reused across guests. Rejected: a server-held "now playing" in sync with the host. It would make the host's skip everyone's skip, against the ruling's per-listener controls, and would need a new shared playback state.

### D-0031 · Knowledge has a place through the existing records; presence only on evidence · Implementation (A15, I-W13)

No new table or registry. The `knows` record already carried holder, how (`saw`, `found`, `told` with `from` and drift), day and doers, and a place for unnamed holders (`at`), and `gossipDay` already spread by place and by letter. Two things kept it from working. `isRole` knew six stock words, so the Offstage's own descriptions were taken as named people with no place. And the scene's place (`chats.location`, D-0023) was never anyone's place. The fix is `placeFinder`, which gives a person's own recorded place, else the scene's place only on evidence of presence: the Steward's fresh reading, or speaking in the scene. Membership, an unknown place and being mentioned are not evidence (the author's check: "Has anyone heard from Jaime?" at the inn leaves his place unknown). A named witness or trace-finder must be known to be where the act happened when that place is known. The Offstage's fallback rule for who is onstage no longer takes a mention over a record placing someone elsewhere. The ruling's five ways of knowing map onto the existing three: witnessed is `saw`, inferred is `found` from a trace, communicated and rumoured are `told`, with drift. **Overheard is not distinguished from `told`**; it was not added, since nothing yet needs it.


### D-0032 · A background run's spend is kept on its run row · Implementation (A15 item 7)

The existing accounting is a reply's own stats (`messages.tokens`, `read_tokens`) from the provider's `usage` chunk. The Offstage and the Steward already keep a row per run, listed where a person looks at them. So the run row gains the same two numbers, and no total, dashboard or setting was added. The count is an `AsyncLocalStorage` meter around a run: every model call under it adds the usage it reported, so a call added later is counted without having to remember to. A run started from inside another one (the death stir a Steward reading fires) has its own meter and its own row.

### D-0033 · Gossip weighs whom a telling touches, and words it as the teller said it · Implementation (I-W16)

Loyalty and spite already decided whether someone would pass something on, but only toward those who did it. They now run to everyone it touches: doers, whom it blames, whom it names (`about`, from the same name matching the brief uses). The player-first order of the scene brief plays no part. Bond scores are not retuned: a score counts the readings that moved it, and one vow is a single +5, so a protective 54 would not reach the loyalty threshold. The written bond reaches the existing wording call (`retell`) instead, with the score, for each person touched and for the listener. That call now writes what the teller actually said, which may be nothing (SILENT), and never what the listener reads into it, so a raised eyebrow belongs to whoever raises it on their own telling. An unnamed listener's trust is unknown, not low. Who told the teller (`via`) rides along for the wording, so his "I" is not repeated as the next teller's; it is not stored. No new model calls, settings, tables or schema. The written bond explains *how* he tells it, never *what*: words found only in his feelings are refused deterministically (`privateWords`), since marking them private in the prompt still leaked one telling in four. A refused telling stands in the words he knew. A common word can be refused needlessly; the cost is flavour, not truth.

### D-0034 · Carefulness and Discretion: two settings per character, per story or on the card · Implementation (I-W16, I-W17)

Carefulness already existed under the name `discretion` (how cautiously someone pursues a plan; a trace's odds). It keeps its choices, default and effect; its existing story-scoped `trait` entries are read as before. The new setting, how freely someone shares what they know, is called Discretion in the interface and `candour` in code, so the two never meet in one name. Both resolve the same way: this story's own value, else the card's (`characters.carefulness`, `characters.candour`, schema 10), else the default (ordinary; follow characterization). Story values are `trait` entries, Discretion's marked in `object` beside the existing person marks, so no new table. Follow characterization adds nothing to any prompt: the card's portrayal decides. An override is said once, in the Story World block, for people present (unnamed locals of the scene's place included), and in the teller's stance for gossip, where it also moves the odds of passing something on, never past loyalty. What they share still turns on loyalty, trust and the moment. Gossip's wording no longer sees a bond's words, only broad cues; a refused wording is SILENT. One read route (`GET …/offstage/traits`) beside the existing write (`POST …/offstage/trait`, extended). Unnamed locals are keyed by how they are called ("a washerwoman"), so every washerwoman in a story shares one setting.


### D-0035 · The narrator's turn in a group story; who a player's message calls on · Implementation (A16, I-W18, I-W19)

**Who answers.** `nextSpeaker` reads the player's latest message first, in every turn order, in Story (not at the table, where the narrator is a card of its own). `whoIsCalled`: a card spoken to (`addressed`, now also on speech written outside \*told\* marks with no quotes) or told as spoken to (`turnedTo`, which now counts "looks to") answers; someone with no card answers through the narrator: a running-cast person by name, a form of address or role ("goodwife", "asks the gate captain"; a fixed list of role words, plus words of the running cast's own descriptions), or a pronoun for someone the message itself brings in ("*A Tyrell outrider arrives… asks him*"). A word that fits a card's name or description is that card's, never the narrator's. Kinship and courtesy ("brother", "ser", "my lady") decide nothing. A question naming nobody and put to no one in particular ("does anyone…" is open) goes to whoever answered last, card or narrator (`putToWhoeverSpoke`). Anything else is the turn order's. Considered: reading who is addressed with a model call (rejected: a call per turn for what the words already say), and inferring the speaker from a reply's `Name:` prefix (rejected by the author: the Melda reply opened with Arys's name).

**The narrator's turn.** `TELLER`: no card, saved as `name = "The narrator"`, `character_id = NULL`, the name the Steward, the Offstage, the export and the call's voices already give a reply with no one behind it, so every transcript reads it the same. No schema change. The prompt: Hearth's narrator framing (`tellerFraming`) unless the preset brings its own, and every card listed as someone not to be written for. Swipe and Continue keep it. Quietest counts only `character_id`, so it counts for nobody. The page draws it as "The narrator" with no face, and reads it in the narrator's voice throughout (`data-teller`; at a table, `tableReply`). Not the Gamekeeper card: that would be borrowing a card.

**Presence.** The Offstage's scene takes (`sceneTakes`) now ask only those present on D-0031's evidence (`presentOnEvidence`: their own place, the Steward's fresh reading, or speaking in the scene). Having no place on record had put both knights at Melda's bar to react to her news. The prompt's "Also in the scene" and the turn order's in-scene filter still use `inScene`, where no place on record is here: changing it starves a silent travelling companion of every turn, and needs its own ruling (I-W20).

**Reply length.** Streams now report why they stopped (`providers.ts`, all three wire formats; before, only unstreamed replies did), and the reply route sends the existing warning on `length`/`max_tokens`.

### D-0036 · Presence at reply time: the established scene read forward · Implementation (A17, I-W20)

**What.** `presentAtReply(chat, entries, replacing)` reads the story forward, from evidence only, and gives one answer for both of the reply's lists: the prompt's "Also in the scene" (`assemble`) and the turn order's who-is-here (`nextSpeaker`, and the named order's "reachable"). Nothing is new in storage: the evidence is what Hearth already keeps.
- A card's own reply puts them in the scene; they stay, silent, until something changes.
- The Steward's location entries, applied at the message each was read from, against the player's own place (else `chats.location`).
- The Offstage's latest presence reading, applied at its message even when that is no longer the latest. It now keeps what the model itself said (`said`), apart from the record's unknown-is-here filling.
- The player's own messages change it at once (`sceneChange`): a departure ("I leave Arys downstairs", "without Jaime", "Arys heads off") removes; looking at someone, "with X" or "X joins" adds; her own move carries the companions only on "we", "together", "the party" and the like, and otherwise carries nobody. A move is hers only when its subject is: "I rise as he comes in" is someone else arriving.
- Membership and having no place on record establish nothing. When the established scene holds no card at all, an open line is the narrator's (A16's teller), outside the tabletop.

**Why not the alternatives.** Keeping `inScene`'s fallback put both knights in Melda's taproom on no evidence. Requiring a fresh Steward reading (D-0031's rule) would drop a silent companion at every reply, because the reading is always one message behind when a reply is built. A model call per reply to read presence was not needed: the player's latest message is the only thing newer than the record, and its changes are explicit.

**Scope.** Only the two lists. `inScene` itself, used by knowledge, gossip and the Offstage's own cast, is unchanged; scene takes keep D-0031's `presentOnEvidence`. The prompt's second heading now reads "Elsewhere now, or not known to be here", so it does not assert an absence that membership cannot establish.

### D-0037 · One tri-state presence for every system · Implementation (A17 rulings of 20 Dec, I-W23)

**What.** `presenceOf(chat, entries, replacing)` (`src/index.ts`) is the single forward walk and answers `here | away | unknown` per person. `presentAtReply` is now a wrapper over it, and `inScene` is `presenceOf === "here"`, so recall, the status block, candour, gossip, drives, witnessing and knowledge spread, Offstage goals and plots, scene takes and the Steward's roster all read the same state. Order, last wins: muted member → away; then per message the player's `sceneChange`, a card's own reply (by `character_id`, name only when there is none), the Offstage's reading at its message; then Steward entries at theirs.
- **Steward precedence.** Steward location entries (matched with `sameSpot`: same place *and* the same named spot) and its new `WHO` lines (`presence` chronicle entries `{here, away, unsure, complete}`, private) mark that person "quoted"; the Offstage's reading does not override them until the story itself changes them. `unsure` returns a person to unknown. A person absent from a partial set keeps their state; `complete` records that the Steward was asked about all of them. WHO rides in the existing Steward call: no new model call.
- **Eligibility, not redefinition.** The Offstage moves only people confirmed elsewhere; unknown members are not moved, nor treated as here. Scene takes still require D-0031 evidence on top of "here".
- **Message reading reduced:** a move is hers only with "I/we/her name" as subject; collective movement needs "we/together/the party"; leaves and joins need explicit verbs; possessives, letters, calls and "without X noticing" establish nothing.
- **Tabletop.** The founding card (`narratorCardOf`) is the narrator: its replies establish no presence, it is not asked about by the Steward, and it answers when no card is present or the line is for someone with no card (A16's teller, at the table). `whoIsCalled` and continuity run in both modes.

**Why not the alternatives.** Keeping several readings let a prompt show a person's aims under "the people in the scene" while saying she was not known to be here. A binary reading forces the Steward to guess. A separate model call for presence was not needed. A broader English parser was rejected by the author (precision over coverage).

### D-0038 · Aims kept from the story by the Steward, in the Offstage's ledger · Implementation (A18, I-W24)

**What.** The Steward's existing call asks for `AIM` lines (`src/steward.ts`): `achieved`/`dropped` against a numbered list of the aims held now, and `new` for one of the chat's own characters wherever they are. Each needs a quote, at most two per reading, one change per aim, one new aim per person. They are written as ordinary `agenda` entries (source `steward`, tied to the quoted message), the same entries the Offstage, its daily cast reading and scene takes write and read (`agendasOf`).
- **One ledger, guarded at write:** a change is written only if the aim is still active as the ledger stands now (with what this reading wrote); a new aim only if its holder has no `alike` aim. `alike` now counts three-letter words of weight ("man") and skips function words; a paraphrased aim ("… answers to" / "… serves") was written twice by the Steward and scene takes.
- **Reconciliation** is the existing path: a re-read replaces the Steward's own entries for those messages; an edit, swipe or delete undoes every entry tied to the changed message (`forgetSteward`), so an aim it ended is active again. At a locked table (`tabletop_edits` off) the words, and so the aims, stay.
- **Played aims:** `worldBrief` receives the speaking card; its active aims join the drives block wherever it is, under "What drives X, who is speaking now". Presence and knowledge are untouched. The storyteller, and at the table the founding card replying as narrator, bring none.
- **The founding card at the table** is now in the shared reading like any character, but only on evidence of the character itself (joined, placed by the Steward, asked about with narrating set apart); its own replies still establish nothing. When it is here, its aims are played; when it narrates, they are not.
- **Daily cast reading:** besides its last ten messages and the recap, it is given the story's recorded events (Steward, narrator, user; not Offstage plans) since the previous day that fall outside those ten, the latest twelve.

**Why not the alternatives.** Running the daily reading without the Offstage would be a new model call on a new cadence; the Steward already reads every passage and sees every aim. Raising the ten-message window would cost context on every run and still miss long days. Excluding the founder permanently left its own ambitions unplayed even when the story had it in the room.

**Questions.** A question stays with whoever answered last when it continues the exchange: asked aloud, or a bare line when the player's previous message was put to them. An action that puts it to the room ("She looks around the campfire", "to no one in particular") makes it open, for the turn order among those present.

### D-0039 · The scene's place goes with the words that set it · Implementation (I-D6)

**What.** The Steward's PLACE and the table's `[[scene:]]` now go through `placeFrom`: `chats.location` as before, plus a private `place` chronicle entry tied to the message (the narrator's tied by `tieNarration`), holding the place it replaced. `forgetSteward` collects those entries before taking the words back and `settlePlace` then restores the latest place still standing, else what the first one replaced — only if the location is still the one taken back, so a place set by hand since stays. Choosing a parked take again (`unparkTake`) brings its place back when it is the latest standing (`placeReturned`). No schema change: `place` is a chronicle kind.

**Why not the alternatives.** Deriving the location from the chronicle on every read would change every consumer of `chats.location` and lose hand-set places that have no entry; storing a history column would be a schema change for the same effect.

### D-0040 · Why a Steward reading ended is recorded, and thinking is not an answer · Implementation (I-W25)

**What.** `steward_runs.diagnostics` (schema level 11) holds the finish reason, output source (answer / the final lines of its thinking / thinking only / none), room, tokens, thinking and prompt tokens. Content is the answer; when cut off, its last (half) line is dropped. Thinking stands in only if the reading *finished* and its thinking ends in whole lines each of the answer's form (`completedAnswer`) — otherwise it is stored marked `[thinking, not an answer]` and nothing in it is believed. The room is the author's `steward_max_tokens` if set, else a per-provider/model entry in `THINKING_ROOM` (only NanoGPT GLM 5.3: 8192), else the usual. Automatic retries back off (wait × 2 per failure) and after 3 failures in a row the stretch is set aside with a logged run; "Read now" is unaffected.

**Adaptive room (author's ruling, 20 Dec), preferred over growing `THINKING_ROOM`.** `roomAfterThinkingOut`: if this chat's latest reading (set-aside rows excluded) with the same model finished `length` with source "thinking only", the next try has twice that room, up to 8192 (`STEWARD_ROOM_CAP`); otherwise nothing extra. Bounded by `answerRoom` (Context size); a provider refusing so much is an ordinary failure, and the next try returns to the usual room. No extra call is made: the larger room goes only to the next scheduled or pressed reading. The one existing list entry stays (it saves GLM 5.3's first failure); no more are added. **Learned and kept (author's ruling, 20 Dec):** a reading that succeeds (no problem) on more than the usual room records that room for its provider+model in the setting `steward_room_learned` (JSON, no control), so later readings in any chat, across sessions, start there, capped at 8192. Another model or provider has its own entry or none; the thinking-out escalation also requires the same provider (recorded in diagnostics). Never learned from a failure, the usual room, or the author's `steward_max_tokens`, which still overrides; the Context size still bounds it. It only grows; no call is made to find it.

**Set aside is not dropped (author's condition, 20 Dec).** The set-aside run stores the stretch's bounds (`aside_from`, `aside_to`) in its diagnostics. Until it is read, `stewardHealth.aside` counts its messages and the Story World panel's existing health line says so, with the existing Read now button, even after later readings succeed. Read now reads outstanding stretches first, oldest first, then what is new, and marks each `recovered` only when read without a problem; a failure leaves it outstanding. A swipe or edit that sends the Steward back before the stretch reads those messages as new anyway. Reading an old stretch after later ones is out of order for the clock; its entries are still tied to their messages.

**Why not the alternatives.** A higher ceiling for every model would pay for runaway thinking everywhere; a reasoning-off parameter does not exist for this model on NanoGPT (audited live, refused); reading drafted lines out of cut-off thinking keeps lines the model had not settled on; a second "answer now" call adds a model call (refused by the author). `steward_max_tokens` has no control (§5b); it exists for a model that is not listed.

### D-0041 · The Offstage's readers follow the Steward's output rules · Implementation (A15 P4-16; author's ruling A of 20 Dec)

**What.** `askOffstage`, shared by every Offstage-family reader (a person's day, the cast's wants, the stir, the ripple, retelling, gossip, scene takes, who is here, the census), now:
- **asks once.** The immediate second asking at twice the room is gone. A reading cut off with nothing written (its room spent thinking, shown or hidden) records its room for that provider+model (`room_thinking_out`, settings); the *next* reading of that provider+model has twice it, to 8192. A reading that answers on more than the usual room teaches the shared learned room (`steward_room_learned`, D-0040) and clears the pending one. The Context size still bounds it; `steward_max_tokens` is the Steward's alone.
- **never turns unfinished reasoning into world events.** Its answer is what it wrote, less a half line if cut off. Its thinking stands in only if the reading finished and ends in whole `KEY | …` lines (`finalLines`, shared with the Steward's `completedAnswer`) that the caller can use. `whoIsHere`, which streamed on its own and read the whole thinking, now goes through it (temperature 0); no answer there falls back to the rule.
- **records how each reading ended:** `offstage_runs.diagnostics` (schema 12) holds acted, chose-nothing and unread counts, tokens, and per call the reader, finish reason, output source, room and thinking tokens (`metered` collects them).
- **tells a failure from a choice.** `CHOOSE | nothing` is a quiet day; an unreadable answer is `unread`, said in the run's note when others did act ("N could not be read, and go again next time: …") and as the error when nobody could. A failed person's reading writes nothing, so `lastActed` and the day's count are untouched and they come first again. A failed ripple no longer marks its plots traced, the cast's wants and scene takes return before marking anything, and the stir reads a plain NONE as nothing new rather than a failure.

**Why not the alternatives.** Keeping the immediate retry doubles the cost of every failing person, the thing the author ruled out. A per-reader allowance would learn the same model's needs nine times over. A separate setting key for the Offstage's learned room would split one fact about a model in two.

### D-0042 · One timescale standard for every writer of the shared agenda · Implementation (A15 I-W14 / P4-14 × A18 P4-20; author's ruling B of 20 Dec)

**What.** The existing `agenda` entries and `data.horizon` (D-0024) stay the one store. `src/horizon.ts` now holds the shared standard: `HORIZON_PICK` (soon, promise, goal, lifelong, as each writer is asked), `LIFELONG_RULE` (a lifelong aim ends only on something that changes the person; frustration, doubt, a setback, reluctance, a delay keep it; when it does change, end it with why and give the new one) and `mayEnd(horizon, change, reason, quoted)` (only lifelong is held to more: any end needs a reason of three or more words; giving it up needs one, and a quote, without a for-now marker). Every writer uses them, in its existing call:
- **The Steward:** shown each aim's horizon, `HORIZON_RULE` and the standard; `AIM | new | n | what | horizon | why | "quote"` and `AIM | achieved/dropped | n | why | "quote"` (older forms still read); a lifelong end failing `mayEnd` is set aside with its reason in the log; new aims are written with their horizon (default goal).
- **The cast's wants and the stir:** `GOAL | who | what | horizon | why` (`stirGoals` reads both forms); the judge's lifelong check is `mayEnd` instead of "any reason".
- **A person's day:** sees each goal's horizon and the rule; `GOAL | what | horizon | why`; `ABANDON` of a lifelong aim without a lasting reason becomes a quiet day; `DONE` of one needs how.
- **Scene takes** already gave a horizon; unchanged.
- **The storyteller:** "X's lifelong aim", "X's promise", "X's aim for now", "X's aim".

Rollback and reconciliation are unchanged: every entry is still tied to its message (`forgetSteward`). **Either order (found in the live acceptance run, 20 Dec):** models also write the horizon before the aim (`GOAL | goal | to steady the household's affairs | …` stored an aim called "goal"); `aimFields` reads both orders in all three parsers, and a bare horizon word is never the aim.

**Why not the alternatives.** A model-judged "is this lasting?" would add a call. A second ledger for ambitions would compete with the first. Requiring a quote alone (D-0038) let a line of frustration end a lifelong aim. The for-now words err toward keeping an aim, which is A15's direction (insufficient evidence keeps the aim).


### D-0043 · Gossip interprets: conclusions may be invented, observations may not · Implementation (gossip refinement folded into Phase 4; author's ruling of 20 Dec)
**Context.** The retelling forbade everything that makes talk entertaining: "say only what is in what they knew", "still the same event underneath", one knowing at a time, unnamed tellers with no voice, and misinformation as a die picking someone to blame. A live day produced only garbles (a stable boy's distortion-42 version of the stairwell, blame moved to Arys at random).
**Decision.** In the same `retell` call, with no new call, setting or subsystem:
- Each teller is shown up to three other things they themselves hold ("also on their mind"): the same servant at the same place, a named person wherever they are. They may join things up.
- Rules: every happening said must come from what they knew or have on their mind; a conclusion, suspicion, embellishment or meaning is theirs to invent. Someone with a reason may knowingly twist it and need not believe it. Most talk stays ordinary; scandal, comedy and absurdity only where the material invites it, as plausible misunderstandings, not scrambled details.
- Each line says `passed`, `guessed` or `invented`, kept on the knowing as `telling`. The holder is told a guess is a guess; only the narrator is told a lie is one. All three stay hearsay: a `knows` entry, never an event or a status.
- Misinformation: `gossipDay` still decides *whether* by the slider's rate, but offers up to five plausible acquaintances (`suspects`, not kept) instead of drawing one; the retelling lays it at one of them or at nobody's door. A name not offered is never blamed. With no retelling, nobody is blamed.
- Unnamed tellers get a manner (`mannerOf`): plain (most), careful, a storyteller, prim, sharp-tongued, loyal to the house, doubtful, anxious; fixed by description and place, not a die.
- Unchanged: the sliders, `privateWords` (now also allowing the words of what is on their mind, which the teller holds), SILENT, the old `N | text` form.

### D-0044 · Who did it, who saw it, and the running cast's presence · Implementation (Phase 4; author's rulings 1–2 of 20 Dec)
**Context.** The live run lost two links of the knowledge chain. Jaime watched Yvenna take Arys's hand from the hedge; the Steward recorded only "Jaime watches the pair", and `witnessScene` took the first name in a title as the doer, who never tells. The thin man in grey (an NPC already met) held a rumour and spoke at Oldtown's gate, but WHO lines covered members only, so he stayed unknown and his rumour never reached the storyteller.
**Decision.**
- EVENT gains two fields in the same call: `EVENT | title | who did it | who saw, heard or overheard it without taking part (or -) | quote`. The deed is recorded once with its watchers; a watching is its own event only if it matters. A telling's teller did it; the one told heard it. The event keeps `data.by` and `data.saw`; `witnessScene` uses them (the first-named rule only for older events), so a watcher holds the deed itself and may tell it. The older three- and four-field forms parse as before.
- WHO is also asked of met NPCs (`seen = 1`) whom the passages being read name, at most four (`presenceAskedFor`). Being named only puts them on the list; here still needs the story's words (A17). A reading's "complete" flag still counts members only.
- Rollback: both are Steward entries tied to their message, undone with it.

### D-0045 · Planted rumours, and talk seeded in dialogue · Implementation (Phase 4; author's ruling 3 of 20 Dec)
**Decision.** No new mechanic: one `knows` entry in the existing gossip.
- "Plant a rumour" in the sealed ledger: the claim (may be wholly invented), whom it is told to (someone in the cast, or an unnamed role at a place, default the scene's), whom it is said to come from, and whether the player's character tells it themself.
- It writes a hidden, private origin entry of the new kind `rumour` (in `KINDS` and `OFFSTAGE_KINDS`: never on the story's pages, never read as an event, status or hook) holding the true origin (the player's character, or "" for the player's unseen hand) and the claimed source; and the seed knowing, `source: told`, `from` the claimed source, `of` the origin. The claimed source is given no knowing: naming them establishes nothing.
- From there it is gossip like any other: rated, spread by ties, loyalty and discretion, retold, reinterpreted, misattributed (D-0043). The storyteller sees it only as a holder's hearsay; the true origin is shown in the ledger only, never in generation context.
- Withdraw (`/whispers/plant/:of/withdraw`) only while the seed is its only holder; once passed on it is the world's. Its spread is tied to the messages of the days it travelled, and rolls back with them.
- Seeded in dialogue: the EVENT watchers field takes an unnamed listener as they are called ("a maid"); `witnessScene` gives them the knowing at the scene's place. The event is the saying ("Yvenna tells the maid…"), with its real speaker as doer, never the claim made true.

### D-0046 · The narrator's turns read as the story's prose · Implementation (presentation only; author's ruling 5 of 20 Dec)
A neutral narrator turn (`data-teller`, I-W18) drops the face, name plate and card: its prose sits on the page between a small "Narration" label with feathered rules and a closing ◇ rule, over a feathered scrim (masked on every side, never a box) for wallpapers. Its swipe counter, controls and stamp follow the prose, dimmed until hovered or focused. CSS only (`style.css`); speaker attribution, ownership and generation unchanged. Seen at 390 px in the banner, portrait and page styles, with a long reply and a bright wallpaper.

### D-0047 · The Offstage invitation is the gate, and comes before the reply · Implementation (author's ruling of 20 Dec, Phase 5)
Due news (`kind news`, `travelling`, `due ≤ day`) used to go into the storyteller's prompt as soon as it was due; the bar by the writing line was advisory ("unanswered, it comes in as it would have"), and it was repainted only at the end of a reply and 8 s later, before the Offstage turn that queued the news had usually finished, so it tended to appear while the next reply was being written. Both are changed. `offeredNews` hands the storyteller (`offstageBrief`) and counts against a reply (`settleNews`) only news the author let in (`first`, with `accepted_at`) no later than the reply's prompt was assembled (`assembledAt`); unanswered or "Not yet", it stays offstage, is never counted as a chance missed and is never let go for being ignored; a reply that happens to tell it unasked has not brought it in. Let in mid-reply, it is the next reply's. Swipes, continues and edits keep their existing per-message accounting (forgetSteward, editedNews), and the accepted mark survives them. The page repaints the writing line with `watchNews` (10, 30, 75 s after a reply), so the invitation is up between replies. Nothing else is gated: threats keep their own setting, and gossip, aims, takes, facts and hooks reach the prompt as before. No new model call, setting or control.

### D-0048 · Which development is invited is apart from which are available · Implementation (author's ruling of 20 Dec, Phase 5)
The bar asks about one development at a time (`invitationOf`): due, not let in, not resting; of those, the one ignored the fewest rounds, then the queue's order. A reply during which it stood unanswered notes it as ignored (`noteIgnored`, once per message however often swiped). After 3 such replies it rests for 6 replies (`rest_until`, counted in the chat's replies) and the next waiting development is asked about; alone, it is simply not asked about until its rest is over. Ignoring never lets it go and never authorises it: it stays due, out of every prompt, listed in the ledger ("left unanswered; asked again later"), where Now, Skip and its count remain. Let it in authorises; Not yet defers a story day; both forget the ignoring. Skip removes it from the introduction queue only: what was done offstage stays in the ledger. No new call, setting or notice.

### D-0049 · SillyTavern macros: evaluated in assembly, variables kept per take · Implementation (author's approval of 20 Dec; I-W28)
**Context.** Conditional SillyTavern presets were sent as source: every branch, every "off" section, and directives naming them (I-W28). Upstream's macro engine is AGPL; Hearth is MIT.
**Decision.**
- An independent engine, `src/stmacro.ts`, written from observed behaviour of a pinned local SillyTavern 1.20.1 (591f1eb) and checked against 1,271 recorded answers (`stmacro.test.ts`). No upstream code.
- `src/stpreset.ts`: assembly evaluates the enabled prompts in the preset's list order on one variable store, before anything reads them, whenever any prompt uses a macro beyond `{{char}}`/`{{user}}`. Plain presets go the old way, unchanged. Blocks that evaluate to nothing are dropped as an empty block always was. Presets imported earlier benefit without reimport, since their block text was kept.
- **Deviation from upstream (approved):** upstream keeps one store per chat and every generation adds to it, so swipes and regenerates drift. Hearth stores the state each take left on that take (`messages.st_vars`, one entry per swipe; level 13) and starts a new take from the take before it in the conversation as it stands. Swipe, regenerate, continue, edit, delete and branch therefore need no rollback of their own. Assembly writes nothing: only a saved reply stores state, so `/inspect`, impersonation and failed generations change nothing. Global variables live in the settings (`st_globals`), committed with each reply, as upstream keeps them; they are not rolled back.
- `tracker_keep_st` (default all) replaces `tracker_keep` while the active preset carries SillyTavern data, in the same place in Story World with a line saying fewer is Hearth's trimming. Native presets keep `tracker_keep`.
- What the macros could not do (unknown, invalid, unsupported, malformed) is listed in the inspector by block; nothing is executed beyond the macro language (no STscript, no extensions).
**Not yet (later phases of the approved plan):** card fields still use the plain `{{char}}`/`{{user}}` substitution; the user's typed message is not macro-evaluated at send; injection depth/position and per-prompt messages without `# Name` headers.


### D-0050 · Whereabouts: unknown is neither near nor far; letters take time; home is not presence · Implementation (author's approval with amendments, 20 Dec; I-W27)
**Context.** Lord Emeric, with no location on record, heard yard gossip from a washerwoman the same day. The cause was `apart` treating an unknown place as near. The Offstage then placed him in King's Landing.
**Decision.**
- In-person telling needs both people placed at one place.
- A letter needs a route (a known place or a home), a correspondent relationship rather than rank, and story time: the Offstage travel days, else 3. It is sent, in transit, then received, and nobody reads it before it arrives.
- Home is a status field. It comes from the story, from a census quote checked against its source, or from the user, and is never presence.
- The census is refreshed only through "Build from this chat's history".
- Clues and named witnesses need grounding.
- The Offstage is told what is known, last known or unknown, and not to invent proximity.
- Old records that break these rules are flagged in the ledger, never rewritten.

**Rejected or avoided.**
- A geography simulation.
- Rank-based correspondence.
- A servant exemption for unknown places.
- An automatic census rerun.
- An expiry on last-known locations.
- A second location registry. Home reuses the status entries, and location remains the only source of current place.

### D-0051 · SillyTavern presets: recognised, not marked; card and typed macros in upstream order · Implementation (author's requirements of 20 Dec; I-W28)
**Context.** The author asked for six things:
1. a way to identify a Hearth-exported preset as SillyTavern-compatible without losing customisations;
2. variable continuity into a new chat;
3. documented rollback;
4. warnings at import and in configuration;
5. macros in card fields and typed messages;
6. prompt-manager fidelity.

**Decision (1–5).**
- Whether a preset is a SillyTavern one is **derived** (`stKind`): the kept file, or SillyTavern macros in its prompts. There is no "mark as SillyTavern" control, because the system can tell (5b).
- The one user action is attaching the original file. It adds only what the copy cannot have, and the copy's own changes win.
- One check (`stCheck`) feeds both the import result and the preset's settings.
- Card fields, the persona, the typed message and the greeting are evaluated in the order the pinned reference showed, once per take, and only where the engine is in use.

**Rejected.**
- A stored "SillyTavern" flag or toggle (user administration for something derivable).
- Rewriting a Hearth copy from the original file, which would lose the author's changes.
- Evaluating typed text for presets that do not use the engine (it would change what plain Hearth users send).
- Reproducing upstream's repeated evaluations: the format strings, the named fields, the prompt manager's dry run.

### D-0052 · A SillyTavern preset is sent in SillyTavern's layout · Implementation (author's requirement 6 of 20 Dec; I-W28)
**Context.** Hearth folded every preset into one system prompt plus user/assistant turns. A SillyTavern preset is written for its prompt manager: each prompt its own message with its role, in-chat prompts at a depth, examples and separators, names, squashing. Folded, a user-role or assistant-role prompt and an in-chat prompt lose their meaning.

**Decision.**
- The layout follows `stKind`: a SillyTavern preset (kept file or recognised) is laid out as upstream lays it out; Hearth's own presets and table presets keep Hearth's layout unchanged. No setting: the system can tell (5b).
- Upstream's layout is established by recording what the pinned SillyTavern 1.20.1 actually sends (probe `s_layout`, four variants: base, squash, names 1, names 2) and comparing message for message (`src/stlayout.fixtures.json`, `src/stlayout.test.ts`). Independent implementation, no upstream source.
- Hearth's native systems keep their places: Story World, recall and the scene line go after the transcript as before; Hearth's system text is one system message before `[Start a new Chat]`; lore and notes still splice at their depths.
- In-chat depth and preset-level settings come only from the kept original file (requirement 1's split); a Hearth copy without it is laid out by its list with no injections.
- Provider wires: system turns go as they are where the wire takes them; Anthropic gets them folded (leading ones into the system prompt, later ones as user turns, opening on a user turn).

**Deviations, recorded.** Hearth drops its "(begin the scene)" opener in this layout except on Anthropic, which needs a user turn first. The continue and impersonate nudges, World Info positions beyond before/after, and the group nudge are not yet upstream's (group: Hearth's own is kept).

### D-0053 · Continue and impersonate with a SillyTavern preset follow the file · Implementation (author, 21 Dec; I-W28)
**Context.** Hearth continued every reply by prefill and impersonated with its own instruction. A SillyTavern file has its own continue nudge, a choice of continuing by prefill, the text that joins a continuation (`continue_postfix`), and an impersonation prompt.

**Decision.** In a SillyTavern layout these follow the file, as the pinned reference sends them (probe `s_nudge`, eight variants, all matched exactly: `src/stnudge.test.ts`). The file's instruction replaces Hearth's own for impersonation, because it is the same instruction from the preset the user chose; Hearth's own presets are unchanged. `{{lastChatMessage}}` is the nudge's own substitution, as upstream (it is not a macro elsewhere).

**Not honoured, recorded.** The Claude-only `assistant_prefill` and `assistant_impersonation`: the reference's Claude path never sent a request through the recorder, so upstream's behaviour was not established; Hearth does not build it from assumption. `stCheck` names it when a file has one.

### D-0054 · World Info placed as SillyTavern places it, beside Hearth's own lore · Implementation (author, 21 Dec; I-W28)
**Context.** Hearth folded positions 2, 3, 5 and 6 into at_depth, dropped an at-depth entry's role, joined entries with blank lines, and exported only before/after/depth, losing a SillyTavern book's other fields.

**Decision.**
- One book, two layouts: with a SillyTavern preset, `placeSt` places the activated entries as the reference does (probe `s_wi`, three variants by two requests, all matched: `src/stwi.test.ts`); Hearth's own presets keep `place`. Activation is shared, so an entry is chosen once whichever layout sends it.
- An entry keeps what Hearth cannot express (`stPosition`, `role`, `st`) and exports it; a move in Hearth's editor wins over the kept position.
- No duplicate injection: the same words through two books are sent once; within a book, the author's repeats stand. Story World's own records do not enter the narrator's prompt as lore, so there is nothing to merge with.
- Activation features Hearth does not have are kept and named at import (`stUnhonoured`), not imitated.

**Deviations, recorded.** Scan depth is Hearth's own setting (upstream's is a global World Info setting, default 2); upstream's budget semantics and recursion limits are not matched; the features listed by `stUnhonoured` are not acted on.

### D-0055 · Generation-type triggers honoured; group nudge kept, not imitated · Implementation (author, 21 Dec; I-W28, I-W31)
**Decision.**
- `injection_trigger` limits a prompt to its generation types, in the list and in the chat, as recorded (probe `s_trigger`); the prompt is left out before rendering, so its macros do not run for other types.
- The group nudge is **kept, not sent** until upstream's placement is recorded (I-W31). Honouring it is compatible with Hearth's speaker selection (the speaker is chosen first; the nudge names them), so the obstacle is evidence, not design. Nothing in the file is discarded.
- Provider transformations are accepted where a wire cannot carry the request (st-compat, *Provider transformations*). They apply at the wire only; `/inspect` shows the request before them.
- Evaluating card fields and formats once per canonical take is an accepted compatibility deviation.

### D-0056 · Four pacing repairs inside the existing Offstage path · Implementation (author, 21 Dec; I-W26)
**Decision.** Pacing neutrality, not a passive world; no new calls, cooldowns, settings or subsystem.
- **Correspondence keeps its meaning.** The Offstage, the ripple trace and the three news lines say a letter or message carries what its writer put in it, in their tone; "partly wrong" news distorts talk, never a letter's words.
- **A transit fact retires on arrival.** A consequence written with news carries `data.via` (the news id). When `settleNews` marks that news arrived, a linked fact that reads as *on its way* (`factInTransit`) is marked `retired`; it leaves "True in the world now" and stays in the ledger (`overtaken`). Facts of what was done (an arrest, a decree) are never retired by arrival.
- **Aims and private takes inform; they do not demand.** The lines now allow waiting, watching, reconsidering, concealment and ordinary life; an aim held twice in other words is told once.
- **Introduction is separate from activity.** Only an act or word aimed at the player's character becomes a scene. What lands on the people with them still comes whatever the news dial (`touches`), as word. Ripple LANDS lines are unchanged: that trace exists to say how something is felt in her scene.
**Rejected here.** Cooldowns, a per-day cap on news, a pacing setting.

### D-0057 · Regex scripts run through the macro engine · Implementation (author, 22 Dec; I-W34)
**Decision.** Where the macro engine is in use for a chat, regex scripts are evaluated as upstream evaluates them (probe `s_regex`, `src/stregex.test.ts`):
- Prompt side: a find with `substituteRegex` 1 is evaluated raw, 2 with each macro's value escaped; every replacement is evaluated after `{{match}}` and `$n`; scripts run on the chat's variables before the preset's prompts, so a script's `setvar` is read by them in the same request and stored with the take; a variable a prompt sets reaches scripts on the next request.
- Display side: the page runs the same engine (`public/stmacro.js`) on copies of the chat's variables from `GET /chats/:id/spells`, a find before matching and a replacement after its match is in it (first done on the server before the match was in, build 210: wrong, I-W35). Drawing never changes variables.
**Deviations, recorded.** Upstream runs prompt-side scripts more than once per generation (an `{{incvar}}` in one advanced 1→4→5→7 over two replies); Hearth runs them once. Upstream's display scripts can set variables while drawing; Hearth's cannot (no DEUS V5 display script does). `{{random}}` in a display replacement is drawn once per refresh, not per message.
**Why.** DEUS V5's 44 macro-gated scripts were silently inert, prompt-side `{{setvar}}` text could reach the model raw, and its "macro engine off" tripwire matched every reply (author's phone, build 209).
