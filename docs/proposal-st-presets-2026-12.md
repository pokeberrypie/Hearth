# Proposal: SillyTavern presets, one to one (I-W28)

Status: **proposal, awaiting approval.** Asked for by the author on 20 Dec 2026 ("I want SillyTavern presets to work one to one with Hearth"). Nothing implemented.

## 1 · What "one to one" means here

Given the same preset, card, persona, lorebooks and chat, **the messages Hearth sends for the preset's parts are the messages SillyTavern would send**: the same text after macros, the same roles, the same order and the same depth in the history.

Hearth's own additions stay additions: the Story World section, recaps, the table's blocks. They are inserted where they are today. They never alter the preset's text and are not counted as differences. Where a SillyTavern feature has no Hearth counterpart, the proposal says so (§5), rather than faking it.

## 2 · What happens today

Measured on the author's preset (DEUS EX MACHINA 2.5) and their chat, through `/inspect`, recorded as I-W28:

- **Macros.** `macros()` in `prompt.ts` replaces `{{char}}`, `{{user}}`, `<BOT>` and `<USER>`, nothing else. About 15,400 characters of the preset's template code reached the model, every `{{#if}}` branch included. That is how sections the author had switched off (Status, Story Threads, Conflict) were written into 60 replies.
- **Prompt manager.** `fromSillyTavern` keeps each prompt's name, role, content, on/off state and order (`prompt_order`, newest list). It **drops** each prompt's `injection_position`, `injection_depth`, `injection_order` and `injection_trigger`. A prompt the preset puts *inside* the history at depth N is sent as a system block at its list position instead.
- **Preset-level fields.** The raw SillyTavern JSON is kept (`data.st`) for export, but these fields are not used:
  - `names_behavior`
  - `wi_format`, `scenario_format`, `personality_format`
  - `new_chat_prompt`, `new_group_chat_prompt`, `new_example_chat_prompt`
  - `continue_nudge_prompt`, `continue_prefill`, `continue_postfix`
  - `assistant_prefill`, `assistant_impersonation`
  - `impersonation_prompt`, `group_nudge_prompt`
  - `squash_system_messages`, `send_if_empty`, `use_sysprompt`
- Sampling numbers, context size, streaming and reasoning effort already come across.

## 3 · The macro language (SillyTavern 1.20.1, read 20 Dec)

| Group | Contents |
|---|---|
| **Syntax** | `{{// comment}}`, `{{trim}}`, `{{#if cond}}…{{else}}…{{/if}}` (nestable, conditions may themselves be macros: `{{#if {{.x == y}}}}`), negation `!`, `==` comparison, local variables with the `.` shorthand (`{{.name = value}}`, `{{.name}}`), globals with `$`, scoped evaluation order, `{{noop}}`, `{{space}}`, `{{newline}}` |
| **Identity and card** | `user`, `char`, `group`, `groupNotMuted`, `notChar`, `charPrompt`, `charInstruction`, `charDescription`, `charPersonality`, `charScenario`, `persona`, `mesExamples`, `mesExamplesRaw`, `charDepthPrompt`, `charCreatorNotes`, `charFirstMessage`, `charVersion`, `systemPrompt`, `original` |
| **Chat** | `lastMessage`, `lastUserMessage`, `lastCharMessage`, `lastMessageId`, `firstIncludedMessageId`, `lastSwipeId`, `currentSwipeId`, `input`, `lastGenerationType` |
| **Variables** | `setvar`, `getvar`, `addvar`, `incvar`, `decvar`, `hasvar`, `deletevar`, keyed variants, and the same for globals. **Chat variables persist with the chat.** |
| **Random** | `roll`, `random`, `pick` (`pick` is stable per chat and position) |
| **Time** | `time`, `date`, `weekday`, `isotime`, `isodate`, `datetimeformat`, `idleDuration`, `timeDiff` |
| **Environment** | `model`, `maxPrompt`, `maxContext`, `maxResponse`, `isMobile`, `hasExtension`, `outlet`, `banned`, `reverse` |

## 4 · Approach

### 4.1 Licence

SillyTavern is **AGPL-3.0**; Hearth is **MIT**. Copying SillyTavern's code (the macro engine is about 6,000 lines) would put Hearth under the AGPL. So this is an **independent implementation**: written from the documented behaviour and checked against SillyTavern's *output* (4.2), never by porting its source. That is the only way that keeps Hearth MIT.

### 4.2 Proving it: SillyTavern as the reference (needs your approval)

