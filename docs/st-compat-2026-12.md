# SillyTavern compatibility: state and evidence (December 2026)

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

## Next

Step 2: wire the engine into assembly for SillyTavern presets (shared variable store across blocks in prompt order), per-take variable snapshots (schema change), `/inspect` on a copy with a compatibility section, `tracker_keep` off for imported presets.
