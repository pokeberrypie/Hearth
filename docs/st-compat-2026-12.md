# SillyTavern compatibility: state and evidence (December 2026)

**Status: partial.** The macro engine (Steps 1–2) is approved and complete as a stage (author, 20 Dec). Full SillyTavern preset compatibility is **not** complete; the remaining phases are below.

Running record for the approved workstream (`proposal-st-presets-2026-12.md`). Updated with each step.

## Reference

- SillyTavern **1.20.1**, upstream commit `591f1eb`, AGPL-3.0, run locally in a scratch directory (never vendored), with its experimental macro engine (on by default in that release) and a local stand-in model that returns a fixed reply. No credentials, no paid calls.
- Hearth's code is written from observed behaviour and the public documentation only. No upstream source is copied; Hearth stays MIT.
- Recorded answers live in `src/stmacro.fixtures.json`. A test re-evaluates every one.

## Step 1 · Macro engine (`src/stmacro.ts`) — implemented locally, tested

Corpus: 130 hand-written probes (every macro in upstream's registry, flags, scopes, escapes, legacy tags) and 1,200 grammar-fuzzed templates (three seeds) mixing blocks, variables, shorthand, comments, trim and unknown macros, evaluated in sequence so variable state carries across cases. Time and random cases are excluded from exact comparison and tested by rule with a fixed clock and generator.

| | Cases |
|---|---|
| Same text **and** same variables as SillyTavern | 1,253 |
| Different (pinned as recorded deviations) | 18 |

All 18 are malformed nesting that no shipped preset is known to use:
- a block opened inside another macro's argument (`{{.x ?? {{//}}…{{///}}}}`): upstream does not pair it there;
- an inline `{{if::c::x}}` followed later by a stray `{{/if}}`;
- unmatched closers across comment blocks;
- `{{user{{user}}}}`.

Global variables were not recorded by the reference harness; the fixture's starting globals are Hearth's own chain while matching the reference text.

### Upstream semantics worth knowing (all verified against the reference)

- Unknown macros stay as written, with their inner macros evaluated; the engine reports each as a warning.
- `{{if .a == on}}` is **not** a comparison: an `if` condition is a bare variable or bare macro name (optionally `!`), anything else is literal text and so true. Presets compare with a nested macro: `{{if {{.a == on}}}}`.
- Comment block content is evaluated (a `{{.x = 1}}` inside `{{//}}…{{///}}` runs).
- Arithmetic treats missing and empty as 0; text joined onto a zero drops the zero; `setvarkey` stores JSON text.
- Variables accumulate across swipes and regenerations upstream (no rollback). Hearth will deviate here (approved): see Step 2.

### Classification

`coverage()` lists every macro: **supported**, **equivalent** (answered from Hearth's own data, e.g. persona, card fields), or **unsupported** (`outlet`, `banned`, expressions, instruct-mode values, `hasExtension` → false). Unsupported macros produce a warning, never raw text reaching the model unannounced.

## Step 2 · In assembly (`src/stpreset.ts`, D-0049) — implemented locally, tested

- Enabled prompts evaluated in the preset's list order on one store, whenever any uses a macro beyond `{{char}}`/`{{user}}`; plain presets untouched (test: no state stored, no `compat`).
- Per-take variables: **schema level 13**, `messages.st_vars` (JSON array per swipe; additive, default ''). Swipe, regenerate and continue start from the take before; the deviation from upstream's accumulating store is approved and pinned by `stpreset.test.ts` (three takes of one reply all read `n = 1`; upstream would read 4).
- `/inspect` writes nothing (test: two inspections see the same state; no rows or globals written) and lists the warnings under "Preset macros".
- `tracker_keep_st`, default all, while a SillyTavern preset is active; the Story World slider swaps to it, saying fewer is Hearth's trimming. Seen at 390 px width.
- On the author's DEUS EX MACHINA 2.5 with the "Jaime Lester" chat (disposable copy, inspect only): no macro source sent; the "off" sections and their mentions gone; no warnings.

### Known gaps (next phases)

| Gap | Effect | Plan |
|---|---|---|
| ~~Card fields and the typed message~~ | Done: Step 3 | — |
| Injection position/depth, per-prompt messages, `# Name` headers | Order and roles differ from SillyTavern's request | Phase 3 (dropped at import today; the original JSON is kept only for presets imported as SillyTavern files) |
| The author's DEUS file is a Hearth export | Recognised (Step 3): `tracker_keep_st` applies. Injection data is still not in it | Attach the original `.json` in Generation › SillyTavern compatibility |
| ~~Continue in a new chat~~ | Done: Step 3 | — |
| Global variables | Not rolled back (as upstream) | By design |
| Malformed nesting (18 recorded cases) | Differs from upstream on templates no shipped preset is known to use | Pinned; revisit if a real preset hits one |

## Step 3 · Requirements 1–5 (20 Dec) — implemented locally, tested

Checked against the pinned reference (SillyTavern 1.20.1 against the recorder; scratchpad probes `s_card`, `s_card2`, `s_card3`, `s_msgs`).

**Upstream order within one generation, as observed:**
1. the typed message, at send;
2. the card's system prompt, examples, description, personality, persona, scenario, post-history instructions and creator notes;
3. the preset's prompts, in list order.

Inside a card field, the card macros (`{{description}}`, `{{personality}}`, `{{persona}}`, …) are empty. Inside a preset prompt they are the evaluated field.

| # | Requirement | What Hearth does | Tests |
|---|---|---|---|
| 1 | Recognise a Hearth-exported preset | **Derived, never stored:** `stKind` returns *original* (the file is kept), *recognised* (no file, but its prompts use SillyTavern macros, like the author's DEUS export) or *none*. A recognised copy is treated as a SillyTavern preset (the tracker count, the engine for typed text); nothing is rewritten and nothing is asked. Generation › SillyTavern compatibility lists "Kept in this copy" against "Only in the original file", and offers **Attach the original SillyTavern file** (`POST /presets/:id/original`). That keeps the copy's prompts, switches, order and sampling, and adds only the file's data. It refuses a file that is not the same preset (under half the copy's prompts found by identifier) and refuses a Hearth file. | `stpreset.test.ts` (6) |
| 2 | "Continue in a new chat" keeps variables | The carried last message holds the chat variables the story ended on. | `stpreset.test.ts` (2) |
| 3 | Rollback documented | In the compatibility section, for users, and below. | — |
| 4 | Warnings at import and in configuration | `stCheck`: the enabled prompts run once on an empty store, plus the file settings Hearth does not yet honour (prompts set inside the chat at a depth). It is given in the import result, shown under the import, and in Generation › SillyTavern compatibility. Seen at 390 px. | `stpreset.test.ts` (3) |
| 5 | Card fields and typed messages | The card fields are evaluated in upstream's order before the preset, and the preset continues from their state. `{{original}}` is kept in the card's system prompt and post-history instructions for the override, as upstream defers it. The typed message is evaluated at send, stored evaluated, and its state is kept on it. A new chat's greeting and alternates are evaluated, each swipe keeping its own state. All of this applies only where the engine is in use (a SillyTavern preset, or a preset or card with macros); otherwise text is kept as typed. | `stpreset.test.ts` (6), `presetmain.test.ts` |

**Rollback (requirement 3):**
- **Chat variables** (`{{.x}}`, `setvar`) belong to each take: the reply, its swipes, the typed message and the greeting. A swipe, regenerate, continue, edit, deleted message or branch starts from the variables as that point of the story left them.
- "Continue in a new chat" carries them over.
- **Global variables** (`{{$x}}`, `setglobalvar`) belong to no chat. They are never rolled back, as in SillyTavern.

**Compatibility deviation (accepted by the author, 21 Dec): evaluation frequency.** Upstream evaluates some text more than once per generation, so a counter there advances more than once a turn:
- scenario and personality again, for their format strings;
- a card field again wherever a prompt names it;
- the whole prompt again after each generation, in the prompt manager's token-count dry run.

Hearth evaluates each once per canonical take, the same principle as the per-take store. **This is a deviation, not a match:** a preset whose macros have side effects (`{{incvar}}`, `{{setvar}}` counting turns, `{{roll}}` stored in a variable) in a card field or format string ends a turn with different variable values from upstream's. The author accepted it on 21 Dec as preferable to imitating dry runs; it is listed under *Deviations* below.

**Out of scope here:**
- Group greetings: upstream evaluates only message 0.
- Messages typed by guests in Together.
- Swiping to an alternate greeting later (each alternate is evaluated at chat creation instead).

## Step 4 · Requirement 6, the prompt manager's layout (20 Dec) — implemented locally, tested (D-0052)

- **Reference.** Probe `s_layout` recorded upstream's request for one preset and chat in four variants (base 25 messages, squash 22, names 1 and names 2, 25 each). Hearth's request for the same preset and chat matches all four exactly, in role, name and text (`src/stlayout.test.ts`, kind: unit/route, differential). Generate sends what inspect shows.
- **Upstream layout, as recorded:** each prompt its own message with its role; card fields raw through the format strings; `[Example Chat]` and `example_user`/`example_assistant` system messages; `[Start a new Chat]` before the transcript, which opens on the greeting; in-chat prompts at their depth (high order first; within an order system, user, assistant, same-role ones joined by a newline; past the start, to the top); the prompts after the transcript in list order; squash merges consecutive unnamed system messages and skips empty ones, never the separators.
- **Hearth's native systems** keep their places (Story World after the transcript, Hearth's system text before `[Start a new Chat]`, lore and notes at their depths).
- **Checked on DEUS** (disposable library, pid 5230, commit bc7658d + this change, uncommitted tree; inspect only, no model call): 288 messages in upstream's layout, the system prompt empty.
- **Not yet upstream's (later phases):** the continue and impersonate nudges; World Info positions other than before/after; the group nudge (Hearth's own is kept). Anthropic gets a user opener and folded system turns because its API requires it.

