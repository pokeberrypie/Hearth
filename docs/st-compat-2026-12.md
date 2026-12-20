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
| Card fields and the typed message use the plain `{{char}}`/`{{user}}` substitution | A card that uses variables or `{{if}}` is sent as source | Phase 3, with prompt-manager fidelity |
| Injection position/depth, per-prompt messages, `# Name` headers | Order and roles differ from SillyTavern's request | Phase 3 (dropped at import today; the original JSON is kept only for presets imported as SillyTavern files) |
| The author's DEUS file is a Hearth export | No original SillyTavern JSON, so injection data is lost and `tracker_keep_st` does not apply | Re-import the original `.json` from SillyTavern once Phase 3 lands |
| Continue in a new chat (recap) | Variables start fresh there | Small follow-up |
| Global variables | Not rolled back (as upstream) | By design |
| Malformed nesting (18 recorded cases) | Differs from upstream on templates no shipped preset is known to use | Pinned; revisit if a real preset hits one |

## Remaining phases: author's requirements (20 Dec)

Recorded on approving the macro engine. Each is planned, not implemented.

1. **Hearth-exported presets recognised as SillyTavern-compatible** without losing their customisations. Separate what can be recovered from the Hearth file (block text, order, enabled states, roles, sampling) from what needs the original SillyTavern file (injection position and depth, prompt-level `forbid_overrides`, preset-level fields such as `new_chat_prompt`, `names_behavior`, squash and format strings), and say which is which in the interface.
2. **"Continue in a new chat" keeps the macro variables** of the story it continues.
3. **Rollback documented for users:** chat-local variables follow the take (swipe, regenerate, continue, edit, branch); global variables are not rolled back, as in SillyTavern.
4. **Warnings visible at import and in preset configuration**, not only in the prompt viewer: unsupported macros and compatibility limits, per preset.
5. **Macro evaluation for character card fields and the typed message**, following upstream semantics (the typed message evaluated at send and stored as evaluated).
6. **Prompt ordering, injection depth and position, roles, one message per prompt, and preset-level configuration**, as planned in `proposal-st-presets-2026-12.md` §4.3.

**Policy.** The 18 malformed-template differences stay documented and pinned; they are not pursued further unless a real preset hits one. Historical tracker content in replies is never rewritten or deleted because the active preset no longer asks for that format.
