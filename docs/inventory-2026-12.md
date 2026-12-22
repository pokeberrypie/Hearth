# Hearth — Inventory of controls, settings, interactions and entry points

*December 2026 · against build 195 (`9a7a19e`) plus the local review branch `wip/world-cast` · produced for the redesign, so nothing is lost by accident*

This is a list, not an assessment. Findings about these controls are in `docs/audit-2026-12.md`; the rulings that protect some of them are in `docs/design-intent.md`.

## How this was built

> **Regenerate** with `scripts/inventory/` (see its README): `extract.ts` (routes from the running app, settings, menus), `controls.py` (static markup), `crawl.cjs` (runtime crawl). Checked in Phase 0: they reproduce §4 (451 controls), §5 (3 menus), §6 (96 keys) and §7 (233 endpoints) exactly; the card-book button and route (I-D4) and the backup's keys checkbox (I-S1) brought these to 453 and 234. Inventory coverage is **not** test coverage; see the coverage matrix in `issues.md`.

Every section was produced mechanically from the source or the running app, so no control depends on someone's memory:

| Part | Source | Method |
|---|---|---|
| §1 Entry points and navigation | `public/app.js`, `index.html` | Traced by hand (these are behaviours, not elements) |
| §2 Gestures, keys and contextual interactions | `public/app.js` event handlers | Every `keydown`, `touch*` and `pointer*` listener and every class-gated click, read by hand |
| §3 What the app shows, surface by surface | The running app on a copy of a real campaign | Browser crawl (Playwright): every visible button, link, input, select, summary and `role=button`, in **story** and **tabletop** mode, at **phone 390×844** and **desktop 1366×900**. Collapsed `<details>` were opened first. Items not present in all four combinations say where they appear. |
| §4 Every control in the page markup | `public/index.html` | Parsed: 453 static controls, including those inside dialogs and hidden sections the crawl could not open |
| §5 Popup menus | `popMenu(…)` call sites | Extracted |
| §6 Settings | `DEFAULTS` in `src/schema.ts` | Each of the 96 keys, with the control that sets it, or "no" |
| §7 Server routes | `src/index.ts` | All 234 `api.*` and `app.*` routes, grouped |

The crawl shows the state of one campaign (a group chat, a persona, five library characters). Library rows, chat rows and Story World entries are data, and are included only so their per-row controls (delete, select, open) are visible.

---

## 1 · Entry points and navigation

| Entry point | Where | What it does | Notes |
|---|---|---|---|
| **Title** (`#barTitle`) on the home screen | Top bar | Switches the global mode through the animated door ("Tabletop mode" / "Leave tabletop mode") | Protected (design-intent §1). Keyboard: Enter/Space. |
| **Title** inside a chat | Top bar | Renames the chat | A separate handler from the mode switch on purpose; the two classes are never set together (`paintModeSwitch`). |
| **Date line** (`#worldLine`, "Day 13 ✧") | Under the title, in a chat | Opens Story World (`#worldDialog`) | Protected. Hidden with no chat open. |
| **Radial launcher** (`#menuBtn` → `#chain`) | Top right | The ring of 13 panel links, each a `chainlink` with its icon and position (`--i`) | Protected: geometry, iconography, animations. |
| **Panel rail** (`.panelrail`) | Left side of the drawer | The same panels as icons, with titles | Icon-only on phones. |
| **Bookshelf** (`data-tab=lore`) | Launcher and rail | Two wings: **Archives** (lorebooks) and **Apocrypha** (stories) | Protected: the physical shelf. |
| **Home** (`#homeBtn`) | Top left in a chat | Back to the library and chat list | |
| **Reload** (`#reloadBtn`) | Top left | Reloads the app | |
| **Search everything** (`#palInput`, Ctrl/⌘+K) | Palette | Characters, chats, panels and actions; arrows, Enter, Escape | |
| **Chat options** (`#chatMenuBtn`) | Top bar in a chat | Sheet: What is being sent · Author's note · Chat settings · Where this story forked · Actors · Manage chat files · Carry on in a new chat · Start a new chat · Close this chat | "Own notes" row appears only for a branch sharing its parent's notes book. |
| **The table** (`#partyBtn`) | Top bar | The multiplayer roster and seat | |
| **Music** (`#musicBtn`) | Top bar | Previous / play / next / volume / "This chat's music ›" | |
| **Cast row** (`#castBar`) | Above the thread in a group | Speaker strip; choose who answers next | Turn-order control ("quietest replies next") at its end. |
| **Composer** | Bottom | `+` tray (guide, write my turn, continue, another reply, skip ahead in time, throw in a twist, select messages), call, dice, send, stop | Send with an empty box = a silent turn. |
| **Scene card** ("The scene") | Side section | Where everyone is, who was met (cast), the fight tracker | Tabletop only today (audit §4). |
| **Character settings** (Story World tab `characters`, beside Offstage; host only, guests are sent to Timeline) | Tab | Who (running cast, story-only people, unnamed locals); This story / All their stories (cards only); Carefulness; Discretion; Lives at (home, not for unnamed locals; D-0050); saved on change | D-0034. Same values as the editor's fold where the scope matches. |
| **"In stories"** (`#c_people`, character editor) | Card editor, when the card has or could have story people | Shows who this card is in which story; "Not them" unlinks; "Link" picks an unlinked person | Phase 2 (D-0019). Optional; Hearth links by itself. |
| **"Taken back"** (chronicle, Calendar and records) | Story World page, when something was taken back by hand | "Put back" restores an entry (`POST /chronicle/:id/restore`) | Phase 3 (I-R2). |
| **"People react to what happens"** (`scene_takes`) | Story World settings → Living World | Scene reactions on or off | Phase 3 (I-D10). |
| **Apocrypha scene bar** | Above the composer when a chat follows a story | Previous scene / Scene done, next scene | |
| **Carry-on prompt** | Above the composer on long chats | Sum up and carry on / Not now | |
| **Chat tree** | Chat options → Where this story forked | Zoom out / fit / zoom in, drag, pinch, double-tap | |
| **Join link** (`/join/:token`) | Outside the app | A guest's way in; "That table has closed" page when shut | |
| **Splash** | First load | The wisp-and-hearth loading screen | |

## 2 · Gestures, keys and contextual interactions

| Interaction | Where | Effect | Code |
|---|---|---|---|
| Swipe left / right (≥60px horizontal, <40px vertical) | On a reply in the thread | Next / previous alternate | `app.js` ~5332 |
| ← / → arrow keys | Anywhere outside a text field, no dialog open | Previous / next alternate of the last reply | ~5356 |
| Enter | Composer, desktop (≥900px wide) | Send; Shift+Enter for a newline. On phones Enter is a newline. | ~10222 |
| Enter / Escape | Guide field | Send with the guide / close the guide | ~4245 |
| Ctrl/⌘+K | Anywhere | Open or close the palette | ~11270 |
| Escape | Anywhere | Close menus, the launcher and the `+` tray | ~11643 |
| Enter / Space | Title, list rows with `data-open` | Act as a button | ~3372, 4618, 11728 |
| Enter / Escape | Inline edits (cast rows, location) | Save / cancel | ~2928 |
| Enter / Space | A chat in the tree | Open that chat | ~2063 |
| Pointer drag, pinch, double-tap | Chat tree | Pan, zoom, fit | ~1956 |
| Drag handle | Preset blocks, regex scripts and other ordered lists (`dragSort`) | Reorder | ~7833 |
| Tap a message | Thread, in select mode | Pick it for deletion | ~5325 |
| Click title (home vs chat) | Top bar | Mode switch vs rename (see §1) | ~3351–3367 |
| Toast "Undo" | After deletes | Restores what was just deleted (characters, chats, personas, presets) | `#toastUndo` |

There is **no long-press and no right-click menu** anywhere in the app.

---

## 3 · What the app shows, surface by surface (runtime crawl)


### Home screen — 49 controls