## Step 5 · Continue and impersonate (21 Dec) — implemented locally, tested (D-0053)

- **Reference, probe `s_nudge`:** continue with the file's nudge and with the default, by prefill, three postfixes; impersonate with the file's prompt and with the default. All eight requests and the chat text after them match exactly (`src/stnudge.test.ts`, unit/route, differential).
- **Upstream, as recorded:** the continued message goes after the post-history, then the nudge as a system message; by prefill, the message is last and there is no nudge; the continuation is joined with the postfix either way. Impersonate: the history, the post-history, then the impersonation prompt; the result goes to the input box.
- **Not established:** Claude's `assistant_prefill` and `assistant_impersonation`. The reference's Claude source, pointed at the recorder through its reverse proxy, never sent a request; not built from assumption. Named in the preset's check.

## Step 6 · World Info (21 Dec) — implemented locally, tested (D-0054)

- **Reference, probe `s_wi`:** a book with an entry at every position, at-depth roles and orders, keyed entries and an author's note; with in-chat prompts at the same depth; with ties of order. All six requests match exactly (`src/stwi.test.ts`).
- **Upstream, as recorded:** entries at a position joined by a newline, lowest order first, ties higher uid first; positions 2/3 wrap the author's note; 5/6 are example blocks (text not written as dialogue leaves only a separator); at a depth, one message per role in the order assistant, user, system, each the in-chat prompts, then the author's note, then the entries; World Info and the note sit in the order-100 group whatever their own order.
- **Coexistence:** one activation for both layouts; Hearth's layout unchanged; the same entry text through two books sent once; Story World's records are not lore in the narrator's prompt.
- **Round trip:** a SillyTavern book exports with every position, role and unmodelled field (sticky, groups…) as it came in.
- **Kept, not acted on, said at import:** inclusion groups, timed effects, character filters, card and persona matching, generation triggers, vector matching, delay until recursion, outlets.
- **Fixed on the way:** an example line before any speaker's was sent as the character's; upstream drops it.