"One to one" can't be shown by reading code. The proposal is a **differential test**, sketched after this list:
- Run a pinned SillyTavern (1.20.1) locally in the sandbox, pointed at a stand-in model endpoint like the one already used for Hearth's audits, so no paid calls.
- Load the same preset, card, persona, lorebook and chat into both.
- Capture the request body each one sends, and diff them.

```mermaid
flowchart LR
  F["Fixture<br/>preset + card + persona<br/>+ lorebook + chat"] --> ST["SillyTavern 1.20.1<br/>pinned, local"]
  F --> H["Hearth"]
  ST --> SB["Request body<br/>(stand-in model, no paid calls)"]
  H --> HB["Request body<br/>(stand-in model, no paid calls)"]
  SB --> D{"Diff, after removing<br/>Hearth's own additions"}
  HB --> D
  D --> T["Must be identical"]
```

**Fixtures:**
- the author's preset;
- SillyTavern's bundled default presets;
- a handful of popular community presets that use conditionals and in-history injections;
- a small fixture set per macro.

After removing Hearth's own additions, the diff must be empty. SillyTavern stays in the scratchpad only, as a measuring instrument. It is never part of Hearth, never shipped, and none of its code is copied.

The diffs become frozen expectations in `bun test`, so the everyday suite needs no SillyTavern.

### 4.3 Phases

Each phase is one coherent, reviewable commit series with docs.

1. **Macro engine** (`src/stmacro.ts`, new, independent), the largest effect:
   - syntax, conditionals, local and global variables, every macro in §3 that Hearth can answer;
   - chat variables stored with the chat as an additive column (`SCHEMA_LEVEL` raised), branched and swiped like the rest of the chat. A swipe gets the variables as they were before the reply it replaces.
   - **Done when:** the author's preset renders identically to SillyTavern for their chat, and the switched-off sections are gone from `/inspect`.
2. **Prompt manager fidelity:**
   - keep and honour `injection_position` / `depth` / `order` / `trigger`;
   - the card's system-prompt and post-history overrides (`forbid_overrides`);
   - `names_behavior`;
   - `squash_system_messages`;
   - `send_if_empty`;
   - the `*_format` fields;
   - the new-chat, group and example-separator prompts.
3. **Generation types:** continue (nudge, prefill, postfix), impersonation, assistant prefill. Only where Hearth has the matching action; see §5.
4. **World Info positions and depths**, where Hearth's lorebooks already have a counterpart field. A gap list first if they do not.

### 4.4 Where Hearth's existing behaviour would change

- Presets that relied on Hearth ignoring macros will now render them. That is the point, but a hand-edited preset could change. The import keeps the original, and `/inspect` shows the result.
- **Hearth preset markers (D-0029)** stay, and are treated as Hearth additions.
- **`tracker_keep`** (stripping old tracker sheets) is Hearth's own. With a faithful preset it may differ from what SillyTavern sends. Proposal: keep it as a Hearth setting, but **off by default for a SillyTavern preset**, so the default is one to one. Your call.

## 5 · Known limits

Stated now rather than discovered later:

- **Extensions.** `{{outlet}}` and `hasExtension` depend on SillyTavern extensions Hearth does not have. Outlets render empty and `hasExtension` is false, exactly as SillyTavern does with the extension absent.
- **STscript.** `/commands` in Quick Replies are not presets and are out of scope.
- **Text-completion (instruct) presets and context templates** are a separate SillyTavern system. Out of scope unless you want them next; Hearth talks chat-completion today.
- **Group-chat nudges** apply as far as Hearth's group turns match SillyTavern's. Differences will be listed after phase 2's diffs.

## 6 · Tests

- **Unit:** every macro and syntax form, against expectations frozen from SillyTavern's output (4.2). Variables across swipe, branch and edit.
- **Route:** `/inspect` for the author's preset and chat. No unrendered `{{` remains, and the switched-off sections and their mentions are absent.
- **Differential:** the fixture set, Hearth against SillyTavern, in the scratchpad at each phase's end, with results recorded in `issues.md`.
- **Regression:** the existing preset and prompt tests stay green. Presets without macros produce byte-identical prompts to today.

## 7 · Decisions for the author

1. **The reference.** Approve running a pinned SillyTavern locally in the sandbox as the reference for the differential tests? It is downloaded code: only ever run locally against a stand-in endpoint, never given keys, deleted after use.
2. **`tracker_keep`** off by default for SillyTavern presets (one to one), or kept on (Hearth's behaviour)?
3. **Scope:** chat-completion presets only (phases 1–4), or text-completion / instruct presets too?
4. **Order.** This, or the whereabouts fix (`proposal-whereabouts-2026-12.md`), first? Both await approval. Phase 1 here would also correct the pacing problem's largest single amplifier (I-W26).