- button#homeBtn · Back to characters
- button#reloadBtn · Reload Hearth
- h1#barTitle · Tabletop mode · full=Hearth note=Tabletop mode wrap= _(only: story/desktop, story/phone, tabletop/desktop)_
- button#menuBtn · Open menu
- button · S Ser Arys Oakheart 3 min ago _(only: story/phone)_
- button · T Test Keeper 1 h ago _(only: story/desktop, story/phone, tabletop/desktop)_
- button · B Book Card Probe not started _(only: story/desktop, story/phone, tabletop/desktop)_
- button · L Lord Tywin Lannister not started _(only: story/desktop, story/phone, tabletop/desktop)_
- button · S Ser Jaime Lannister not started _(only: story/desktop, story/phone, tabletop/desktop)_
- button · Q Queen Cersei Lannister not started _(only: story/desktop, story/phone, tabletop/desktop)_
- button · T The Gamekeeper not started
- button#chatSelect · Select several chats _(only: story/desktop, story/phone, tabletop/desktop)_
- button#chatAll · Select all chats _(only: story/desktop, story/phone, tabletop/desktop)_
- button · S Ser Arys Oakheart 3 min ago [[scene: the taproom of the inn at the H _(only: story/phone)_
- button · Delete chat · del-chat= _(only: story/desktop, story/phone, tabletop/desktop)_
- button · T Test Keeper 1 h ago You: named turn 10 messages _(only: story/desktop, story/phone, tabletop/desktop)_
- button ·  · tab=cast
- button ·  · tab=you
- button ·  · tab=lore
- button ·  · tab=world
- button ·  · tab=presets
- button ·  · tab=regex
- button ·  · tab=look
- button ·  · tab=table
- button ·  · tab=together
- button ·  · tab=connection
- button ·  · tab=behavior
- button ·  · tab=data
- button ·  · tab=extensions
- button · Cast · tab=cast
- button · You · tab=you
- button · Bookshelf · tab=lore
- button · Story World · tab=world
- button · Presets · tab=presets
- button · Regex · tab=regex
- button · Look · tab=look
- button · The table · tab=table
- button · Together · tab=together
- button · Connection · tab=connection
- button · Behavior · tab=behavior
- button · Import and export · tab=data
- button · Extensions · tab=extensions
- button · S Ser Arys Oakheart 4 min ago _(only: story/desktop)_
- button · S Ser Arys Oakheart 4 min ago [[scene: the taproom of the inn at the H _(only: story/desktop)_
- h1#barTitle · Leave tabletop mode · full=Hearth: Tabletop note=Leave tabletop mode wrap= _(only: tabletop/phone)_
- button ·  · tab=kinds _(only: tabletop/phone)_
- button · Kinds · tab=kinds _(only: tabletop/phone)_
- button · S Ser Arys Oakheart 5 min ago _(only: tabletop/desktop)_
- button · S Ser Arys Oakheart 5 min ago [[scene: the taproom of the inn at the H _(only: tabletop/desktop)_

### Chat screen — 68 controls

- button#homeBtn · Back to characters
- button#reloadBtn · Reload Hearth
- h1#barTitle · Rename this chat · full=The Roseroad note=Started with Ser Arys Oa wrap=1
- button#worldLine · Open Story World
- button#chatMenuBtn · Chat options
- button#menuBtn · Open menu
- button · Ser Arys Oakheart speaks next
- button · Ser Jaime Lannister speaks next
- button · Add or remove someone from this scene
- button · How Ser Arys Oakheart is now
- button · Previous alternate · swipe=-1
- button · Next alternate · swipe=1
- button · Read aloud · say=
- button · Copy · copy=
- button · Edit · edit=
- button · Branch from here · branch=
- button · Remove · del=
- button · How Yvenna Hightower is now
- summary · Thought for 3s
- button · How Ser Jaime Lannister is now
- summary · Thought for 9s
- summary · Thought for 13s
- summary · Thought for 17s
- summary · Thought for 14s
- summary · Thought for 16s
- summary · Thought for 15s
- summary · Thought for 19s
- summary · Thought for 18s
- summary · Thought for 12s
- span · Melda Florent · name=Melda Florent
- button#guideImper · Write my turn
- button#guideCont · Continue
- button#guideSwipe · Try another reply
- button · Skip ahead in time · act=timeskip
- button · Throw in a twist · act=twist
- button#guideBtn · Guide this reply
- button#guidePick · Delete messages · act=select
- button#plusBtn · More actions
- button#callBtn · Start a call
- button#diceBtn · Roll dice
- textarea#input · Write, or send empty to stay silent…
- button#sendBtn · Send
- button ·  · tab=cast
- button ·  · tab=you
- button ·  · tab=lore
- button ·  · tab=world
- button ·  · tab=presets
- button ·  · tab=regex
- button ·  · tab=look
- button ·  · tab=table
- button ·  · tab=together
- button ·  · tab=connection
- button ·  · tab=behavior
- button ·  · tab=data
- button ·  · tab=extensions
- button · Cast · tab=cast
- button · You · tab=you
- button · Bookshelf · tab=lore
- button · Story World · tab=world
- button · Presets · tab=presets
- button · Regex · tab=regex
- button · Look · tab=look
- button · The table · tab=table
- button · Together · tab=together
- button · Connection · tab=connection
- button · Behavior · tab=behavior
- button · Import and export · tab=data
- button · Extensions · tab=extensions

### Radial launcher (#chain) — 13 controls

- button · Cast · tab=cast
- button · You · tab=you
- button · Bookshelf · tab=lore
- button · Story World · tab=world
- button · Presets · tab=presets
- button · Regex · tab=regex
- button · Look · tab=look
- button · The table · tab=table
- button · Together · tab=together
- button · Connection · tab=connection
- button · Behavior · tab=behavior
- button · Import and export · tab=data
- button · Extensions · tab=extensions

### Panel: cast — 12 controls

- button#sceneTitleBtn · Name this story
- span · Drag to reorder
- input:checkbox · on
- button · Edit Ser Arys Oakheart · edit-member=
- button · Remove Ser Arys Oakheart from this scene · drop=
- button · Edit Ser Jaime Lannister · edit-member=
- button · Remove Ser Jaime Lannister from this scene · drop=
- button · Voices › · cast-voices=
- input:text#scene_search · Add someone
- textarea#sceneScenario · Scenario
- select#sceneTurns · Who answers when you send The quietest — whoever has spoken least Down
- button#sceneAll · All your characters ›

### Panel: you — 7 controls

- button · More
- button · Y Yvenna Hightower Active
- button · Edit Yvenna Hightower · edit-p=
- button · Export Yvenna Hightower · export-p=
- button · Delete Yvenna Hightower · del-p=
- button#newPersonaBtn · New persona
- summary · Import personas

### Panel: kinds — 25 controls

- button · Edit Fighter
- button · Delete Fighter
- button · Edit Scout
- button · Delete Scout
- button · Edit Scholar
- button · Delete Scholar
- button · Edit Adept
- button · Delete Adept
- button · Edit Rogue
- button · Delete Rogue
- button · Edit Healer
- button · Delete Healer
- button · Edit Human
- button · Delete Human
- button · Edit Dwarf
- button · Delete Dwarf
- button · Edit Elf
- button · Delete Elf
- button · Edit Halfling
- button · Delete Halfling
- button · Edit Tiefling
- button · Delete Tiefling
- button#kitNewClass · Write a class
- button#kitNewRace · Write a race
- button#kitExport · Export them all

### Panel: lore — 14 controls

- button · Archives · wing=archives
- button · Apocrypha · wing=apocrypha
- input:search#loreSearch · Search lorebooks
- button#loreImportBtn · Import a lorebook
- button#loreSelect · Select several lorebooks
- button#loreAll · Select all lorebooks
- button#loreView · Show them as a list
- div · The Roseroad — what came to pass — 1 of 1 entries in use · book=b07e81fb-6e7b-4c29-aa77-
- button#newBookBtn · New lorebook
- summary · How lore fires
- input:range#lore_scan_depth · Messages scanned 4 messages
- input:range#lore_budget · Text budget 8k characters
- input:range#auto_lore_every · Notes taken every 20 messages
- select#auto_lore_scope · Each note covers Everything since the last note Only the most recent m

### Panel: world — 42 controls

- input:checkbox#story_world · on
- summary · The Chronicle The date, what happened, how everyone is Every 4
- input:checkbox#steward_on · The Steward keeps the records A quiet second model reads the story and
- input:range#steward_every · Reads again after 4 messages
- select#steward_ask_days · When a lot of time passes at once Always ask me first Ask above a day
- button · Hearth · v=hearth
- button · My preset · v=preset
- input:checkbox#show_trackers · Show tracker sheets in replies The @Status and <status> blocks a prese
- input:range#tracker_keep · Sheets sent to the model the last 4 messages (shown while the active preset is Hearth's)
- input:range#tracker_keep_st · Sheets sent to the model all of them (shown instead while the active preset came from SillyTavern; D-0049)
- summary · The Steward's model
- select#steward_provider · Provider The same as the story OpenRouter NanoGPT Google AI Studio Ant
- input:text#steward_model · Model
- summary · Living World People act on their own, offstage Balanced
- button · Still · v=off
- button · Balanced · v=balanced
- button · Dynamic · v=dynamic
- button · Sheltered · v=sheltered
- button · Fair · v=fair
- button · Grim · v=grim
- input:range#offstage_per_day · Most things done offstage in a day 4
- input:checkbox#offstage_threat_ask · Ask me before danger comes in Off, a threat simply arrives in the next
- input:range#news_reach · How much news reaches you what touches you, and some of the rest
- input:checkbox#news_wrong · News can be wrong As word travels, a telling may be exaggerated, mista
- input:checkbox#goal_archive · Put finished goals away Three days after a goal ends: one that came to
- summary · The Offstage's model
- select#offstage_provider · Provider The same as the Steward OpenRouter NanoGPT Google AI Studio A
- input:text#offstage_model · Model
- select#takes_provider · Provider (Scene reactions' model)
- input:text#takes_model · Model (Scene reactions' model)
- summary · Whispers & Rumours Who saw what, and who told whom Natural
- button · Off · v=off
- button · Natural · v=natural
- button · Court · v=court
- button · Chaotic · v=chaotic
- input:range#gossip_distortion · Changes in the telling 15% a telling
- input:checkbox#gossip_misinfo · Rumours can blame the wrong person Never the one who did it, and never
- input:range#gossip_decay · Stops going around after 10 days
- summary · Apocrypha The stories you plan Open book
- input:checkbox#apocrypha_blind · Play blind A chat shows only the scenes already reached. The shelf sti
- summary · Arms Coats of arms for houses and factions Auto
- input:checkbox#heraldry_contrast · Keep shields readable The rule of tincture: no colour on colour.
- button · Auto · v=auto
- button · Shields · v=shield
- button · Badges · v=badge

### Panel: presets — 13 controls

- button · Library · pview=library
- button · Generation · pview=generation
- button · Prompt blocks · pview=blocks
- button · Regex · pview=grimoire
- select#presetPick · Active preset No preset — use your saved values Probe
- input:search#presetSearch · Search presets
- select#presetSort · Sort presets
- button#presetNew · New preset from the current values
- button#presetImportBtn · Import SillyTavern presets
- button#presetSelect · Select several presets
- button#presetAll · Select all presets
- span · Probe temp 0.73 · 555 out · 6/6 blocks · 1 regex script · from SillyTa · use=
- button · More for Probe · menu=

### Panel: regex — 15 controls

- button · More
- button · Library · pview=library
- button · Generation · pview=generation
- button · Prompt blocks · pview=blocks
- button · Regex · pview=grimoire
- input:search#regexSearch · Search regex scripts
- button · All · filter=all
- button · Enabled · filter=enabled
- button · Disabled · filter=disabled
- button · Preset · filter=preset
- button · Shared · filter=shared
- span · Drag to reorder
- span · Strip OOC sent you + replies Probe resting /\(OOC:[^)]*\)/g · open=
- input:checkbox · Enabled · toggle=
- button · More for Strip OOC · menu=

### Panel: look — 34 controls

- summary · Wallpaper
- input:search#wallSearch · Filter wallpapers
- button#wallSelect · Select several wallpapers
- button#wallAll · Select all wallpapers
- button#wallClear · Use no wallpaper
- button · Banner · style=banner
- button · Hearthside · style=portrait
- button · Page · style=page
- input:range#banner_width · Portrait width 150px
- input:checkbox#bleed · Fade portraits into the page
- input:range#fade_start · Fade begins at 55%
- input:checkbox#show_stats · Show tokens and timing on messages
- input:checkbox#show_cutoff · Mark where the conversation stops being sent
- input:checkbox#sound · A quill scratching as a reply is written
- summary · Custom CSS
- textarea#custom_css · /* Anything here is added to the stylesheet, last, so it wins. .plate 
- input:range#plate_blur · Message blur 14px
- input:range#plate_opacity · Message solidity 78%
- input:range#overlay_opacity · Overlay darkness 72%
- input:range#glow_opacity · Hearth glow 20%
- input:range#font_scale · Text size 100%
- input:range#measure · Reading width 40rem
- input:range#radius · Corner softness 10px
- input:color · #c8994f
- input:color · #16110e
- input:color · #201812
- input:color · #e6d8bd
- input:color · #a8937a
- input:color · #7d6a55
- input:color · #dcb878
- input:color · #bda88a
- input:color · #a84a38
- button#themeReset · Reset to the default theme
- button#themeCopy · Copy this theme as CSS

### Panel: table — 2 controls

- button#modeCard · Tabletop mode Sheets, classes and a narrator who rolls
- select#tabletop_difficulty · How hard it is Hearthlight Fair Count Hard Winter

### Panel: together — 9 controls

- input:text#tgLink · The join link
- button#tgCopy · Copy the link
- button#tgDoor · Open the door
- input:checkbox#tgHost · Answer the network directly
- summary · Use my own address instead
- input:text#tgBase · Address
- input:checkbox#tgAmbience · The scene's ambience
- input:checkbox#tgMusic · This chat's music
- input:checkbox#tgVoice · Voices, read aloud
- input:checkbox#tgTurns · Take it in turns
- button · Remove <img src=x onerror=window.__pwn=9>
- button#tgClose · Close the table

### Panel: connection — 19 controls

- select#provider · Provider OpenRouter NanoGPT Google AI Studio Anthropic Custom endpoint
- input:password#api_key · API key
- a · nano-gpt.com/api
- button#modelBtn · Model z-ai/glm-5.3-flash
- button#testBtn · Test connection
- button#saveSettings · Save settings
- summary · Voice ElevenLabs: calls, and reading messages aloud
- input:password#key_elevenlabs · ElevenLabs key
- select#voice_default · Characters' voice Choose a voice Yvenna (generated) Yvenna (cloned) La
- select#voice_narrator · Narrator's voice The speaker's own voice Yvenna (generated) Yvenna (cl
- select#voice_user · Your voice The characters' voice Yvenna (generated) Yvenna (cloned) La
- select#voice_tts_model · Model Eleven v4 Eleven v4 Turbo Eleven v3 Eleven v3 Conversational Ele
- select#voice_stability · Steadiness The voice's own setting Expressive — more feeling, varies m
- select#voice_reads · Reads What they say aloud Everything — the telling too
- input:range#voice_pause · A pause this long ends what you say 1.2 s
- input:checkbox#voice_interrupt · Speaking over a reply stops it — best with headphones
- button#voiceTest · Hear the voice
- summary · Computer Opening this library from your computer or another device
- input:checkbox#deskOn · Let my computer in

### Panel: behavior — 6 controls

- input:checkbox#dice_enabled · Let every character roll dice
- input:checkbox#scene_follows · Let the room follow the story
- input:checkbox#confirm_deletes · Ask before deleting anything
- input:checkbox#summary_suggest · Offer to sum up and carry on
- input:range#summary_at · Offer once a chat reaches 20k tokens
- input:range#summary_size · Length of the recap 300 tokens

### Panel: data — 3 controls

- button#browseBtn · Find my SillyTavern folder
- button#exportBtn · Download everything as a zip
- button#wipeBtn · Delete all my data

### Panel: extensions — 3 controls

- button · More
- input:text#extUrl · Repository address
- button#extInstall · Install

### Composer + tray — 12 controls

- button#guideImper · Write my turn
- button#guideCont · Continue
- button#guideSwipe · Try another reply
- button · Skip ahead in time · act=timeskip
- button · Throw in a twist · act=twist
- button#guideBtn · Guide this reply
- button#guidePick · Delete messages · act=select
- button#plusBtn · More actions
- button#callBtn · Start a call
- button#diceBtn · Roll dice
- textarea#input · Write, or send empty to stay silent…
- button#sendBtn · Send

### Story World — 61 controls

- button#wdClose · Close
- button · Timeline · tab=time
- button · Bonds · tab=bonds
- button · Threads · tab=threads
- button · Factions · tab=factions
- button · Offstage · tab=offstage hostonly=
- button · Yes · accept=977201bb-5ade-4635-9f5c-
- button · No · dismiss=977201bb-5ade-4635-9f5c-
- button · Yes · accept=eb63cff6-d91b-4402-bef9-
- button · No · dismiss=eb63cff6-d91b-4402-bef9-
- button#wdReadNow · Read now
- button · Take this back · undo=55793f89-9195-433c-a45a-
- button · Take this back · undo=a55e6d9a-e0fe-4282-bfa2-
- button · Take this back · undo=8affde20-0248-4662-8845-
- button · Take this back · undo=f1ac2506-a08a-4030-9c99-
- button · Take this back · undo=67a57cab-156b-4675-9257-
- button · Take this back · undo=c9834bcc-c5b6-444f-a434-
- button · Take this back · undo=e324454d-a678-4355-864c-
- button · Take this back · undo=774f604d-ee10-4919-b9a5-
- button · Take this back · undo=0202005b-9353-416b-8f56-
- button · Take this back · undo=b89c1032-fe5a-4b67-b891-
- button · Take this back · undo=1e097041-5bfa-489d-bc7a-
- button · Take this back · undo=fb366284-b3fe-479d-954a-
- button · Take this back · undo=cf94b87a-d2ff-4c64-bde5-
- button · Take this back · undo=fbd3a26f-2eec-4f5b-9ac1-
- button · Take this back · undo=e263dcac-52d9-4788-a191-
- button · Take this back · undo=d514b6ea-48cd-4a26-9e45-
- button · Take this back · undo=ae6c02cf-7289-4ab4-b52a-
- button · +1 · pass=1 day
- button · +7 · pass=7 days
- input:text#wdPassText · How much time passes
- button#wdPassGo · Pass
- input:text#wdEventText · Something that happened
- button#wdEventGo · Record
- summary · Calendar and records
- select#wdCalendar · undated
- button#wdCalExport · 
- input:number#wdDayN · 13
- button#wdSetGo · 
- button#wdHistory · 
- summary · 
- button · Settle · thread=lord leyton no longer co open=0
- button · Settle · thread=lannister spy in the cit open=0
- button · Settle · thread=mace tyrells private wor open=0
- button · Reopen · thread=aryss offer to carry the open=1
- input:text#wdThreadText · A new thread
- button#wdThreadGo · Add
- button#wdNewFaction · A new faction
- button#wdUnseal · Unseal the ledger (spoilers)
- button#wdRunDay · Run a day offstage
- input:text#wdStirWhat · What just happened? — King Robert is dead (optional)
- button#wdStir · Stir the world
- summary · Its last runs
- summary · The recap it reads as now
- input:text#wdGoalWho · Who — Cersei Lannister
- input:text#wdGoalWhat · What they want — stop the Hightower wedding
- input:text#wdGoalWhy · Why it matters to them (optional)
- button#wdGoalAdd · Add the goal
- select · Careless Ordinary Careful Masterful · manner=Ser Arys Oakheart
- select · Careless Ordinary Careful Masterful · manner=Ser Jaime Lannister
- select · Careless Ordinary Careful Masterful · manner=Arwyn Oakheart
- summary · Goals · Coming to you · News on its way to you · Threads, behind the scenes · What they made of it · Who knows what · What the story has been told · What they did (each a fold with its count; Goals open by default, the rest as last left; I-M1, added 20 Dec)
- summary · Plant a rumour (sealed ledger, unsealed; D-0045, added 20 Dec)
- button.wdgo[data-settings] · "Story World settings → The Chronicle / Living World → ⚙ … model" inside the Steward's and the Offstage's health notes: opens the settings panel on that card (I-M7, added 20 Dec)
- input:text#wdPlantClaim · What it claims
- input:text#wdPlantTo · Told to — someone, or a maid, a stable boy…
- input:text#wdPlantAt · Where, for someone unnamed (the scene's place filled in)
- input:text#wdPlantFrom · Said to come from (optional)
- input:checkbox#wdPlantMine · <your character> tells it themself
- button#wdPlantGo · Plant it
- button · Withdraw · data-unplant (only while nobody has passed it on)

### Message actions — 9 controls

- button · How Ser Jaime Lannister is now · 
- button · Previous alternate · swipe=-1
- button · Next alternate · swipe=1
- span · Melda Florent · name=Melda Florent
- button · Read aloud · say=
- button · Copy · copy=
- button · Edit · edit=
- button · Branch from here · branch=
- button · Remove · del=

### Chat options sheet (⋮) — 9 controls

- button · What is being sent
- button · Author's note
- button · Chat settings
- button · Where this story forked
- button · Actors
- button · Manage chat files
- button · Carry on in a new chat
- button · Start a new chat
- button · Close this chat

---

## 4 · Every control in the page markup (static parse of `index.html`)

Includes controls in dialogs and hidden sections the crawl could not open: the character and persona editors, the campaign storybook, Apocrypha, files, the avatar maker, the call screen and the rest. Bold lines are headings inside the region.


#### Main screen

  - `input:text` #palInput Search everything

#### Main screen (stage)

  - `button` #homeBtn Back to characters
  - `button` #reloadBtn Reload Hearth
  - `button` #worldLine ✧
  - `button` #musicBtn Music
  - `button` #chatMenuBtn Chat options
  - `button` #partyBtn The table
  - `button` #menuBtn Open menu
  - `button` #musicPrev Previous
  - `button` #musicPlay Play
  - `button` #musicNext Next
  - `input:range` #musicVol Volume
  - `input:checkbox` #musicAmb Ambience · (name). Guest only, when the host shares ambience; remembered per device.
  - `button` #musicEdit This chat's music › (hidden for guests)
- **Who are you sitting with?**
  - `button` #emptyAction Bring in a character
- **Pick up where you left off**
  - `button` #chatSelect Select several chats
  - `button` #chatAll Select all chats
  - `button` #chatDelete Delete selected chats
- **The tree**
  - `button`  Zoom out [data-zoom=out]
  - `button`  Show the whole tree [data-zoom=fit]
  - `button`  Zoom in [data-zoom=in]
  - `button` #initGrip Initiative
  - `button` #carryGo Sum up and carry on
  - `button` #carryNo Not now
  - `button` #talePrev Previous scene
  - `button` #taleNext Scene done, next scene
  - `button` #guideImper Write my turn
  - `button` #guideCont Continue
  - `button` #guideSwipe Try another reply
  - `button`  Skip ahead in time [data-act=timeskip]
  - `button`  Throw in a twist [data-act=twist]
  - `button` #guideBtn Guide this reply
  - `button` #guidePick Delete messages [data-act=select]
  - `button` #plusBtn More actions
  - `button` #stopBtn Stop
  - `button` #callBtn Start a call
  - `button` #diceBtn Roll dice
  - `input:text` #guide Guide it — “keep it short, she lies”
  - `textarea` #input Write, or send empty to stay silent…
  - `button` #sendBtn Send
  - `button`  Cast [data-tab=cast]
  - `button`  You [data-tab=you]
  - `button`  Kinds [data-tab=kinds]
  - `button`  Bookshelf [data-tab=lore]
  - `button`  Story World [data-tab=world]
  - `button`  Presets [data-tab=presets]
  - `button`  Regex [data-tab=regex]
  - `button`  Look [data-tab=look]
  - `button`  The table [data-tab=table]
  - `button`  Together [data-tab=together]
  - `button`  Connection [data-tab=connection]
  - `button`  Behavior [data-tab=behavior]
  - `button`  Import and export [data-tab=data]
  - `button`  Extensions [data-tab=extensions]

#### Panel drawer (rail)

  - `button`  Cast [data-tab=cast]
  - `button`  You [data-tab=you]
  - `button`  Kinds [data-tab=kinds]
  - `button`  Bookshelf [data-tab=lore]
  - `button`  Story World [data-tab=world]
  - `button`  Presets [data-tab=presets]
  - `button`  Regex [data-tab=regex]
  - `button`  Look [data-tab=look]
  - `button`  The table [data-tab=table]
  - `button`  Together [data-tab=together]
  - `button`  Connection [data-tab=connection]
  - `button`  Behavior [data-tab=behavior]
  - `button`  Import and export [data-tab=data]
  - `button`  Extensions [data-tab=extensions]

#### Panel: cast

- **Cast**
  - `button`  More
- **The scene**
  - `button` #sceneTitleBtn Name this story
  - `button`  Voices › [data-cast-voices=None]
  - `input:text` #scene_search Search characters…
  - `textarea` #sceneScenario The shared premise everyone in the scene is standing in. Replaces each character's own sce
  - `select` #sceneTurns Who answers when you sendThe quietest — whoever has spoken leastDown the list, in orderThe — options: The quietest — whoever has spoken least, Down the list, in order, The first one named in the latest message
  - `button` #sceneAll All your characters ›
  - `button` #sceneBack ‹ This scene
  - `input:search` #castSearch Search characters
  - `button` #newGroupBtn Start a new group chat
  - `button` #castSelect Select several characters
  - `button` #castAll Select all characters
  - `button` #castGroup Start a group chat with the selected characters
  - `button` #castDelete Delete selected characters
  - `input:file` #cardFile Import character cards
  - `button` #newCharBtn Write one by hand
  - `button` #bringOverBtn Bring someone over

#### Panel: you

- **You**
  - `button`  More
- **Your character sheet**
- **Personas**
  - `button` #personaSelect Select several personas
  - `button` #personaAll Select all personas
  - `button` #personaDelete Delete selected personas
  - `button` #newPersonaBtn New persona
  - `button` #bringMeBtn Bring one of yours over
  - `summary`  Import personas
  - `input:file` #personaFiles Import persona files
  - `input:file` #personaImport From a SillyTavern settings.json

#### Panel: kinds

- **Kinds**
  - `button`  More
  - `button` #kitNewClass Write a class
  - `button` #kitNewRace Write a race
  - `button` #kitExport Export them all
  - `input:file` #kitFile Import classes or races

#### Panel: lore

- **Bookshelf**
  - `button`  More
  - `button`  Archives [data-wing=archives]
  - `button`  Apocrypha [data-wing=apocrypha]
  - `button` #newApocBtn New story
  - `button` #apocImportBtn Import a story
  - `input:file` #apocImport 
  - `input:search` #loreSearch Search lorebooks
  - `button` #loreImportBtn Import a lorebook
  - `button` #loreSelect Select several lorebooks
  - `button` #loreAll Select all lorebooks
  - `button` #loreView Show them as a list
  - `button` #loreDelete Delete selected lorebooks
  - `button` #newBookBtn New lorebook
  - `button` #bringBookBtn Bring one to the table
  - `input:file` #loreImport 
  - `summary`  How lore fires
  - `input:range` #lore_scan_depth Messages scanned
  - `input:range` #lore_budget Text budget
  - `input:range` #auto_lore_every Notes taken every
  - `select` #auto_lore_scope Each note covers Everything since the last note Only the most recent messages — options: Everything since the last note, Only the most recent messages
  - `select` #notes_provider Notes are written by — options: The same as the story, then each provider
  - `input:text` #notes_model Notes' model

#### Panel: look

- **Look**
  - `button`  More
  - `summary`  Wallpaper
  - `input:search` #wallSearch Filter wallpapers
  - `button` #wallSelect Select several wallpapers
  - `button` #wallAll Select all wallpapers
  - `button` #wallDelete Delete selected wallpapers
  - `input:file` #wallFile Upload an image
  - `button` #wallClear Use no wallpaper
- **Messages**
  - `button`  Banner [data-style=banner]
  - `button`  Hearthside [data-style=portrait]
  - `button`  Page [data-style=page]
  - `input:checkbox` #page_faces Show who is speaking
  - `input:range` #banner_width Portrait width
  - `input:range` #avatar_size Face size
  - `input:checkbox` #bleed Fade portraits into the page
  - `input:range` #fade_start Fade begins at
  - `input:checkbox` #show_stats Show tokens and timing on messages
  - `input:checkbox` #show_cutoff Mark where the conversation stops being sent
  - `input:checkbox` #sound A quill scratching as a reply is written
  - `summary`  Custom CSS
  - `textarea` #custom_css /* Anything here is added to the stylesheet, last, so it wins.
     .plate { border-radius
  - `input:range` #plate_blur Message blur
  - `input:range` #plate_opacity Message solidity
- **Depth**
  - `input:range` #overlay_opacity Overlay darkness
  - `input:range` #glow_opacity Hearth glow
  - `input:range` #font_scale Text size
  - `input:range` #measure Reading width
  - `input:range` #radius Corner softness
- **Colors**
  - `button` #themeReset Reset to the default theme
  - `button` #themeCopy Copy this theme as CSS

#### Panel: presets

- **Presets ✦**
  - `button`  More
  - `button`  Library [data-pview=library]
  - `button`  Generation [data-pview=generation]
  - `button`  Prompt blocks [data-pview=blocks]
  - `button`  Regex [data-pview=grimoire]
- **Preset Library**
  - `select` #presetPick Active preset
  - `input:search` #presetSearch Search presets
  - `select` #presetSort Sort presets — options: By name, Newest first, Most blocks
  - `button` #presetNew New preset from the current values
  - `button` #presetImportBtn Import SillyTavern presets
  - `button` #presetSelect Select several presets
  - `button` #presetAll Select all presets
  - `button` #presetDelete Delete selected presets
  - `input:file` #presetImport (after import, #presetCheck lists each SillyTavern preset compatibility warnings under the hint; D-0051)
- **Generation**
- **Length**
  - `input:range` #max_tokens Reply length
  - `input:range` #context_tokens Context size
- **Randomness**
  - `input:number` #temperature Temperature
  - `input:number` #top_p Top P
  - `input:number` #min_p Min P
- **Repetition**
  - `input:number` #repetition_penalty Repetition
  - `input:number` #frequency_penalty Frequency
  - `input:number` #presence_penalty Presence
- **Delivery**
  - `input:checkbox` #stream Stream the reply as it is written
  - `select` #reasoning_effort Thinking Let the model decide No thinking Minimal Low Medium High — options: Let the model decide, No thinking, Minimal, Low, Medium, High
  - `button` #saveSampling Save settings
  - `button` #savePresetBtn Save these values as a new preset
  - `summary`  SillyTavern compatibility (shown for a SillyTavern preset, original or recognised; D-0051): status line, macro warnings and limits, "Kept in this copy" / "Only in the original file" lists, `input:file` #compatFile Attach the original SillyTavern file (recognised copies only), the variables-and-rollback note, and the kept-but-unused list (originals only)
- **Prompt Blocks**
  - `select` #blocksPick Preset
  - `button` #addBlockBtn Add a block. Opens a menu: "Your own text" and "Place for Story World / Who is playing / The planned scene" (each shown while that marker is missing).
  - `button` #blocksRevert Discard
  - `button` #blocksSave Save

#### Panel: regex

- **Regex**
  - `button`  More
  - `button`  Library [data-pview=library]
  - `button`  Generation [data-pview=generation]
  - `button`  Prompt blocks [data-pview=blocks]
  - `button`  Regex [data-pview=grimoire]
  - `input:search` #regexSearch Search regex scripts
  - `button`  All [data-filter=all]
  - `button`  Enabled [data-filter=enabled]
  - `button`  Disabled [data-filter=disabled]
  - `button`  Preset [data-filter=preset]
  - `button`  Shared [data-filter=shared]
  - `button` #regexNew New spell
  - `button` #regexImportBtn Import regex scripts
  - `button` #regexExportAll Export every spell
  - `button` #regexChamber Open the test chamber
  - `button` #regexSelect Select several scripts
  - `button` #regexAll Select all scripts
  - `button` #regexOnBatch Switch the selected on [data-batch=regex]
  - `button` #regexOffBatch Switch the selected off [data-batch=regex]
  - `button` #regexMoveBatch Move the selected to a preset, or share them [data-batch=regex]
  - `button` #regexExportBatch Export the selected [data-batch=regex]
  - `button` #regexDelete Delete selected scripts
  - `input:file` #regexImport 

#### Panel: together

- **Together**
  - `button`  More
  - `select` #tgWhich Which chat
  - `button` #tgOpen Open it to friends
- **The link**
  - `input:text` #tgLink The join link
  - `button` #tgCopy Copy the link
- **Where they reach you**
  - `button` #tgDoor Open the door
  - `input:checkbox` #tgHost Answer the network directly
  - `summary`  Use my own address instead
  - `input:text` #tgBase https://something.trycloudflare.com
- **What they hear**
  - `input:checkbox` #tgAmbience The scene's ambience (on by default)
  - `input:checkbox` #tgMusic This chat's music (off by default)
  - `input:checkbox` #tgVoice Voices, read aloud (off by default)
- **Who is here**
  - `input:checkbox` #tgTurns Take it in turns
  - `button` #tgClose Close the table

#### Panel: connection

- **Connection**
  - `button`  More
  - `select` #provider Provider
  - `input:url` #custom_base https://example.com/v1
  - `select` #custom_format Sends as OpenAI-compatible — /chat/completions Anthropic messages — /messages OpenAI respo — options: OpenAI-compatible — /chat/completions, Anthropic messages — /messages, OpenAI responses — /responses
  - `input:password` #api_key API key
  - `button` #modelBtn Choose a model
  - `button` #testBtn Test connection
  - `button` #saveSettings Save settings
  - `summary`  VoiceElevenLabs: calls, and reading messages aloud
  - `input:password` #key_elevenlabs ElevenLabs key
  - `select` #voice_default Characters' voice
  - `select` #voice_narrator Narrator's voice
  - `select` #voice_user Your voice
  - `select` #voice_tts_model Model
  - `select` #voice_stability Steadiness The voice's own setting Expressive — more feeling, varies more Balanced Steady  — options: The voice's own setting, Expressive — more feeling, varies more, Balanced, Steady — even from line to line, Very steady — can sound flat
  - `select` #voice_reads Reads What they say aloud Everything — the telling too — options: What they say aloud, Everything — the telling too
  - `input:range` #voice_pause A pause this long ends what you say
  - `input:checkbox` #voice_interrupt Speaking over a reply stops it — best with headphones
  - `button` #voiceTest Hear the voice
  - `summary`  ComputerOpening this library from your computer or another device
- **Use this library from your computer**
  - `input:checkbox` #deskOn Let my computer in
- **Reaching this Hearth**

#### Panel: world

- **Story World**

#### Panel: behavior

- **Behavior**
  - `button`  More
  - `input:checkbox` #dice_enabled Let every character roll dice
  - `input:checkbox` #scene_follows Let the room follow the story
  - `input:checkbox` #confirm_deletes Ask before deleting anything
- **Long chats**
  - `input:checkbox` #summary_suggest Offer to sum up and carry on
  - `input:range` #summary_at Offer once a chat reaches
  - `input:range` #summary_size Length of the recap

#### Panel: data

- **Import and export**
  - `button`  More
- **Bring in your SillyTavern library**
  - `button` #browseBtn Find my SillyTavern folder
  - `input:file` #looseImport Or pick files by hand
- **Your own backup**
  - `button` #exportBtn Download everything as a zip
  - `input:checkbox` #exportKeys Include my API keys (default off: the backup leaves keys and live invitations out; I-S1)
- **Recently deleted**
  - `button` #binPurge Empty the bin permanently
- **Start over**
  - `button` #wipeBtn Delete all my data

#### Panel: table

- **The table**
  - `button`  More
  - `button` #modeCard Tabletop modeSheets, classes and a narrator who rolls
- **At the table**
  - `select` #tabletop_difficulty How hard it is
  - `select` #tabletop_swipes Swipes at the table None — what happened, happened Three Five Ten — options: None — what happened, happened, Three, Five, Ten
  - `input:checkbox` #tabletop_preset Use the table's own preset
  - `input:checkbox` #tabletop_edits Let turns be rewritten or removed

#### Panel: extensions

- **Extensions**
  - `button`  More
  - `input:text` #extUrl Repository address
  - `button` #extInstall Install
  - `button` #extAdd Write a new extension
  - `button` #extImportBtn Import an extension
  - `input:file` #extImport 

#### Dialog: #sheetDialog

  - `button` #fsClose Close

#### Dialog: #extDialog

- **Extension**
  - `input:text` #extName Name
  - `input:text` #extDesc What it does
  - `textarea` #extClient hearth.on('message:render', (el, msg) => { ... })
  - `textarea` #extServer hearth.on('reply:after', text => text.replace(/  +/g, ' '))
  - `button`  Cancel
  - `button`  Save

#### Dialog: #loreWelcome

- **A Record of This Tale**
  - `input:text` #storyName The night the lamp failed
  - `input:radio`  Begin a new chronicle
  - `input:text` #loreNewName Begin a new chronicle
  - `input:radio`  Add to one you already keep
  - `select` #loreExistingSel Add to one you already keep
  - `input:radio`  Keep no record of this one
  - `button` #loreWelcomeGo Very well

#### Dialog: #tableDialog

- **The table**
- **Who is playing**
- **Your character**
  - `button` #tableMake Make your character
  - `summary`  Your passport
  - `input:text` #tablePass Your passport
  - `button` #tablePassCopy Copy your passport
  - `input:text` #tablePassIn Paste a passport
  - `button` #tablePassGo Use this passport
  - `button` #tableDone Close

#### Dialog: #kitDialog

- **Write a class**
  - `button`  Cancel
  - `button`  Save

#### Dialog: #voicesDialog

- **Voices**
  - `button` #voicesDone Done

#### Dialog: #chooseDialog

- **Choose**
  - `button` #chooseNo Cancel

#### Dialog: #askDialog

- **Are you sure?**
  - `input:text` #askInput 
  - `button` #askNo Cancel
  - `button` #askYes Delete

#### Dialog: #rollDialog

- **The roll log**
  - `button` #rollClose Close

#### Dialog: #campaignDialog

- **What are we playing?**
- **From a memory book**
  - `select` #campBook Which memory book
  - `button` #campBookGo Write one
  - `button` #campOwn Build your own
  - `button` #campNone Nothing set — just begin
- **Build your own**
  - `input` #camp_title A Debt in Greywater
  - `textarea` #camp_premise Where everyone is, what the trouble is, and what nobody is saying.
  - `button` #campWrite Write it out for me
  - `textarea` #camp_theme Warm and small-scale. Funny until it isn't. Cold and mounting.
- **How long**
  - `textarea` #camp_opening What the narrator should put in front of you first. Leave it blank and it will choose.
- **Things that may be out there**
  - `input` #camp_beast Wolves, ordinary and hungry
- **Books this game draws on**
  - `textarea` #camp_notes No romance. Lots of weather. Let me be terrible at this.
  - `button` #campBack Back
  - `button` #campRoll Dream one up
  - `button` #campBegin Begin

#### Dialog: #bringDialog

- **Bring someone to the table**
  - `input:search` #bringSearch Search characters
  - `button` #bringDone Done

#### Dialog: #charDialog

- **New character**
  - `button` #c_facebtn Change
  - `button` #c_facedraw Draw one
  - `button` #c_faceclear Remove picture
  - `input:file` #c_facefile 
  - `input` #c_name Name
  - `textarea` #c_description Description
  - `textarea` #c_personality Personality
  - `textarea` #c_scenario Scene
  - `textarea` #c_first Opening message
  - `select` #c_voice Voice
  - `details` #c_settings Character settings (D-0034): `select` #c_carefulness Carefulness, `select` #c_candour Discretion — the card's own, across stories; `input` Lives at (this story's home; D-0050)
  - `button` #c_cardBookBtn Bring it in
  - `button`  Cancel
  - `button`  Save
  - `button` #toastUndo Undo
  - `button`  What is being sent [data-act=inspect]
  - `button`  The roll log [data-act=rolls]
  - `button`  The campaign [data-act=campaign]
  - `button`  Author's note [data-act=note]
  - `button`  Chat settings [data-act=scene]
  - `button`  Where this story forked [data-act=tree]
  - `button` #ownNotesRow Give this branch its own notes [data-act=ownnotes]
  - `button`  Actors [data-act=cast]
  - `button`  Manage chat files [data-act=files]
  - `button`  Carry on in a new chat [data-act=carry]
  - `button`  Start a new chat [data-act=new]
  - `button`  Close this chat [data-act=close]
  - `button` #msgBarAll Select all
  - `button` #msgBarDelete Delete
  - `button` #msgBarDone Done

#### Dialog: #inspectDialog
- "Preset macros" list (only with a macro-using preset): what the preset's macros could not do, by block (D-0049)

- **What is being sent**
  - `button` #i_close Close

#### Dialog: #bookDialog

  - `input` #b_name Lorebook name
  - `button` #b_close Close
  - `input:search` #b_search Filter entries
  - `button` #b_addRecap Add a recap
  - `button` #b_add Add an entry
  - `button` #b_save Save

#### Dialog: #apocDialog

  - `input` #ap_name Story name
  - `button`  Randomize the story's name [data-rand=name]
  - `button` #ap_close Close
  - `textarea` #ap_premise Where it starts, and roughly where it is meant to go.
  - `button`  Randomize the premise [data-rand=premise]
  - `select` #ap_steering How hard the plan steers Gentle Guided Firm — options: Gentle, Guided, Firm
  - `button` #ap_addChapter Add a chapter
  - `button` #ap_save Save

#### Dialog: #sceneDialog

- **Chat settings**
- **Persona for this chat**
  - `input:checkbox` #s_persona_default Also make this the default persona for this character
- **Wallpaper**
- **Gilt**
- **What it sounds like**
- **Music**
  - `input:checkbox` #musicShuffle Shuffle
  - `button` #musicAdd Add music…
  - `input:file` #musicFiles 
- **The tale it follows**
  - `select` #sceneTale The story this chat follows
  - `button` #sceneTaleFind Find where the story is
  - `button` #sceneTalePick Pick the scene…
  - `button` #sceneTaleSkip Skip this scene
  - `button` #sceneTaleDone Scene done — on to the next
- **Notes this chat keeps**
  - `select` #sceneNotes The lorebook this chat's notes go into
  - `button` #sceneCancel Cancel
  - `button` #sceneSave Save

#### Dialog: #filesDialog

- **Chat files**
  - `button` #filesCarry Carry on in a new chat
  - `input:file` #chatImport Import a chat
  - `button` #filesClose Close

#### Dialog: #newGroupDialog

- **New group chat**
  - `input:text` #ng_title Left to the room's own name if you leave this blank
  - `textarea` #ng_scenario The shared premise everyone in the scene is standing in. Replaces each character's own sce
  - `input:text` #ng_search Search characters…
  - `button`  Cancel
  - `button` #ng_create Create

#### Dialog: #castDialog

- **Actors**
  - `button`  Voices › [data-cast-voices=None]
  - `input:text` #room_search Search characters…
  - `textarea` #roomScenario The shared premise everyone in the scene is standing in. Replaces each character's own sce
  - `select` #roomTurns Who answers when you sendThe quietest — whoever has spoken leastDown the list, in orderThe — options: The quietest — whoever has spoken least, Down the list, in order, The first one named in the latest message
  - `button`  Done

#### Dialog: #blockDialog

  - `button` #bd_back Back
  - `input` #bd_name Block name
  - `button` #bd_done Done
  - `select` #bd_role Role System User Assistant — options: System, User, Assistant
  - `input:checkbox` #bd_on Enabled
  - `textarea` #bd_text What this block says. {{char}} and {{user}} work.

#### Dialog: #spellDialog

  - `button` #sp_back Back
  - `input` #sp_name Spell name
  - `button` #sp_save Save
  - `button`  Spell [data-sp=spell]
  - `button`  Targets [data-sp=targets]
  - `button`  Behaviour [data-sp=behaviour]
  - `button`  Conditions [data-sp=conditions]
  - `button`  Raw JSON [data-sp=raw]
  - `button`  Test [data-sp=test]
- **The spell**
  - `textarea` #sp_find /<status>([\s\S]*?)<\/status>/g
  - `button`  g · all [data-flag=g]
  - `button`  i · any case [data-flag=i]
  - `button`  m · lines [data-flag=m]
  - `button`  s · dot-all [data-flag=s]
  - `button`  u · unicode [data-flag=u]
  - `textarea` #sp_replace $1, {{match}}, {{char}} and {{user}} work here.
  - `textarea` #sp_trim One per line
- **Where it works**
  - `input:checkbox` #sp_display On what is shown
  - `input:checkbox` #sp_prompt On what is sent
  - `summary`  Story World's readers (#sp_systemsFold; open when any is ticked)
  - `input:checkbox` [data-system=steward] The Steward
  - `input:checkbox` [data-system=offstage] The Offstage
  - `input:checkbox` [data-system=takes] Scene reactions
  - `input:checkbox` [data-system=notes] Auto-lore notes
- **Which messages**
  - `input:checkbox`  Your messages [data-place=1]
  - `input:checkbox`  Replies [data-place=2]
  - `summary`  SillyTavern-only targets
  - `input:checkbox`  Slash commands [data-place=3]
  - `input:checkbox`  World info [data-place=5]
  - `input:checkbox`  Reasoning [data-place=6]
- **Belongs to**
  - `select` #sp_owner Owner
- **Transformation**
  - `input:checkbox` #sp_enabled Enabled
  - `select` #sp_substitute Names in the find pattern Leave {{char}} and {{user}} as written Fill them in Fill them in — options: Leave {{char}} and {{user}} as written, Fill them in, Fill them in, escaped
  - `input:checkbox` #sp_runOnEdit Run on edit
- **Advanced conditions**
  - `input:number` #sp_min any
  - `input:number` #sp_max any
- **Order**
  - `button` #sp_up Run earlier
  - `button` #sp_down Run later
- **Raw JSON**
  - `textarea` #sp_raw 
  - `button` #sp_rawReset Reset
  - `button` #sp_rawApply Apply
- **Test chamber**
  - `textarea` #tc_text Paste a message to try it on.
  - `select` #tc_where As Shown Sent — options: Shown, Sent
  - `select` #tc_role From A reply You — options: A reply, You
  - `input:number` #tc_depth Depth
  - `input:checkbox` #tc_pipe With every active spell
  - `input` #tc_char {{char}}
  - `input` #tc_user {{user}}
- **Matches**
- **Result**
- **After every active spell**

#### Dialog: #noteDialog

- **Author's note**
  - `textarea` #n_text Keep the pace slow. Akira is hiding something about the letter.
  - `input:number` #n_depth Depth
- **Default note**
  - `input:checkbox` #use_default_note Use the default note in this and every chat
  - `textarea` #default_author_note Write in past tense. Never speak for {{user}}.
  - `button`  Cancel
  - `button`  Save

#### Dialog: #fsDialog

- **Find your SillyTavern folder**
  - `input:text` #fsPath Folder path
  - `button` #fsCancel Cancel
  - `button` #fsUse Import from here

#### Dialog: #modelDialog

- **Choose a model**
  - `input:search` #modelSearch Filter by name
  - `button` #modelCustom Type one instead
  - `button` #modelClose Close

#### Dialog: #personaDialog

- **New persona**
  - `button` #p_facebtn Change
  - `button` #p_facedraw Draw one
  - `button` #p_faceclear Remove picture
  - `input:file` #p_facefile 
  - `input` #p_name Name
  - `textarea` #p_description How characters see you
  - `button`  Cancel
  - `button`  Save

#### Dialog: #avatarDialog

- **Draw a face**
  - `button` #avRandom Surprise me
  - `summary`  Art packs
  - `button` #avPackAdd Install a pack
  - `button` #avTemplate Drawing template
  - `input:file` #avPackFile 
  - `button`  Cancel
  - `button`  Use this face

#### Dialog: #callDialog

  - `button` #callMute Mute
  - `button` #callTalk Done talking [data-does=send]
  - `button` #callEnd End call


---

## 5 · Popup menus

| Menu | Opened from | Items |
|---|---|---|
| Preset | ⋯ on a preset row (Presets) | Use this preset · Prompt blocks · Regex · Rename · Duplicate · Load its values into the fields · Export for SillyTavern · Export as a Hearth file · Delete |
| Prompt block | ⋯ on a block (Presets → Prompt blocks) | Open · Move up · Move down · Move to the top · Move to the bottom · Duplicate · Remove |
| Regex script | ⋯ on a script (Regex) | Edit · Test · Duplicate · Run earlier · Run later · Export for SillyTavern · Delete |

Everything else that looks like a menu is a sheet or dialog (chat options, the `+` tray, the launcher) and is listed in §1 and §3.


---

## 6 · Settings (96 keys in `DEFAULTS`)

"Exposed" means a control in the page sets it. "no" is not necessarily a gap: API keys are set through the provider field, `mode` through the title and the Tabletop card, `message_style` and `theme_vars` through Look. **Genuine gaps** are called out after the table.

| key | default | exposed in UI | where |
|---|---|---|---|
| `provider` | `openrouter` | yes | control #provider |
| `model` | `anthropic/claude-sonnet-4.5` | yes | set from app.js |
| `key_openrouter` | `` | no |  |
| `key_nanogpt` | `` | no |  |
| `key_elevenlabs` | `` | yes | control #key_elevenlabs |
| `key_google` | `` | no |  |
| `key_anthropic` | `` | no |  |
| `key_custom` | `` | no |  |
| `custom_base` | `` | yes | control #custom_base |
| `custom_format` | `openai` | yes | control #custom_format |
| `page_faces` | `0` | yes | control #page_faces |
| `guided_persona` | `[]` | no |  |
| `guided_character` | `[]` | no |  |
| `tabletop_difficulty` | `faircount` | yes | control #tabletop_difficulty |
| `scene_follows` | `0` | yes | control #scene_follows |
| `persona_name` | `You` | no |  |
| `persona_description` | `` | no |  |
| `temperature` | `1.0` | yes | control #temperature |
| `max_tokens` | `1200` | yes | control #max_tokens |
| `context_tokens` | `16000` | yes | control #context_tokens |
| `top_p` | `1.0` | yes | control #top_p |
| `min_p` | `0` | yes | control #min_p |
| `repetition_penalty` | `1.0` | yes | control #repetition_penalty |
| `frequency_penalty` | `0` | yes | control #frequency_penalty |
| `presence_penalty` | `0` | yes | control #presence_penalty |
| `stream` | `1` | yes | control #stream |
| `reasoning_effort` | `` | yes | control #reasoning_effort |
| `wallpaper` | `` | yes | control #wallpaper |
| `message_style` | `banner` | no |  |
| `banner_width` | `150` | yes | control #banner_width |
| `bleed` | `1` | yes | control #bleed |
| `measure` | `40` | yes | control #measure |
| `fade_start` | `55` | yes | control #fade_start |
| `plate_blur` | `14` | yes | control #plate_blur |
| `plate_opacity` | `0.78` | yes | control #plate_opacity |
| `tuck` | `0.08` | no |  |
| `show_stats` | `1` | yes | control #show_stats |
| `dice_enabled` | `0` | yes | control #dice_enabled |
| `mode` | `story` | no |  |
| `tabletop_swipes` | `3` | yes | control #tabletop_swipes |
| `tabletop_edits` | `0` | yes | control #tabletop_edits |
| `tabletop_preset` | `1` | yes | control #tabletop_preset |
| `tabletop_persona` | `` | no |  |
| `show_cutoff` | `0` | yes | control #show_cutoff |
| `sound` | `0` | yes | control #sound |
| `custom_css` | `` | yes | control #custom_css |
| `confirm_deletes` | `1` | yes | control #confirm_deletes |
| `default_author_note` | `` | yes | control #default_author_note |
| `use_default_note` | `1` | yes | control #use_default_note |
| `lore_scan_depth` | `4` | yes | control #lore_scan_depth |
| `auto_lore_every` | `20` | yes | control #auto_lore_every |
| `steward_provider` | `` | yes | set from app.js |
| `steward_model` | `` | yes | set from app.js |
| `steward_on` | `1` | yes | set from app.js |
| `steward_every` | `4` | yes | set from app.js |
| `steward_ask_days` | `7` | yes | set from app.js |
| `steward_room_learned` | `` | yes | learned, no control (D-0040) |
| `room_thinking_out` | `` | yes | learned, no control (D-0041) |
| `steward_max_tokens` | `` | yes | no control (D-0040) |
| `tracker_source` | `hearth` | yes | set from app.js |
| `heraldry_contrast` | `1` | yes | set from app.js |
| `heraldry_style` | `auto` | yes | set from app.js |
| `voice_default` | `` | yes | control #voice_default |
| `voice_narrator` | `` | yes | control #voice_narrator |
| `voice_reads` | `speech` | yes | control #voice_reads |
| `voice_tts_model` | `eleven_flash_v2_5` | yes | control #voice_tts_model |
| `voice_stability` | `` | yes | control #voice_stability |
| `voice_user` | `` | yes | control #voice_user |
| `voice_stt_model` | `scribe_v3` | no |  |
| `voice_pause` | `1.2` | yes | control #voice_pause |
| `voice_interrupt` | `0` | yes | control #voice_interrupt |
| `apocrypha_blind` | `0` | yes | set from app.js |
| `story_world` | `1` | yes | set from app.js |
| `offstage_level` | `balanced` | yes | set from app.js |
| `offstage_protection` | `fair` | yes | set from app.js |
| `offstage_per_day` | `4` | yes | set from app.js |
| `news_reach` | `50` | yes | set from app.js |
| `news_wrong` | `1` | yes | set from app.js |
| `offstage_provider` | `` | yes | set from app.js |
| `offstage_model` | `` | yes | set from app.js |
| `takes_provider` | `` | yes | Story World settings (A11) |
| `takes_model` | `` | yes | Story World settings (A11) |
| `notes_provider` | `` | yes | control #notes_provider (A11) |
| `notes_model` | `` | yes | control #notes_model (A11) |
| `gossip_level` | `natural` | yes | set from app.js |
| `offstage_threat_ask` | `0` | yes | set from app.js |
| `goal_archive` | `1` | yes | set from app.js |
| `show_trackers` | `0` | yes | set from app.js |
| `tracker_keep` | `4` | yes | set from app.js |
| `tracker_keep_st` | `31` | yes | set from storyworld.js; used while the active preset came from SillyTavern |
| `st_globals` | (unset) | no | SillyTavern global variables, written by generate (D-0049) |
| `gossip_distortion` | `15` | yes | set from app.js |
| `gossip_misinfo` | `1` | yes | set from app.js |
| `gossip_decay` | `10` | yes | set from app.js |
| `auto_lore_scope` | `since` | yes | control #auto_lore_scope |
| `lore_budget` | `8000` | yes | control #lore_budget |
| `summary_suggest` | `1` | yes | control #summary_suggest |
| `summary_at` | `20000` | yes | control #summary_at |
| `summary_size` | `300` | yes | control #summary_size |
| `radius` | `10` | yes | control #radius |
| `avatar_size` | `56` | yes | control #avatar_size |
| `overlay_opacity` | `0.72` | yes | control #overlay_opacity |
| `glow_opacity` | `0.20` | yes | control #glow_opacity |
| `font_scale` | `1` | yes | control #font_scale |
| `theme_vars` | `{}` | no |  |

Keys the server reads that are not in DEFAULTS (2): `host_key`, `scene_takes`


**Settings with no control (genuine gaps):**
- `scene_takes`: read by the server (`index.ts` ~5477) to switch off the in-scene reactions. It is not in `DEFAULTS` and has no control, so the only way to stop them is to turn Story World off entirely.
- `voice_stt_model`: the speech-to-text model for calls. The text-to-speech model has a picker; this one does not.
- `persona_name`, `persona_description`: legacy single-persona fields, superseded by the persona library. Still read as fallbacks.
- `tabletop_persona`: set by the app when you take a seat at the table, not by a control. Intended.

---

## 7 · Server routes

235 routes in 45 groups (I-D5 added `POST /api/kits/:id/reset`). Bin rows (`#binList`, built at runtime) now carry Restore, As it came (built-in classes and races) and Delete for good.

- **settings** (2): `GET /api/settings`, `PUT /api/settings`
- **voice** (7): `GET /api/voice/status`, `GET /api/voice/cast`, `GET /api/voice/models`, `GET /api/voice/voices`, `POST /api/voice/lines`, `POST /api/voice/speak`, `POST /api/voice/hear`
- **test** (1): `POST /api/test`
- **characters** (11): `GET /api/characters/:id`, `GET /api/characters`, `PUT /api/characters/:id/world`, `POST /api/characters`, `PUT /api/characters/:id`, `DELETE /api/characters/:id`, `POST /api/characters/:id/default-persona`, `POST /api/characters/delete`, `GET /api/characters/:id/export`, `POST /api/characters/:id/avatar`, `POST /api/characters/:id/card-book`
- **kits (bin):** `POST /api/kits/:id/reset` (I-D5)
- **cast** (2): `GET /api/cast/elsewhere`, `GET /api/cast`
- **chats** (57): `GET /api/chats`, `POST /api/chats`, `GET /api/chats/:id`, `DELETE /api/chats/:id`, `PUT /api/chats/:id`, `GET /api/chats/:id/export`, `POST /api/chats/import`, `POST /api/chats/group`, `GET /api/chats/:id/members`, `POST /api/chats/:id/members`, `POST /api/chats/:id/auto`, `POST /api/chats/:id/turns`, `POST /api/chats/:id/stop`, `GET /api/chats/:id/running`, `POST /api/chats/:id/generate`, `PUT /api/chats/:id/music`, `POST /api/chats/delete`, `POST /api/chats/:id/carry-on`, `POST /api/chats/:id/inspect`, `GET /api/chats/:id/apocrypha`, `GET /api/chats/:id/chronicle`, `POST /api/chats/:id/chronicle`, `PUT /api/chats/:id/calendar`, `GET /api/chats/:id/factions/:key/arms.svg`, `GET /api/chats/:id/offstage`, `POST /api/chats/:id/offstage/goal`, `POST /api/chats/:id/offstage/trait`, `GET /api/chats/:id/offstage/traits`, `POST /api/chats/:id/offstage/person`, `POST /api/chats/:id/offstage/dead`, `POST /api/chats/:id/offstage/goal/:goal`, `GET /api/chats/:id/offstage/news`, `POST /api/chats/:id/offstage/news/:news`, `DELETE /api/chats/:id/offstage/goal/:goal`, `POST /api/chats/:id/offstage/goals/clear`, `POST /api/chats/:id/offstage/whispers/tidy`, `POST /api/chats/:id/offstage/whispers/plant`, `POST /api/chats/:id/offstage/whispers/plant/:of/withdraw`, `POST /api/chats/:id/offstage/run`, `POST /api/chats/:id/offstage/stir`, `POST /api/chats/:id/steward/now`, `GET /api/chats/:id/steward`, `POST /api/chats/:id/steward/history`, `GET /api/chats/:id/own-notes`, `POST /api/chats/:id/own-notes`, `PUT /api/chats/:id/apocrypha`, `POST /api/chats/:id/apocrypha/advance`, `POST /api/chats/:id/apocrypha/locate`, `PUT /api/chats/:id/autolore`, `GET /api/chats/:id/autolore`, `GET /api/chats/:id/lore`, `PUT /api/chats/:id/campaign`, `GET /api/chats/:id/rolls`, `GET /api/chats/:id/npcs`, `DELETE /api/chats/:id/fight`, `PUT /api/chats/:id/fight/turn`, `PUT /api/chats/:id/location`, `POST /api/chats/:id/roll`, `GET /api/chats/:id/spells` (D-0057)
- **messages** (5): `POST /api/messages/delete`, `DELETE /api/messages/:id`, `POST /api/messages/:id/swipe`, `PUT /api/messages/:id`, `POST /api/messages/:id/branch`
- **import** (5): `POST /api/import/settings`, `POST /api/import/characters`, `POST /api/import/persona-files`, `POST /api/import/presets`, `POST /api/import/backup`
- **avatar** (3): `GET /api/avatar/packs`, `POST /api/avatar/packs`, `DELETE /api/avatar/packs/:id`
- **music** (5): `GET /api/music`, `POST /api/music`, `PUT /api/music/:id`, `DELETE /api/music/:id`, `GET /api/music/:id/play`
- **wallpaper** (2): `POST /api/wallpaper`, `DELETE /api/wallpaper`
- **wallpapers** (2): `POST /api/wallpapers/delete`, `GET /api/wallpapers`
- **search** (1): `GET /api/search`
- **recent** (1): `GET /api/recent`
- **models** (2): `GET /api/models` (a provider's model list), `GET /api/model-overview` (which model each system uses, A11)
- **personas** (10): `POST /api/personas/delete`, `GET /api/personas/:id/export`, `GET /api/personas`, `GET /api/personas/elsewhere`, `PUT /api/personas/:id/world`, `POST /api/personas`, `PUT /api/personas/:id`, `POST /api/personas/:id/activate`, `DELETE /api/personas/:id`, `POST /api/personas/:id/avatar`
- **undo** (1): `POST /api/undo`
- **bin** (2): `GET /api/bin`, `POST /api/bin/purge`
- **wipe** (1): `POST /api/wipe`
- **backup** (1): `GET /api/backup/export`
- **presets** (14): `GET /api/presets/:id/export`, `GET /api/presets` (each with `st_kind`), `GET /api/presets/:id/compat`, `POST /api/presets/:id/original`, `POST /api/presets`, `PUT /api/presets/:id`, `POST /api/presets/:id/rename`, `POST /api/presets/:id/duplicate`, `GET /api/presets/:id/kept`, `POST /api/presets/:id/sampling`, `POST /api/presets/:id/activate`, `POST /api/presets/none`, `DELETE /api/presets/:id`, `POST /api/presets/delete`
- **lorebooks** (9): `GET /api/lorebooks/:id/export`, `GET /api/lorebooks`, `POST /api/lorebooks`, `GET /api/lorebooks/elsewhere`, `PUT /api/lorebooks/:id/world`, `PUT /api/lorebooks/:id`, `DELETE /api/lorebooks/:id`, `POST /api/lorebooks/delete`, `POST /api/lorebooks/:id/link`
- **apocrypha** (7): `GET /api/apocrypha`, `POST /api/apocrypha`, `PUT /api/apocrypha/:id`, `DELETE /api/apocrypha/:id`, `POST /api/apocrypha/import`, `GET /api/apocrypha/:id/export`, `POST /api/apocrypha/write`
- **download** (2): `POST /api/download`, `GET /api/download/:token`
- **calendars** (1): `GET /api/calendars`
- **chronicle** (6): `POST /api/chronicle/:id/correct`, `POST /api/chronicle/:id/undo`, `POST /api/chronicle/:id/restore`, `POST /api/chronicle/:id/accept`, `POST /api/chronicle/:id/reveal`, `POST /api/chronicle/:id/hide`
- **charges** (3): `GET /api/charges/own`, `POST /api/charges/own`, `DELETE /api/charges/own/:id`
- **tabletop** (4): `POST /api/tabletop/narrator`, `GET /api/tabletop/classes`, `GET /api/tabletop/races`, `GET /api/tabletop/difficulties`
- **kits** (6): `GET /api/kits`, `POST /api/kits`, `PUT /api/kits/:id`, `DELETE /api/kits/:id`, `POST /api/kits/import`, `GET /api/kits/export`
- **campaigns** (4): `GET /api/campaigns`, `GET /api/campaigns/dream`, `POST /api/campaigns/write`, `POST /api/campaigns/from-book`
- **sheets** (5): `GET /api/sheets/:ownerId`, `POST /api/sheets/:ownerId/roll`, `PUT /api/sheets/:ownerId`, `POST /api/sheets/:ownerId/check`, `DELETE /api/sheets/:ownerId`
- **npcs** (2): `PUT /api/npcs/:id`, `DELETE /api/npcs/:id`; `GET /api/characters/:id/people`
- **dice** (1): `POST /api/dice`
- **extensions** (6): `GET /api/extensions`, `POST /api/extensions`, `PUT /api/extensions/:id`, `POST /api/extensions/install`, `DELETE /api/extensions/:id`, `POST /api/extensions/delete`
- **regex** (13): `GET /api/regex`, `POST /api/regex/import`, `POST /api/regex`, `PUT /api/regex/:id`, `POST /api/regex/:id/duplicate`, `POST /api/regex/reorder`, `POST /api/regex/enable`, `POST /api/regex/assign`, `GET /api/regex/export`, `POST /api/regex/test`, `POST /api/regex/:id/toggle`, `DELETE /api/regex/:id`, `POST /api/regex/delete`
- **fs** (2): `GET /api/fs/list`, `GET /api/fs/places`
- **shares** (8): `GET /api/shares`, `POST /api/shares`, `PUT /api/shares/:id/turns`, `PUT /api/shares/:id/sharing`, `PUT /api/shares/:id/chat`, `DELETE /api/shares/:id`, `GET /api/shares/:id/live`, `DELETE /api/shares/:id/players/:pid`
- **host-link** (1): `GET /api/host-link`
- **hosting** (2): `GET /api/hosting`, `PUT /api/hosting`
- **door** (3): `GET /api/door`, `POST /api/door`, `DELETE /api/door`
- **table** (18): `GET /api/table/music/:id/play`, `POST /api/table/voice/lines`, `POST /api/table/voice/speak`, `GET /api/table/world`, `GET /api/table/state`, `PUT /api/table/me`, `GET /api/table/me`, `POST /api/table/leave`, `POST /api/table/say`, `POST /api/table/pass`, `GET /api/table/classes`, `GET /api/table/races`, `POST /api/table/roll-sheet`, `PUT /api/table/sheet`, `GET /api/table/passport`, `POST /api/table/passport`, `POST /api/table/roll`, `GET /api/table/live`
- **(outside /api) join** (1): `GET /join/:token`
- **pair** (2): `POST /api/pair/start`, `DELETE /api/pair`
- **(outside /api) pair** (1): `POST /pair`
- **(outside /api) host** (1): `GET /host/:key`