## Step 7 · Triggers, real presets and round trips (21 Dec) — implemented locally, tested (D-0055)

- **`injection_trigger`** (probe `s_trigger`): a prompt with a list of generation types is sent only for them, in the list or in the chat. Normal, continue, swipe and impersonate requests all match (`src/sttrigger.test.ts`). Hearth's modes map as reply/silent → normal, swipe, continue, impersonate.
- **A real preset, not only synthetic ones:** SillyTavern's bundled Default chat-completion preset (1.20.1), loaded unchanged into both with a full card (description, personality, scenario, examples) and persona: the request matches exactly (scratchpad differential; not committed, since the file and its prompt texts are SillyTavern's content). It is the only chat-completion preset SillyTavern bundles. **The author's DEUS file was not available in the sandbox** (only Hearth's copy without the original), so a DEUS differential needs the file.
- **Round trips** (`src/sttrip.test.ts`): a file with every preset-level setting and sampling field set exports as itself (prompts with placement, triggers and override locks; order; settings); re-importing the export, Hearth's own format, and a Hearth copy given its original file back each send exactly the original's request, generation parameters included.
- **Generation parameters sent** (code + stubbed requests): temperature, top P, response length, frequency and presence penalties, min P, repetition penalty, streaming, reasoning effort. **Kept and exported but not sent:** top K, top A, seed, logit bias (I-W32).

