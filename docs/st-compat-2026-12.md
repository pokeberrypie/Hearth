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

**Approved-style deviations, recorded.** Upstream evaluates some text more than once per generation, so a counter there advances more than once a turn:
- scenario and personality again, for their format strings;
- a card field again wherever a prompt names it;
- the whole prompt again after each generation, in the prompt manager's token-count dry run.

Hearth evaluates each once per take, the same principle as the per-take store.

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

## Remaining phases: author's requirements (20 Dec)

Recorded on approving the macro engine. **1–5 implemented locally and tested (Step 3); 6 implemented locally and tested (Step 4).**

1. **Hearth-exported presets recognised as SillyTavern-compatible** without losing their customisations. Separate what can be recovered from the Hearth file (block text, order, enabled states, roles, sampling) from what needs the original SillyTavern file (injection position and depth, prompt-level `forbid_overrides`, preset-level fields such as `new_chat_prompt`, `names_behavior`, squash and format strings), and say which is which in the interface.
2. **"Continue in a new chat" keeps the macro variables** of the story it continues.
3. **Rollback documented for users:** chat-local variables follow the take (swipe, regenerate, continue, edit, branch); global variables are not rolled back, as in SillyTavern.
4. **Warnings visible at import and in preset configuration**, not only in the prompt viewer: unsupported macros and compatibility limits, per preset.
5. **Macro evaluation for character card fields and the typed message**, following upstream semantics (the typed message evaluated at send and stored as evaluated).
6. **Prompt ordering, injection depth and position, roles, one message per prompt, and preset-level configuration**, as planned in `proposal-st-presets-2026-12.md` §4.3.

**Policy.** The 18 malformed-template differences stay documented and pinned; they are not pursued further unless a real preset hits one. Historical tracker content in replies is never rewritten or deleted because the active preset no longer asks for that format.
