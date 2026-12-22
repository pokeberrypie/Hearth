# Hearth — Architecture map

*How Hearth is built, system by system: what each part is responsible for, where its authoritative state lives, who writes it and who reads it, and what happens to it when a reply is swiped, edited, deleted or branched. Written December 2026 from the source (line numbers are as of commit `76afbb6`; they drift — search for the function name). **Read this before changing a system, and update it in the same change when you alter one.** Where this document says "not traced", nobody has checked; do not treat silence as "works".*

Companion documents:
- [`design-intent.md`](design-intent.md) — what each system is *for*, and the approved rulings. Purpose lives there, mechanism lives here.
- [`decisions.md`](decisions.md) — why things are the way they are, including rejected proposals.
- [`issues.md`](issues.md) — known defects, gaps, untested scenarios and the coverage matrix.
- [`inventory-2026-12.md`](inventory-2026-12.md) — every control, setting, gesture and route (regenerate with `scripts/inventory/`).

---

## 0 · The shape of the whole

One server process holds everything. It is a [Hono](https://hono.dev) app with ~233 routes in `src/index.ts`, over one SQLite database (`hearth.db` in the data folder). There are no accounts and no other services; model providers and ElevenLabs are called directly with keys kept in the same database.

| Platform | Entry point | Database driver | Notes |
|---|---|---|---|
| Desktop, from a checkout | `src/serve.ts` (`bun run src/serve.ts`; `Hearth.bat`, `start.ps1`, `start.sh`) | `bun:sqlite` via `src/db.ts` | Port 7870 by default; the tunnel's listener is port+1 on loopback. |
| Desktop, installed | `src/desktop.ts` → `Hearth.exe` (built by `scripts/build-desktop.ts`, installer by `scripts/build-installer.ts` + `installer/hearth.iss`) | `bun:sqlite` | Frontend embedded via `embedded.generated.ts`. Single-instance: a second launch opens the browser at the first. |
| Android | `mobile/server/serve.mobile.ts` under nodejs-mobile, inside the APK built by `mobile/patch/build-apk.sh` | sql.js via `mobile/server/db.mobile.ts`, with crash recovery in `dbrecover.ts` | Same `src/` code, bundled by `mobile/build.mjs`. No cloudflared: hosting is the network listener only. |

Everything below runs in that one process. The page (`public/`) is plain JavaScript, no framework, no build step.

```mermaid
flowchart LR
  subgraph Page["public/ (the page)"]
    app[app.js<br/>chat, library, settings, table]
    sw[storyworld.js]
    call[call.js]
    music[music.js]
    av[avatar*.js]
  end
  subgraph Server["src/index.ts (Hono routes)"]
    gen[generate pipeline]
    bg[background readers:<br/>Steward · auto-lore · Offstage · scene takes]
    gate[guest gate]
  end
  db[(hearth.db)]
  prov[model providers]
  el[ElevenLabs]
  Page -- /api --> gate --> Server
  gen --> prov
  bg --> prov
  call --> el
  Server <--> db
```

### Process lifecycle
- **Start:** `openLibrary()` (`src/db.ts`) → copies the library aside if the schema level rose (§13) → `CREATE` → additive `ALTER`s → the server listens.
- **Stop:** `stopOnSignals()` (`src/hosting.ts`). SIGINT and SIGTERM exit the process. The `"exit"` listeners close the hosting socket (`stopHosting`) and the cloudflared child (`door.ts`). Before December 2026 the signals were swallowed and the process never exited; see `decisions.md` D-0003.
- **Test servers** are started only through `scripts/test-server.sh`. See CLAUDE.md.

---

## 1 · Chat core: messages, swipes, edits, deletes, branches

**Responsible for:** the transcript, which is the canonical record everything else derives from.

| | |
|---|---|
| Files | `src/index.ts` (routes at ~765–2700), `src/prompt.ts` (`stripSpeakerPrefix`, macros), `public/app.js` |
| Tables | `chats`, `messages` (`swipes` JSON + `swipe_index`; the selected swipe's text is `content`), `chat_members` |
| Entry points | `POST /chats/:id/generate` (1449), `POST /messages/:id/swipe` (1898), `PUT /messages/:id` (2009), `DELETE /messages/:id` (1064), `POST /messages/delete` (1051), `POST /messages/:id/branch` (2525), `POST /chats/:id/carry-on` (2678) |

**The selected swipe is canonical** (ruling 6). Every derived record that came from a reply carries a `message_id`, and the four transcript operations act on derived state as follows. *This is the current implementation, not the ruled target. Gaps are listed in `issues.md`.*

| Operation | What happens to derived state today |
|---|---|
| **Swipe away** (`/messages/:id/swipe`, 1904) | `forgetSteward([id])` marks undone every chronicle entry with that `message_id` and source `steward`/`narrator`/`offstage`, rewinds `steward_at`, rewinds the Offstage day, puts news that reply "brought in" back on the road, and releases threats it played. Those rows are first **parked** with their take (`swipe`, `parked`); choosing the take again un-parks them and skips the re-read (D-0018). News, threats and the Offstage day are re-derived, not restored. `chats.location` from `[[scene:]]` has no provenance and stays (I-D6). |
| **Edit** (`PUT /messages/:id`, 2024–2040) | `forgetSteward([id], true, false)` undoes only the Steward's own reading, then **targeted** undo: an entry with `evidence` goes only if its evidence was in the old text and not the new; an opening time-skip goes only if the opening clause changed; narrator marks go only if the marks changed. A typo fix therefore keeps everything (ruling 6). |
| **Delete** (1051/1064) | `forgetSteward(ids, false)` (narrator marks included), then the rows are deleted. |
| **Branch** (2525) | New chat; messages copied with **new ids** mapped by `kept: Map<old,new>`; the chronicle is copied through `forBranch(…, kept, cutoff)` so entries follow their messages; members, lorebook links and live npcs up to the cut-off are copied with their provenance (I-W3); `steward_at`/`offstage_day` are recomputed; the branch gets its own notes book. Fights are not copied. |
| **Carry on** (2678) | A fresh chat seeded with a recap. Not traced in detail. |

`tieNarration()` (8879) attaches narrator-source chronicle entries written during a generation to the saved message id, so the operations above can find them.

**Tests:** `generate`, `turns`, `editkeeps`, `deathswipe`, `swipecap`, `branchlinks`, `groupchat`, `speakers`, `namedturns`, `carryon`, `chatio`, `cutoff`, `thinking`, `dialogue`.

---

## 2 · The generation pipeline

**Responsible for:** turning the chat and everything known about it into one model request, streaming the reply, and handing the saved reply to the background readers.

```mermaid
sequenceDiagram
  participant P as Page
  participant G as /generate
  participant A as assemble()
  participant M as Model
  participant B as Background
  P->>G: send / swipe / continue
  G->>A: chat, mode, speaker
  A-->>G: messages + inspect notes
  G->>M: request (preset sampling, regex on history)
  M-->>G: stream
  G->>G: dice, checks, [[verbs]] (tabletop), extension reply hook
  G->>G: save (insert / swipe / continue) + tieNarration
  G-)B: takeNote (auto-lore)
  G-)B: stewardTurn (→ sceneTakes)
  G->>G: threat played, settleNews
  G-)B: offstageTurn (when a day has turned)
```

**`assemble()`** (`index.ts` 3203) builds the request:
1. **Parts** from the card (`buildParts`, `prompt.ts` 92):
   - `main` with no preset: the card's `system_prompt`, or Hearth's framing (`mainOf`);
   - description, personality, scenario, persona, examples;
   - lore before and after. Lore is activated from the transcript by `lore.ts` `activate`/`place`.
2. **The active preset's block list orders everything** (3311–3415). `chatHistory` is the seam: blocks before it form the system prompt, blocks after it follow the transcript. Marker blocks stand in for the parts. Custom blocks are inserted as written.
   - **Framing and post-history (I-D1):** a `main` block is `mainOf(char, persona, block.content, cardMay.main)` and the instructions after the history are `postHistoryOf(…, jailbreak.content, cardMay.jailbreak)` (`prompt.ts`). SillyTavern's rules: the preset's text; the card's own system prompt / PHI replaces it unless `cardMayOverride()` says no (`prefer_character_prompt` / `prefer_character_jailbreak` off, or `forbid_overrides` on that prompt); `{{original}}` in the card's text is what it replaced. With no preset text, the framing is Hearth's own; PHI is nothing. A switched-off block sends neither its text nor the card's. The PHI stays after the transcript wherever the list puts it. The inspector marks each with `from` (card / preset / hearth).
3. **The transcript**, with model-facing regex applied to narrator history only (`liveScripts`/`applyScripts`, ~3458), depth-positioned lore spliced in, and author's notes.
4. **After the transcript:**
   - post-history instructions (the preset's, or the card's in their place);
   - the dice brief;
   - then **one block**:
     - at the table: "The table" (sheets, party, fight, tale);
     - otherwise: Story World (`worldBrief`, which includes recall), "Who is playing" (the roster) and "Where the story is headed" (`taleBrief`, Apocrypha);
   - then "Hands off the players" and per-reply guidance.
5. **Inspect:** every section is recorded with `note(label, text)` and served by `POST /chats/:id/inspect` (3809). This is the reliable way to test prompt assembly without a model call.

**Providers:** `src/providers.ts` (request builders per wire format, streaming, reasoning effort), `src/models.ts` (local price table), the connection from settings via the `connection` helper at the top of `index.ts`. Custom OpenAI-compatible endpoints: `customendpoint.test.ts`.

**Extensions:** `src/extensions.ts`, `src/extinstall.ts`. The server half gets hooks around the prompt and the reply before it is saved (1547–1802); the client half runs in the page.

**Tests:** `prompt` (76), `promptorder`, `presetmarkers`, `planblocks`, `generate`, `inspectspeaker`, `extensions`, `extinstall`, `customendpoint`, `thinking`, `worldfit`.

---

## 3 · Library: characters, personas, cards

| | |
|---|---|
| Files | `src/cards.ts` (PNG `chara`/`ccv3` and JSON reading), `src/starter.ts`, `src/localfs.ts` + `src/backup.ts` (SillyTavern folder import), `public/guided.js`, `public/avatar*.js`, `src/avatar.ts` |
| Tables | `characters` (`world` = story / tabletop / both; `raw_card` keeps the imported JSON; `card_book_at` when the card's book came in; `voice`; `default_persona_id`), `personas` (`world`, `voice`) |
| Producers | Import (cards, ST folders, backups), the editor, guided description, the avatar maker |
| Consumers | Prompt assembly, group membership, the shelf, the Steward/Offstage (as members), voice |

- **Classification is compatibility, not mode** (ruling 1). `worldWhere()` filters lists by the global mode.
- **Round trip** (I-D4). Export is `toCard(row, book)`: the card as imported (`raw_card`) with Hearth's edited fields laid over it, so creator notes, version, other programs' `extensions` and V3 fields leave as they came, and a V3 card stays V3. Its `character_book` is the live book(s) bound to the character with scope `character` (`toCharacterBook` in `lore.ts`); a bound book since deleted means no book; never bound means the original book. Import binds the card's book (`bringInCardBook`, used by `/import/characters` and the folder import). A book left only in `raw_card` by older imports is reported as `card_book_waiting` on `GET /characters/:id` and brought in only when the user asks (`POST /characters/:id/card-book`). **Whether a card's book has come in** is `cardBookIn`: `characters.card_book_at` (set by `bringInCardBook`; level 4), or, for books bound before it was kept, a `character` link. `markCardBooksIn` (start-up) makes the second lasting, so unbinding or purging a book later neither re-offers it nor lets the original slip out on export.
- **Delete** soft-deletes into the bin (§12).

**Tests:** `cards`, `cardroundtrip`, `characteredit`, `starter`, `imports`, `guided`, `avatar`, `avatarparts`, `charges`, `ownemblems`.

---

## 4 · Presets and regex

| | |
|---|---|
| Files | `src/presets.ts` (`PRESET_FIELDS`, import of ST presets including marker blocks), `src/tablepreset.ts` (the table's own preset), `src/regex.ts` |
| Tables | `presets` (`data` JSON: sampling plus the block list), `regex_scripts` (`preset_id` binds a script to a preset) |
| Consumers | `assemble()` (block order, sampling), `withPreset` (9603), and the page (display regex) |

- **Regex**: each ST script has two switches, `promptOnly` (what the model is sent) and `markdownOnly` (what you see). Model-facing scripts apply to **narrator history only**. Background systems (Steward, Offstage, auto-lore) receive **raw text**, and no regex reaches them. Ruling 10 approves per-system configuration; Phase 4.
- `storyOnly()` (used for voice and display) keeps the text *inside* stripped tags (I-D12).
- **SillyTavern macros** (D-0049): `src/stmacro.ts` (the language), `src/stpreset.ts` (assembly's use of it). In `assembleWith`, once the enabled list `on` is settled, `renderBlocks` evaluates every block's text in list order on copies of the variables the previous take left (`baseVars` over the history, which for swipe and continue already excludes the replaced take) plus `st_globals`; the rendered blocks replace `on`, so the main and post-history prompts are rendered too. `Assembled.st` carries the resulting state and warnings; generate's `keepStVars` stores the state on the saved take (`messages.st_vars`, per swipe) and the globals in settings. Inspect returns the warnings as `compat`. Branching copies `st_vars`. Swipe/edit/branch: no rollback needed; each take carries its own state.
- **Regex scripts and macros** (D-0057): where the engine is in use (a card, preset or prompt-side script needs it), prompt-side scripts run in `assemble` after the card and before `renderBlocks`, on the same variables: a script's find goes through the engine when `substituteRegex` asks (raw, or each macro's value escaped), and every replacement after `{{match}}` and `$n` are in it. What a script sets (`setvar`) is what the preset's prompts read, and is stored with the take. Display scripts: the page runs the engine itself (`public/stmacro.js`, built from `src/stmacro.ts` by `scripts/build-stmacro.ts`; a test holds it to the build). `GET /chats/:id/spells` gives the ids of macro-using display scripts and the chat's variables and context values; the page (`spellEnv`, fetched on opening a chat, on `refreshRegex` and after each reply) evaluates each find, and each replacement after its match and `$n` are in it, on copies. Group references are `$n` of any length (DEUS uses up to `$20`). Display scripts see the reply whole; "Show tracker sheets" off hides only the sheets no script drew (I-W35). Without the engine, only `{{char}}`/`{{user}}` are filled, as before.
- **Card, persona, typed message and greeting** (D-0051):
  - `renderCard` evaluates the card's fields first, in upstream's order, whenever the preset or the card uses the engine. `char` and `me` are replaced by their evaluated copies before `buildParts`, and `renderBlocks` continues from the card's state. `{{original}}` is kept in the card's system prompt and post-history for `mainOf` and `postHistoryOf`.
  - Generate's `typedMacros` evaluates a typed message at send, stores the result and the state on the user row, but only when `engineOn` is true: the active preset's `stKind` is not "none", or a preset or card uses macros.
  - `greetingMacros` evaluates a new solo chat's greetings, with each swipe keeping its own state.
  - Carry-on copies `baseVars(all)` onto the carried message.
- **Recognition** (`stKind`, `presets.ts`): *original* means `data.st` exists; *recognised* means there is no `st` but the blocks need the engine; otherwise *none*. It is derived and never stored. Consumers: the tracker count (`fromSt`), `engineOn`, `GET /presets` (`st_kind`), and the Story World slider (`keepWhich`).
- **`stCheck`** runs the enabled blocks once on an empty store and adds the file's unhonoured settings. Its consumers are the import result (`checks`), `GET /presets/:id/compat`, and Generation › SillyTavern compatibility (`paintKept`).
- **`POST /presets/:id/original`** sets `data.st` from a matching file and leaves the blocks and sampling alone.
- **Layout** (D-0052, `src/stlayout.ts`): when the active preset's `stKind` is not "none" (and no table preset is on), `assembleWith` builds SillyTavern's message list instead of one system string. The prompts before the transcript are each their own message with their role (`headMsgs`); the card parts are sent raw through the file's format strings (`layoutSettings`), the examples as `[Example Chat]` plus `example_user`/`example_assistant` system messages, then Hearth's own system text as one system message, `[Start a new Chat]`, and the transcript (Hearth's "(begin the scene)" opener dropped; `withNames` per `names_behavior`; `send_if_empty`). In-chat prompts (`injection_position` 1, from the kept file only) are spliced at their depth by `injectAtDepth`, before Hearth's lore and notes splices. The prompts after the transcript keep their roles; the post-history goes where the list puts it. `squash` applies if the file asks. `system` is then "". Inspect returns `layout` and `messages`. Hearth's own presets, and table presets, are laid out exactly as before.
- **Continue and impersonate** (D-0053): in the layout, continue sends the message being continued after everything (the post-history included), then the file's `continue_nudge_prompt` as a system message (its `{{lastChatMessage}}` is that message); with `continue_prefill` the message goes last as Hearth's prefill and no nudge. Generate joins the stored message and its continuation with `continue_postfix` (`Assembled.continueFrom` / `continueJoin`). Impersonate drops Hearth's own instruction and sends the file's `impersonation_prompt` last, as a system message. Hearth's own presets keep Hearth's continue (a prefill, joined with nothing) and instruction.
- **Triggers** (D-0055): `triggersOf` reads `injection_trigger` from the kept file; `assembleWith` drops a prompt whose list does not include the generation type (`GENERATION`, `stpreset.ts`) before rendering.
- **World Info in the layout** (D-0054): `placeSt` (`lore.ts`) places the activated entries as upstream: each position's entries joined by a newline, lowest order first, ties later-in-the-book first; positions 2/3 wrap the author's note (`top\nnote\nbottom`), 5/6 are example blocks of their own, and at-depth entries (4) join the file's in-chat prompts and the author's note in `injectAtDepth` with their role (prompts first, then the note, then the lore, all of order 100). Hearth's own layout keeps `place` and its bracketed user turns.
- **Wires** (`providers.ts`): OpenAI-style requests take the list as is (system turns and `name`). `forAnthropic` moves the leading system turns into the system prompt, sends later ones as user turns, joins same-role neighbours and opens on a user turn; it changes nothing when there are no system turns. `forResponses` drops names.

**Tests:** `presetmarkers`, `promptorder`, `planblocks`, `regex`, `sliders`, `stmacro` (differential), `stpreset`, `stlayout`, `stnudge`, `stwi` and `sttrigger` (differential against recorded upstream requests), `sttrip` (round trips).

---

## 5 · Bookshelf: Archives (lorebooks), auto-lore, Apocrypha

| System | Files | Tables | Producer | Consumer |
|---|---|---|---|---|
| **Archives** | `src/lore.ts` (activation, placement; ST field names kept) | `lorebooks` (`entries` JSON, `world`, `deleted_at`), `lorebook_links` (scope `chat` / `character` / global) | The user; import (embedded `character_book`); `frombook.ts` makes campaigns from a book | `assemble()` via `loreInPlay` + `activate` |
| **Auto-lore** | `src/autolore.ts`; `takeNote()` (`index.ts` 7904) | Entries appended to the chat's **notes book** (a lorebook linked with scope `chat`; `ownNotesBook`) | `takeNote` after a reply, on the cadence in settings (`auto_lore_every`, `auto_lore_scope`) | Lore activation, like any entry |
| **Apocrypha** | `src/apocrypha.ts`; `taleBrief`, `locateTale` (7649) | `apocrypha` (`steering`), `chats.apocrypha` | The user; `/apocrypha/advance`, `/apocrypha/locate` | `assemble()`: the narrator sees only the current scene |

- **SillyTavern entries** (D-0054): `normaliseEntry` keeps the positions Hearth folds into at_depth (2, 3, 5, 6) as `stPosition`, the at-depth `role`, and every field Hearth does not model as `st`; `stPositionOf` drops `stPosition` once the entry is moved in Hearth. Export (`/lorebooks/:id/export`, `toCharacterBook`) writes them back. `activate` sends the same words arriving through two books once (an entry's book is its id's prefix, from `loreFor`). `stUnhonoured` names the activation features kept but not acted on (inclusion groups, timed effects, filters, extra match sources, triggers, vectors, outlets); `POST /lorebooks` returns them as `unhonoured` for the import notice.
- **Auto-lore has no provenance.** Notes do not record which messages they came from, so a swipe, edit or delete cannot supersede them (ruling 7 gap; `issues.md` I-AL1).
- **Lorebook deletion** is a `deleted_at` soft delete outside the bin, so it cannot be restored from the UI (I-D5 family; Phase 1).

**Tests:** `lore` (48), `stwi` (differential against recorded upstream requests; round trip), `autolore`, `notesbook`, `twobooks`, `frombook`, `apocrypha`, `apocryphaio`, `planblocks`, `grimoire`.

---

## 6 · Story World

Story World is several readers and one ledger. **The chronicle is the authoritative typed record** of what has happened in a chat. Everything else either writes entries into it or reads it.

```mermaid
flowchart TB
  T[transcript<br/>selected swipes] --> St[Steward<br/>steward.ts / stewardRun]
  T --> Nv["narrator [[marks]]<br/>verbs.ts / applyVerbs"]
  St --> C[(chronicle)]
  Nv --> C
  Nv --> N[(npcs = running cast)]
  Nv --> L[chats.location]
  U[user edits in Story World] --> C
  C --> Off[Offstage<br/>offstage.ts / offstageTurn]
  Off --> C
  C --> W[whispers.ts<br/>who knows what]
  C --> R[recall.ts]
  C --> WB[worldBrief → prompt]
  N --> WB
  R --> WB
  C --> SWUI[storyworld.js]
  St --> Takes[sceneTakes<br/>reactions of people present]
  Takes --> C
```

### 6.1 The chronicle — `src/chronicle.ts`
- **Table:** `chronicle`, one row per entry. Columns:
  - `kind` (`KINDS`, line 28): `event`, `time`, `set`, `status`, `bond`, `faction`, `standing`, `thread`, `scene`, `agenda`, `offstage`, `hook`, `consequence`, `threat`, `news`, `trait`, `knows`, `take`, …;
  - `source` (`user`, `scene`, `steward`, `narrator`, `offstage`);
  - `message_id`;
  - `undone_at`;
  - `data` JSON.
- **Derivations** (pure functions): `live()`; the clock (`clockOf`, with the calendar in `calendar.ts`); statuses, bonds, factions and standing, threads; `forBranch` (copy across a branch); `Sealed` (what a spoiler-free view gets).
- **Undo is a column, not a delete.** `undone_at` hides an entry; `undoEntry` sets it.
  - `POST /chronicle/:id/restore` (4814) clears it, but **no control in the page calls it** (I-R2).
  - Swipe reselection doesn't restore anything (I-D7).
- **Routes:**
  - `GET`/`POST /chats/:id/chronicle`;
  - `POST /chronicle/:id/{correct,undo,restore,accept,reveal,hide}`;
  - `POST /undo` (the page's undo toast).

### 6.2 The Steward — `src/steward.ts`, `stewardRun` (`index.ts` 7228), `stewardTurn` (7432)
- A second model call after replies, on a cadence (`steward_at` marks how far it has read). It reads new messages and writes typed entries in a fixed `KEY | field | field` line format (`fields.ts` tolerates model drift).
- It **only proposes** "scene done"; it never decides the plan.
- After a reading, `sceneTakes` (5444) asks for in-character reactions from people present.
- Each run (`steward_runs`) records `diagnostics` JSON: finish reason, output source, room, tokens (D-0040). Thinking is never read when the reading was cut off; failures in a row back off and after 3 set the stretch aside (`stewardTurn`, `STEWARD_TRIES`); a reading that ran out while thinking earns its next try double the room, to 8192 (`roomAfterThinkingOut`), and a room that then succeeds is kept per provider+model in `steward_room_learned` (`learnRoom`); a set-aside stretch's bounds are kept, `stewardHealth.aside` counts it, and `/steward/now` reads it first (`asideStretches`).
- **Tests:** `steward` (52), `stewardrun` (46), `stewardfinish`, `fields`, `scenetakes`, `openingtime`, `untimed`.

### 6.3 People — the running cast (ruling 2)

| Layer | Where | Producer |
|---|---|---|
| Library | `characters` | The user |
| Group membership (speakers) | `chat_members` (`muted` = away) | The user |
| **Running cast** (met / known of, beyond the speakers) | `npcs` (per chat: `name`, `brief`, `avatar`, `seen`, `source`, `message_id`, `character_id`, `swipe`, `parked`, `deleted_at`) | Added by `[[npc:]]` in `applyVerbs` (tabletop) and by the Steward's `PERSON` lines (both modes). Linked to a card automatically from story evidence (`resolveIdentity`, `src/identity.ts`, D-0019). The user edits and hides them (`PUT`/`DELETE /npcs/:id`) and can link or unlink from the character editor (`GET /characters/:id/people`). Read by `GET /chats/:id/npcs` |
| Founder | `chats.character_id` | |
| Player | `chats.persona_id` | |
| Presence | `presenceOf` (here / away / unknown, read forward from messages, the Steward's location and `presence` entries, and the Offstage reading; D-0037). `inScene` = here | The story; the Steward; the Offstage |
| Who is a person | `persons.ts` (filters statuses that are not people) | |

- **Readers:** `peopleOf(chat)` returns members + npcs + the player. `peopleOfChat` adds people named in statuses and bonds, minus outsiders and non-people. It is used by the Offstage.
- **Not merged:** branch `wip/world-cast` adds provenance and "known of / met" to `npcs`. It is under review, not approved; see `issues.md` Phase 2 and `decisions.md` D-0012.

### 6.4 Whispers, news and the Offstage
- `src/whispers.ts`: knowledge records pointing at chronicle entries: who knows, from whom, how garbled. Rumours spread from here (`retell`, `rateGossip`).
  - **Where knowledge lives (I-W13, D-0031):** each `knows` record has its holder, how it was had (`saw`, `found` from a trace, `told` with `from` and drift), the day, the doers, and for an unnamed holder the place (`at`).
    - `isRole` recognises the Offstage's own descriptions ("the inn's stableboy", "a Tyrell outrider") as unnamed locals, as well as the stock roles.
    - `placeFinder(chat, entries)` gives where someone is: their own recorded place; else, for someone present on evidence (the Steward's fresh reading, or speaking in the scene's latest lines), the scene's place (`chats.location`). Never for membership, an unknown place, or being mentioned.
    - A named witness or trace-finder must be known to be where the act happened, when that place is known.
    - A rumour about someone in the scene (the player first) is given its own line in `offstageBrief`: what its hearer heard and from whom, whom it is about, and that what they make of it is to show in how they treat that person (I-W15).
    - Character settings (D-0034): `storySettings`/`settingsOf`/`candours` resolve Carefulness and Discretion (story `trait`, else card column, else default); `retell` gets broad cues (`stanceCue`), never a bond's words.
    - Planting (D-0045): `POST …/whispers/plant` writes a private `rumour` origin entry (true origin, claimed source) and one seed `knows` pointing at it; withdraw while it has one holder. Witnesses (D-0044): steward events carry `data.by`/`data.saw`; `witnessScene` gives watchers (and an unnamed listener, at the scene's place) the deed. Presence: `presenceAskedFor` adds met NPCs the passages name to WHO.
    - Interpreting (D-0043): `retell` also shows each teller up to three other knowings of their own; lines are `N | passed/guessed/invented | words | blamed or -`; `telling` is kept on the knowing and shown by `told()`; misinformation offers `suspects` from `gossipDay` and the retelling picks one or none; unnamed tellers get `mannerOf`.
    - Telling (D-0033): loyalty/spite toward everyone a telling touches (`about`); `retell` writes the teller's own words from his bonds (score and label) to them and to the listener, or SILENT; `via` names whose words he was handed, for the wording only.
    - `offstageBrief` passes the storyteller the talk of unnamed locals whose `at` is the scene's place, alongside what people in the scene know. Spreading onward (told on, carried by letter) stays `gossipDay`'s.
- `src/offstage.ts` + `offstageTurn` (6420): when a story day turns, people nobody is watching act on their aims. Results are `offstage` entries plus threats and news. News is asked about above the writing line when due, and reaches the storyteller only once let in (`offeredNews`, D-0047); which one the bar asks about rotates when ignored (`invitationOf`, `noteIgnored`, D-0048); it is then "settled" by the next reply (`settleNews`) or offered again. Only what is aimed at the player's character is a scene; what touches the people with them comes as word. On arrival, a consequence linked to that news (`data.via`) that only said it was on its way is marked `retired` and leaves "True in the world now" (D-0056).
- **Reading its model (D-0041):** every Offstage-family reader goes through `askOffstage`: asked once; room = the usual, the learned room for that provider+model, or twice the room it last ran out of while thinking (`room_thinking_out`), to 8192; the answer is what it wrote or, for a finished reading, the final `KEY |` lines of its thinking (`finalLines`); `offstage_runs.diagnostics` records each call's reader, finish, source, room and thinking, and the run's acted / chose-nothing / unread.
- **Tests:** `offstage` (133), `offstagerace`, `whispers`, `world`, `tableworld`, `localknowledge`.

### 6.5 Recall — `src/recall.ts`
Picks what from the chronicle and bonds to remind the narrator of for this scene. Not a store of its own. **Tests:** `recall`.

### 6.6 The page — `public/storyworld.js`
Reads `/chats/:id/chronicle` and related routes; shows time, events, statuses, bonds, factions, threads and people. Opened from the date in the chat header (protected interaction).

---

## 7 · Tabletop

| | |
|---|---|
| Files | `src/tabletop.ts` (sheets, the light system), `src/kits.ts` (user classes and races), `src/dice.ts`, `src/fight.ts`, `src/verbs.ts` (`[[npc:]]`, `[[scene:]]`, `[[fight:]]`, …), `src/campaigns.ts`, `src/campaignwrite.ts`, `src/frombook.ts`, `src/difficulty.ts`, `src/tablepreset.ts`, `src/heraldry.ts` |
| Tables | `sheets`, `kits`, `rolls`, `chats.fight`, `chats.campaign`, `chats.location`, `npcs` |
| Mode gate | `getSettings().mode === "tabletop"` around `applyVerbs` (1796), plus table-only routes and UI |

- **Mechanics stay at the table** (ruling 1): dice by default, HP, turns, fights, locked edits (`editsLocked`, 1021), capped swipes (`swipeAllowance`, 8770).
- **Mode-neutral world features** (persistent NPCs, location, faction standing, ambience) are currently reachable mostly through tabletop verbs. Making them work in Story mode is Phase 4.
- Deleting a built-in kind is unrecoverable (I-D5).

**Tests:** `tabletop`, `sheets`, `sheetreroll`, `kits`, `dice`, `dicerender`, `fight`, `verbs`, `storyverbs`, `campaigns`, `campaignwrite`, `difficulty`, `heraldry`, `tablelife`, `tablefeed`, `swipecap`, `deathswipe`, `modeswitch`.

---

## 8 · Multiplayer (Together)

| | |
|---|---|
| Files | `src/share.ts` (shares, seats, what a guest may touch), `src/door.ts` (cloudflared quick tunnel), `src/hosting.ts` (network listener), `src/passport.ts` (a seat carried across tunnel addresses), `src/lean.ts` (compression for guests), `index.ts` gate at ~255–345 |
| Tables | `shares` (`open`, `taking_turns`, `turn_player_id`, `sharing`), `players` (seat tokens) |

**The gate:**
- A request is **public** if it arrived on the tunnel's or the network listener's socket (`markPublic`, 154). This is not a header check.
- A public `/api/*` request needs:
  - a player token whose row exists;
  - a share that exists and is open (`share.open === 1`);
  - a constant-time token match;
  - and then `guestMayTouch(method, path)`, an **allow-list**.
- **`/uploads/*`** (~338) requires the same open seat, and serves a guest only `tablePictures(share)`: the founder card, the group members and the host persona. Those are the only faces a guest page draws.
- The host page's `/table/state` probe (403) and its closed-table sync (400) are I-D8.

**Tests:** `share`, `multiplayer`, `sharedtable`, `passport`, `pairing`, `hosting`, `hostkey`, `lean`, `signals`, `tablemedia`.

---

## 9 · Voice, calls and music
- `src/voice.ts`: what a reply says aloud (no thinking, markup or marks). ElevenLabs TTS and STT via `/voice/*`. The page side is `public/call.js` (hands-free call). Keys are injected through settings.
- `src/music.ts` + `public/music.js`: the user's own files in the `tracks` table, a playlist per chat (`chats.music`), ranged serving.
- `src/scenery.ts`: matches `[[scene:]]` text to ambience and wallpaper (`chats.ambience`).
- **Multiplayer atmosphere and paid voice (D-0030):** `src/tablemedia.ts`. `shares.sharing` holds the host's three choices (defaults: ambience on, music and voice off), set by `PUT /api/shares/:id/sharing` from Together → What they hear. `tableMedia(share, chat)` gives the guest `{ ambience, music: { tracks: [{id, title}], shuffle } | null, voice }` in `/table/state`, and `mediaChanged(chatId)` publishes a `media` event when the sharing, the ambience (chat PUT, `dressTheScene`) or the playlist changes. Guest routes:
  - `GET /table/music/:id/play` streams only a track in this chat's playlist (`streamTrack`, shared with `/music/:id/play`).
  - `POST /table/voice/lines` and `/table/voice/speak` take a message id and line number, never text. They read only this chat's assistant replies through `elevenSpeak` (shared with `/voice/speak`), and keep spoken lines in a `LineCache` (48, keyed by message, content hash and line), so a line asked for by several guests is paid for once.
  - Page: `guestMedia()` (app.js) hands the media to `hearthMusic.guest()`, which plays the music through `/api/table/music/` with the guest's own ♪ controls and plays the ambience from the first press unless switched off (`hearth.table.ambience`). `body.voiceshared` shows ▶ on replies only; `readAloud(…, messageId)` uses `fetchTableLine`.

**Tests:** `voice`, `music`, `scenery`.

---

## 10 · Connections and models
- Settings keys hold provider, model, keys (`KEY_FIELDS`), sampling defaults and per-feature toggles.
- **System turns** reach each provider in its own shape: see section 4, *Wires* (D-0052).
- **Background systems use the primary connection today.** Per-system models with a central overview are approved (ruling 10); Phase 4.

---

## 11 · Settings
- **Table:** `settings` (key, value strings). Defaults live in `src/schema.ts`.
- **Read:** `getSettings()` / `getSetting()` (`db.ts`).
- **Write:** `PUT /settings`. The settings page is in `app.js`.
- Inventory §6 lists every key and where it is edited.
- **Secrets** (provider and ElevenLabs keys) live in this table in plain text. The full secret-storage audit is Phase 1.

---

## 12 · Recycle bin, backup, import and export

| | |
|---|---|
| Bin | `BIN_TABLES`: characters, chats, personas, presets, lorebooks, regex_scripts, kits, extensions. `deleted_at` is set on delete; `/undo` clears it; `/bin/purge` deletes for good (a built-in kit stays as a `deleted_at = -1` marker; `POST /kits/:id/reset` restores the original). Links and preset bindings survive the bin. |
| Backup | `GET /backup/export` streams a zip of `hearth.db` + `uploads/`. **Default: without credentials.** It streams a scrubbed copy (`scrubbedCopy` in `db.ts` / `db.mobile.ts`, running `SCRUB_SECRETS` from `backup.ts`, then VACUUM) and leaves out `SECRET_FILES`. `?credentials=1` streams the live file plus `SECRET_FILES` (`…-WITH-KEYS.zip`). Restore (`POST /import/backup` → `mergeDatabase`) merges rows with INSERT OR REPLACE, so secrets are left out of the copy as rows, never blanked. |
| Import | SillyTavern folders or archives (`localfs.ts`, `backup.ts`), cards (`cards.ts`), presets (`presets.ts`), regex. |
| Export | Chat (`/chats/:id/export`), card (round trip, §3), backup. |

**Tests:** `restore`, `imports`, `chatio`, `cards`, `badinput`.

---

## 13 · Persistence, migrations and recovery
- **Schema:** `src/schema.ts`, shared by desktop and Android:
  - `CREATE_TABLES` and friends;
  - `ALTER_TABLES` (additive only; a test forbids drop/rename/update/delete);
  - settings defaults.
- **Levels** (`src/upgrade.ts`):
  - `SCHEMA_LEVEL` (now 4: `characters.card_book_at`, I-D4). When a library's stored level is lower, it is copied to `hearth.db.before-level-N` **before** any migration runs, on both platforms.
  - `SHAPE_AT_LEVEL` plus its test make it impossible to add a migration without raising the level (D-0004).
  - An older Hearth opening a newer library ignores what it doesn't know.
- **Start-up repairs** (`ensureStarterCharacter`, every entry point: `serve.ts`, `desktop.ts`, `serve.mobile.ts`): `dropOrphans`, `repairBranchReading`, `repairBranchLinks`, `markCardBooksIn`. Data fixes live here, not in `ALTER_TABLES`, and each is safe to run every start.
- **Android** also keeps a last-known-good snapshot and recovers torn writes (`mobile/server/dbrecover.ts`).
- **Per-request memory:** `src/memory.ts` (caches by chat; cleared by tests).

**Tests:** `upgrade`, `mobile/server/dbrecover`, `mobilesafe`, `phonesafe`, `settingsedge`.

---

## 14 · The page
`public/index.html` (2,258 lines of markup and style), `public/app.js` (12,413 lines: library, chat, settings, table, shelf, launcher), plus `storyworld.js`, `call.js`, `music.js`, `guided.js`, `avatar*.js`, `hearthfire.js` (the loading screen).

**Protected interface elements** (ruling 12):
- the radial launcher;
- the bookshelf;
- the mode transition;
- the title (mode switch at home, rename in a chat);
- the date (opens Story World);
- the existing gestures.

They are all listed in the inventory with their handlers.

---

## 15 · Cross-cutting: what every system must respect
1. **The selected reply is canonical.** Derived state carries a `message_id` and follows its message through swipe, edit, delete and branch (§1).
2. **User-authored state is never removed by anything automatic** (source `user`, manual npcs, curated lore).
3. **Knowledge boundaries** (design-intent §3): the narrator knows what it needs; an NPC knows what they witnessed or were told; spoiler-free is presentation only.
4. **Guests see an allow-list** (§8).
5. **Migrations are additive and leveled** (§13).

## The bin (after Phase 3)

`BIN_TABLES` in `index.ts`: characters, chats, personas, presets, lorebooks, regex_scripts, kits, extensions, apocrypha, tracks, sheets (keyed by `owner_id`), binned_files. `softDelete` sets `deleted_at` and returns an undo ticket; `POST /undo` clears it (for `binned_files`, `unbinFile` moves the file home); `GET /bin` lists `deleted_at > 0`; `POST /bin/purge` deletes rows and, for tracks and binned files, their files. Reads of each table filter `deleted_at IS NULL`.

## The census (Phase 4, D-0021)

`src/census.ts` (prompt, reader, fingerprints); `censusSources`/`censusTurn` in `src/index.ts`. Producer: the end of `stewardTurn` and `/chats/:id/steward/now`, when story_world and the Steward are on. Writes `npcs` (heard-of) and `chats.census`. Consumers: the cast, identity resolution, the narrator's heard-of list. Branch: copies `census`. Swipe/edit: no effect (it reads background material, not messages, except relation lines).

## Reconciliation (Phase 4, D-0022)

`src/reconcile.ts`, called from `castPerson` (Steward) and the narrator's npc marks in `applyVerbs`, with `authoritativeText(chatId)` (the census sources minus relation lines). Writes only `npcs.brief`.

## World facts in Story (Phase 4, D-0023)

`stewardSystem`/`checkAnswer` (`src/steward.ts`) take `world: true` outside tabletop and add `standing` and `place` claims. `stewardTurn` writes a `standing` chronicle entry (source steward, message-tied) and `chats.location` plus `dressTheScene`. `worldBrief` adds "Where the scene is" (Story) and "How the factions regard …" (both modes). `public/storyworld.js` `factionDetail` shows standing in Story when it is non-zero.

## Horizons and witnesses (Phase 4, D-0024)

`src/horizon.ts` (`horizonOf`, `HORIZON_RULE`). Scene takes' AIM writes `data.horizon`; `agendasOf` returns `horizon` (default goal); `castWantsOf` lists "aim (horizon)" and the rule, and refuses a reasonless end of a lifelong aim. `witnessScene` grants "saw" to the event's named people and doer only.

## Auto-lore provenance (Phase 4, D-0025)

`LoreEntry.from` and `.superseded` (`src/lore.ts`, with `supersedeNotes`/`restoreNotes`). `takeNote` stamps `from`. `setNotesAside` runs from `forgetSteward` when the words change (swipe, regenerate, delete); `bringNotesBack` runs from the swipe route. Writes only the chat's notes book (`notesBookOf`).

## Regex for background readers (Phase 4, D-0026)

`RegexScript.systems` and `applyForSystem` (`src/regex.ts`); `readAs(system, message, depth)` in `src/index.ts`, used by the Steward's passages (and the Apocrypha scene check), the Offstage's readers (`castWantsOf`, `rippleOf`, `stirOf`, `whoIsHere`), `sceneTakes` and `takeNote`. Client: the spell editor's `#sp_systemsFold`, and `scriptToST`/`scriptFromST` carry `systems`.

## Turned to (Phase 4, D-0027)

`turnedTo(text, cast)` beside `addressed` and `calledOn` in `src/index.ts`; `nextSpeaker`'s named order tries addressed → turnedTo → calledOn on the player's message.

## The narrator's turn in a group story (A16, D-0035)

`nextSpeaker` → `whoIsCalled(text, cast, storyOnlyPeople(chat, members), members)` first, in any order (Story only), then `putToWhoeverSpoke` outside the named order. `TELLER`/`TELLER_NAME`/`isTellerTurn` in `src/index.ts`; `tellerFraming` in `src/prompt.ts` (chosen by `mainOf` for a `teller` speaker); `assemble` writes the narrator's line under the cards. The reply route: Swipe/Continue keep a narrator turn; it is saved with `name = "The narrator"`, `character_id = NULL`. Readers that label a reply by `messages.name` (the conversation, the Steward's passages, the Offstage's readers, `sceneTakes`, `whoIsHere`, export, autolore, carry-on) read it as the narrator with no change. Client: `speakerOf`/`isTellerTurn` in `public/app.js` (name, no face; `data-teller`), `readAloud(…, teller)` and the call's `speak` in `public/call.js` (narrator voice); the table's voice route the same. `sceneTakes` asks `presentOnEvidence(chat, entries)` (beside `placeFinder`). Swipe/edit/branch: a narrator turn is a reply like any other; its takes and records follow the message as before.

**Reply length (I-W19).** `generate` yields `{ kind: "stop" }` from streams too (OpenAI-style `finish_reason`, Anthropic `message_delta`, Responses `response.incomplete`); the reply route keeps `stopReason` and sends `warning` on `length`/`max_tokens`/`max_output_tokens`, shown by the page as the cut-off toast.

## Presence (A17, D-0036, D-0037)

`presenceOf` (`src/index.ts`; the walk itself is `presenceWalk`, kept per entries array while the chat's latest message, location, members, mode and Offstage reading are unchanged) walks the chat's messages forward (the latest 400, cut at the message a swipe replaces) and answers here / away / unknown per member: muted = away; card replies add their speaker (by `character_id`; at the table the founding card is narrator and adds nobody); player messages apply `sceneChange`; the Offstage's reading applies at its message; Steward `status/location` entries (`sameSpot`) and `presence` entries (from `WHO` lines: here, away, unsure) apply at their `message_id` and are not overridden by the Offstage reading. Consumers: `presentAtReply` ("Also in the scene", `nextSpeaker`), `inScene` (recall, status block, candour, gossip, drives, `witnessScene`, knowledge spread), `presentOnEvidence` (scene takes, + D-0031 evidence), the Offstage cast (moves only "away"), Offstage goals (`lineFor`), the Steward's roster ("whereabouts not established"). Swipe: the replaced message and its entries are left out (`asIfUnsaid`). Edit: the walk rereads the text. Branch: reads the branch's own messages.

## Scene place (D-0039)

`chats.location` is set by `PUT /chats/:id/location` (by hand), the Steward's PLACE and `[[scene:]]` (both via `placeFrom`, with a private `place` entry tied to the message, `data.was` = the place replaced). Swipe/edit/delete: `forgetSteward` → `settlePlace`; reselect: `placeReturned`. Read by the prompt ("Where the scene is"), presence (`presenceOf`'s scene reference), the Offstage and the Story World page.

## Aims (A18, D-0038)

One ledger: `agenda` chronicle entries, read by `agendasOf` (an aim, then `{of, status}` changes). Producers: the Steward's `AIM` lines (`stewardRun`, per reading, quoted, tied to the message); scene takes' `AIM` (present people); the Offstage's decisions (people away) and stirs; `castWantsOf` (daily, every member, Offstage on; also given recorded events since yesterday outside its last ten messages); the user (`/offstage` routes). All new aims are checked with `alike` against active ones; changes only to active aims. Consumers: the drives block (members here, plus the card being played, wherever it is; not the narrator), scene takes, the Offstage, the Steward's numbered list, the census. Swipe/edit/delete: `forgetSteward` undoes entries tied to the changed message. **Timescales (D-0042):** every writer asks and keeps `data.horizon` and ends aims under `mayEnd` (`src/horizon.ts`); the storyteller is told lifelong aims and promises as such.

## Model choice (Phase 4, D-0028)

`stewardConnection`, `offstageConnection`, `takesConnection` (sceneTakes), `notesConnection` (takeNote) in `src/index.ts`; `modelsOverview` → `GET /api/model-overview`. Client: Story World `model()` pickers (steward, offstage, takes), Archives `#notes_provider`/`#notes_model`, Connection `#modelsFold` (`paintModels`).

## Hearth preset markers (Phase 4, D-0029)

`HEARTH_MARKERS` in `src/presets.ts` (part of `MARKERS`, not of `DEFAULT_BLOCKS`). In the prompt assembly in `src/index.ts`, the head loop leaves a placeholder for each placed marker, and `placeHearth(marker, text, label)` fills it for the tale/Story World, roster and scene. Unfilled placeholders are stripped. A switched-off or after-history marker falls back to the after-transcript block. Client: `HEARTH_MARKER_LABEL`, `markerLabel()`, and `#addBlockBtn` → `popMenu` in `public/app.js`. A popMenu is exempt from `closeAllMenus` and from the drawer's click-away.


## Whereabouts (I-W27, D-0050)

Where a person is, where they live, and whether they are in the scene are three separate things. **Current or last-known location** is the Steward's `status/location` entry, read by `placeFinder`. **Home** is a `status/home` entry (`STATUS_FIELDS` in `chronicle.ts`) that is never presence. **Presence** is `presenceOf` (A17).
- **Home's producers.** The Steward's STATUS line, only when the story says the person lives or has moved there; a title, a birthplace or held lands are not a home. The census `HOME` line (`readHomes` in `census.ts`) needs a sourced quote of at least three words that names the person, names a place and contains a residence word. It is written with `source "steward"` and `data.census`. The user can set it from the "Lives at" field in Character settings (`message_id` null, so deleting a message never removes it). `retractHomes` undoes only census homes whose quote is no longer in their source. A location established some other way, and a home the user set, are never touched.
- **Census refresh.** The census never runs again by itself. "Build from this chat's history" (`POST /steward/history`) ends with `refreshCensus`, which resets `chats.census` and reads it again, at most four turns.
- **Telling** (`whispers.ts`). `routeTo(holder, here, to)` returns near, letter(days) or none:
  - In person needs both people placed at one place.
  - An unknown place is never near.
  - A role (an unnamed teller) never writes. It tells in person only where it is placed.
  - A letter goes to the recipient's place, else their home, else nowhere. It takes 0 days within one house, otherwise the Offstage news travel time for that pair (`travelDays`) or `LETTER_DAYS` = 3.
  - `listenerWeight`'s far rule is correspondence, not rank: both people named, `near >= 30`, and a strong tie (`near >= 70`, kin with `near >= 50`, or travelling together).
- **Letters.** A knowing carries `sent` and `arrives`. `inTransit` knowings are not spread onward. `knowingsOf(entries, today)` hides them from every reader: the scene brief, the Offstage view and scene rumours. The ledger shows them as "a letter on its way, sent X, arrives Y". Receiving a letter does not bring it into the scene; that is still the Offstage invitation (D-0047).
- **Clues.** A clue at an unknown place has no finder. A clue tied to an established household can be found by that household's servant.
- **Witnesses.** A named witness is recorded only when both the actor's place and the witness's place are known and the same.
- **Offstage prompt.** `whereaboutsLine` adds one of three lines:
  - "Where they are: at X", or "last known at X, as of D; not certain" for a dated location, which never expires;
  - "They live at H … not proof they are there";
  - "Do not place them, or anyone of theirs, near {player}".

  The ripple marks each actor "(at X)", "(whereabouts not on record; lives at H)" or "(whereabouts unknown)".
- **Audit.** `untold()` in the ledger flags old knowings that break these routes, such as the washerwoman who told Lord Emeric. It never removes them; history is preserved.
- **Swipe, edit and branch.** All of these are chronicle entries, so a swipe or edit retracts them through `asIfUnsaid` and the message's undo. A branch reads its own messages.