## Step 8 · Regex scripts and the macro engine (22 Dec) — implemented, tested (D-0057, I-W34)

Found on the author's phone with DEUS V5: the tripwire display script fired on every reply. Prompt- and display-side scripts now go through the engine as upstream's do; differential against probe `s_regex`. Deviations (run count, display-side variables) in D-0057.

## Provider transformations (accepted, 21 Dec)

Where an API cannot carry SillyTavern's request as it is, Hearth reshapes it at the wire (`providers.ts`), and only there; what `/inspect` shows is the request before reshaping.

| Wire | What changes | Why |
|---|---|---|
| OpenAI-compatible chat completions (OpenRouter, NanoGPT, custom, local) | Nothing: system turns, roles and `name` as laid out. | The format SillyTavern's request is made in. |
| OpenAI Responses | `name` dropped (with `names_behavior` 1 the names are lost; 2 keeps them in the text). | The Responses input has no name field. |
| Anthropic | Leading system messages become the system prompt; later ones are sent as user turns; consecutive same-role turns are joined with a blank line; a user turn "(begin the scene)" opens a conversation that starts with the greeting; `name` dropped. Temperature and top P are not sent while extended thinking is on. | Messages carry only user and assistant turns, must start with a user turn and alternate; thinking forbids those samplers. SillyTavern's own Claude conversion is similar but was not recorded (its Claude path could not be driven through the recorder), so this is Hearth's reading, not a match. |

## Deviations (all recorded; none hidden)

1. **Evaluation frequency:** once per canonical take, not repeatedly in dry runs (accepted 21 Dec; see Step 3).
2. **Malformed templates:** 18 recorded differences, all malformed nesting; pinned, not pursued (Step 1).
3. **Provider transformations** above.
4. **Claude prefill** (`assistant_prefill`, `assistant_impersonation`) not sent; upstream's behaviour not recorded (Step 5).
5. **World Info:** scan depth is Hearth's setting; budget and recursion limits are Hearth's; inclusion groups, timed effects, filters, card matching, generation triggers, vectors, outlets kept but not acted on, said at import (Step 6).
6. **Sampling:** top K, top A, seed and logit bias not sent (I-W32).
7. **Groups:** the file's group nudge and `new_group_chat_prompt` are kept, not sent; Hearth's group framing is used (I-W31).

## Reconciliation against the original proposal (21 Dec)

Every item of `proposal-st-presets-2026-12.md`, not only the six follow-up requirements:

| Proposal item | Status | Evidence |
|---|---|---|
| §1 one to one for the preset's parts, Hearth's additions kept as additions | **Met where recorded**: requests match the reference for every recorded case; Hearth's additions keep their places | `stlayout`, `stnudge`, `stwi`, `sttrigger`, `sttrip` tests; Default preset differential |
| §2 macros | **Done** (Step 1–3) | `stmacro` differential, 1,253 of 1,271 exact |
| §2 `injection_position` / `depth` / `order` | **Done** (D-0052) | `stlayout` |
| §2 `injection_trigger` | **Done** (D-0055) | `sttrigger` |
| §2 `names_behavior`, `squash_system_messages`, `send_if_empty`, `*_format`, `new_chat_prompt`, `new_example_chat_prompt` | **Done** (D-0052) | `stlayout` |
| §2 `new_group_chat_prompt`, `group_nudge_prompt` | **Open** (I-W31): kept and exported, not sent; reference group generation not recordable in this harness | — |
| §2 `continue_nudge_prompt`, `continue_prefill`, `continue_postfix`, `impersonation_prompt` | **Done** (D-0053) | `stnudge` |
| §2 `assistant_prefill`, `assistant_impersonation` | **Not done** (Claude only; upstream not recorded); named in the preset check | — |
| §2 `use_sysprompt` | **Not applicable**: a Claude-source setting for whether the main prompt goes in the system field; Hearth's Anthropic wire always uses it (table above). Kept and exported | `sttrip` |
| §2 sampling, context, streaming, reasoning | **Done** for the common fields; top K, top A, seed, logit bias **open** (I-W32) | `sttrip`; stubbed requests |
| §3 macro groups (syntax, identity, chat, variables, random, time, environment) | **Done**; extension macros evaluate as upstream without the extension, and are reported | `stmacro` |
| §4.1 independent implementation (MIT) | **Kept**: behaviour observed, no source copied; reference content not committed | — |
| §4.2 differential testing against a pinned reference | **Done**, frozen into `bun test` | fixtures `st*.fixtures.json` |
| §4.2 fixtures: the author's preset | **Partial**: rendering checked on DEUS by inspect; no reference differential (original file not in the sandbox) | I-W28 |
| §4.2 fixtures: SillyTavern's bundled presets | **Done**: Default (the only bundled chat-completion preset) matches exactly | Step 7 |
| §4.2 fixtures: popular community presets | **Not done**: none in the sandbox; needs files from the author or approval to download | — |
| §4.2 fixtures: one per macro | **Done** | `stmacro` |
| §4.3 phase 1 chat variables per take, swipe and branch | **Done** (`messages.st_vars`) | `stmacro`, `stpreset` |
| §4.3 phase 2 card overrides (`forbid_overrides`) | **Done** (D-0017) | `presetmain` |
| §4.3 phase 3 generation types | **Done** except Claude prefill | `stnudge`, `sttrigger` |
| §4.3 phase 4 World Info positions and depths | **Done**, with activation features kept but not acted on | `stwi` |
| §4.4 Hearth markers stay as additions; `tracker_keep` off by default for SillyTavern presets | **Done** (`tracker_keep_st`, default all) | D-0049 |
| §5 limits: extensions, STscript, text completion | **As proposed**: out of scope; text-completion presets not taken on | — |
| §5 group nudges listed after diffs | **Open** (I-W31) | — |
| §6 tests: unit, route, differential, regression ("presets without macros byte-identical") | **Done** for Hearth's own presets (unchanged layout, tested). A SillyTavern file without macros now uses the SillyTavern layout, as intended by §1 | full suite |

**Not established, and not claimed:** compatibility with every preset. The recorded cases cover the features above; a preset that combines them differently, uses group chats, Claude prefill or the unsent sampling fields, or relies on activation features Hearth does not act on, may differ. Each such difference would be found the same way: record it in the reference, freeze it, fix it.

## Remaining phases: author's requirements (20 Dec)

Recorded on approving the macro engine. **1–5 implemented locally and tested (Step 3); 6 implemented locally and tested (Step 4). Further stages of 21 Dec: Steps 5–7; reconciliation and deviations below them.**

1. **Hearth-exported presets recognised as SillyTavern-compatible** without losing their customisations. Separate what can be recovered from the Hearth file (block text, order, enabled states, roles, sampling) from what needs the original SillyTavern file (injection position and depth, prompt-level `forbid_overrides`, preset-level fields such as `new_chat_prompt`, `names_behavior`, squash and format strings), and say which is which in the interface.
2. **"Continue in a new chat" keeps the macro variables** of the story it continues.
3. **Rollback documented for users:** chat-local variables follow the take (swipe, regenerate, continue, edit, branch); global variables are not rolled back, as in SillyTavern.
4. **Warnings visible at import and in preset configuration**, not only in the prompt viewer: unsupported macros and compatibility limits, per preset.
5. **Macro evaluation for character card fields and the typed message**, following upstream semantics (the typed message evaluated at send and stored as evaluated).
6. **Prompt ordering, injection depth and position, roles, one message per prompt, and preset-level configuration**, as planned in `proposal-st-presets-2026-12.md` §4.3.

**Policy.** The 18 malformed-template differences stay documented and pinned; they are not pursued further unless a real preset hits one. Historical tracker content in replies is never rewritten or deleted because the active preset no longer asks for that format.
