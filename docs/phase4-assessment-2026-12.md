# Phase 4 completion assessment (20 December 2026)

As of `3976930` (build 207). Sources: `issues.md` §6 (the approved Phase 4 list), `design-intent.md` A15–A18,
`decisions.md` D-0021–D-0040, and targeted code tracing where a status depended on it. This is not a new audit:
the only new findings (§5) came from checking the three subjects the author named.

Labels follow CLAUDE.md §5: planned · implemented locally · tested · review-ready · merged · built · released.
"Built" here means in an interim APK the author received (204–207).

---

## 1 · Original objectives and acceptance criteria

Phase 4 was "approved improvements after the cast review" (R1–R12), plus the A15 rulings of 19 December.

| # | Objective | Acceptance criterion (from the ruling) |
|---|---|---|
| P4-1 | Discovery: the census (D-0006) | People named in the author's material are found; incidental names are not |
| P4-2 | Identity and fact reconciliation (D-0005, D-0007) | Contradictions settled against the author's material before anything is asked (R5) |
| P4-3 | Mode-neutral marks, scene/location persistence, faction standing in Story (R1) | World features work in both modes |
| P4-4 | Witness certainty; objective horizons | Presence ≠ witnessed (R8); aims carry a timescale; retirement only on evidence (A15 I-W14) |
| P4-5 | Auto-lore supersession (I-AL1) | Notes record provenance and can be superseded |
| P4-6 | Per-system regex (R10) | Each background reader applies only its own scripts |
| P4-7 | Contextual speaker selection (audit §2.4) | "asked/turned to/eyes on/whispers to X" pick X; explicit and ambiguous address both covered (A15) |
| P4-8 | Central model config with inheritance (R10) | Every background model choosable; one overview |
| P4-9 | Hearth preset markers | `hearthWorld`, `hearthTable`, `hearthScene`; existing presets unaffected (A15) |
| P4-10 | Shared table audio | Defaults ambience on, music off, voices off; host offers, guest chooses (A15) |
| P4-11 | Route inventory check | Every new route checked against the inventory (A15) |
| P4-12 | Token accounting for Offstage and Steward | Provider-reported usage recorded; no dashboard, no estimates (A15) |
| P4-13 | Location-based knowledge (I-W13) | Knowledge records who/where/when/how/spread, inside the existing system; locals' knowledge reaches the scene; automatic (A15) |
| P4-14 | Aim retirement (I-W14) | Intended / underway / accomplished / abandoned distinct; insufficient evidence keeps the aim; long-term and lifelong aims survive place and scene changes (A15) |
| P4-15 | Aim timescales, validated live | Representative immediate, long-term and lifelong scenarios, cases combined (A15) |
| P4-16 | Malformed model output | Source found (raw / prompt / parse / later) before blaming the model; never silently corrupts world state (A15) |
| P4-17 | **Offstage in the narrative (Story first)** | A continuous scenario: offstage action → witnessed or learned → spreads plausibly → the player meets someone or somewhere with access → the storyteller works it in **unprompted**, changing behaviour, relationships, decisions or circumstances (A15) |

**Added to Phase 4 by later rulings** (arising from playtests, but approved scope, not incidental):

| # | Ruling | Objective |
|---|---|---|
| P4-18 | A16 (I-W18, I-W19) | Who answers in a group story; the narrator's turn; the length-stop notice |
| P4-19 | A17 (I-W20, I-W23) | Presence at reply time; one tri-state presence for every system |
| P4-20 | A18 (I-W24) | Aims wherever their holders are; the Steward keeps aims in the same ledger |

---

## 2 · What has shipped

All of the following are merged on the working branch and were in an APK the author received (released as interim builds).

| Item | Decision | Evidence kind |
|---|---|---|
| P4-1 Census | D-0021 | unit/route; live (1 disposable copy) |
| P4-2 Reconciliation | D-0022 | unit/route (`reconcile.test.ts`); I-D16 closed by design |
| P4-3 Mode-neutral world | D-0023 | unit/route; live PLACE (1 run); browser 390 px |
| P4-4 Witnesses and horizons | D-0024 | route (`horizon.test.ts`, `scenetakes.test.ts`) — live labelling untested (§3) |
| P4-5 Auto-lore supersession | D-0025 | unit/route |
| P4-6 Per-system regex | D-0026 | route; browser 390 px |
| P4-7 Speaker cues | D-0027 | unit/route (`namedturns.test.ts`, both explicit and ambiguous) |
| P4-8 Model config | D-0028 | unit/route |
| P4-9 Preset markers | D-0029 | browser 390 px; `/inspect` |
| P4-10 Table audio | D-0030 | route; browser host + guest |
| P4-11 Route check | — | `routeuniq.test.ts` (mutation-checked) |
| P4-12 Token accounting | D-0032; Steward diagnostics D-0040 | route; browser 390 px |
| P4-13 Location-based knowledge | D-0031 | route (each guard shown to fail without it); unit; live (entered the prompt) |
| P4-14 Aim retirement | I-W14: no change needed (filed in error, verified against the transcript) | live transcript check |
| P4-16 Malformed output — Steward | D-0040 (I-W25) | unit/route; live re-test (3 runs) |
| P4-18 Group-story turns | D-0035 | route |
| P4-19 Presence | D-0036, D-0037 (+ memo `d62b2a6`) | route (`presence.test.ts`, 22+); perf measured |
| P4-20 Aims by the Steward | D-0038 | route (`aims.test.ts`, 21, both modes) |
| Gossip and rumour follow-ons (I-W15–I-W17) | D-0033, D-0034 | route |

Builds: 204 (`450ae6c`, D-0036–D-0038), 205 (`cf340c5`, D-0039 and the presence memo), 206 (`444dee6`, I-W25),
207 (`3976930`, adaptive and learned Steward room).

---

## 3 · Implemented but unverified

Code exists and deterministic tests pass; what is missing is the evidence kind the ruling asks for.

| Item | What is unverified | Why it matters |
|---|---|---|
| P4-4 / P4-15 **Aim timescales** | Whether the live model labels horizons sensibly (soon / promise / goal / lifelong), and whether lifelong aims survive a change of place and scene in a real story | A15 asks for live validation specifically |
| P4-20 **Steward aims** | Live observation of AIM lines on a real story (kept open at the author's request) | The Steward now changes aims with the Offstage off |
| P4-13 / P4-17 **Knowledge reaching the telling** | Locals' knowledge entered the prompt live (17 and 19 Dec), but the storyteller has not yet used a witnessed-and-spread item in a reply | This is the A15 acceptance chain's last link |
| I-W5 | The PERSON here/away rule has one fresh live sample | Feeds presence, which every system reads |
| I-W22 | Whether a reply still opens with a "Name:" prefix after A16 | Cosmetic, but it affects filing |
| D-0038 daily reading | The twelve recorded events added to the daily cast reading, on a long in-story day | A18 "must not silently lose significant developments" |
| Device | Nothing in this cycle on a phone except the author's own playtest | Phase 5 has the checklist |

---

## 4 · Partially implemented or outstanding

### 4.1 P4-17 Offstage in the narrative — the acceptance test is partly met

- **Met (19 Dec, live, unprompted):** an offstage action (Mace Tyrell's invitation) reached a reply that did not ask
  for it, and changed a decision and a relationship (Jaime's bargain), not only dialogue.
- **Not yet met:** the *spread* half: someone witnesses or is told, it travels by a plausible channel, the player
  meets that person or place, and the storyteller uses it. Every link is route-tested and the locals' talk reached the
  prompt live, but no single continuous run has shown the whole chain end to end.
- **Status:** outstanding live acceptance, not outstanding code. It should be run **after** §4.2 and §4.3, so the
  paid run tests final code.

### 4.2 P4-16 Malformed output — the Offstage still trusts unfinished thinking (new finding, §5.1)

D-0040 made the Steward's reading rule explicit; the Offstage's reading path has the same defect.

### 4.3 P4-14 / P4-20 Aim timescales across the two writers (new finding, §5.2)

The horizon rules of D-0024 are applied where the Offstage ends or creates aims. The Steward's AIM lines (D-0038)
don't carry them.

### 4.4 P4-7 speaker selection — the residue

Interruptions, spontaneous reactions and choosing to stay silent were recorded as "still open; need a model reading;
not built". They go beyond the four cues the objective named. **The author should decide whether they are Phase 4 or
later**; my recommendation is later, because each needs a model reading per turn, which §5a and A15 discourage.

### 4.5 Documentation hygiene

- `issues.md` still labels I-W20, I-W23 and I-W24 "fixed locally, not built", and I-W25 "not yet built", although
  builds 204–207 carry them.
- The coverage matrix is dated `76afbb6`.

This is bookkeeping, not product work.

---

## 5 · Findings from revisiting the named subjects (code tracing only; nothing changed)

### 5.1 Offstage output reliability

`askOffstage` (`src/index.ts` ~5860) and the person loop (~6580):
- **It reads thinking without asking whether the reading finished.** `readDecision(thought.slice(-6000))` is used when
  the answer is empty, including after a length stop. This is the exact pattern D-0040 forbade for the Steward ("never
  interpret unfinished reasoning as authoritative Story World data"). For the Offstage, a draft decision would become
  an act in the world.
- **An immediate retry at twice the room.** One retry per person, at once, with reasoning unrestricted. This is bounded
  (two calls), but it is an immediate extra call that the Steward ruling chose not to make, and a whole cast failing
  costs two calls each.
- **No diagnostics.** `offstage_runs` has tokens (D-0032), but neither finish reason nor output source, so a failure
  like I-W25 could not be diagnosed from the records.
- **What is already right:** an empty or unreadable answer is said as a failure (`emptyAnswer`), not as "an ordinary
  day"; one person failing does not stop the others.

**Classification:** roadmap (P4-16 applies to every background reader). It isn't a playtest defect yet: no failure has
been reported. **Needs the author's ruling** on whether the D-0040 rules (no unfinished thinking, no immediate retry,
learned room) extend to the Offstage as written, or with the Offstage's existing bounded retry kept.

### 5.2 Ambition timescales between the Steward and the Offstage

- **The Steward's new aims have no horizon.** `AIM | new` carries no horizon, so every Steward-made aim defaults to
  `goal`. A lifelong vow spoken in a scene ("I will see House Lannister fall") is recorded as an ordinary goal.
- **The Steward is not told the horizons of the aims it may end.** Its AIM list gives "who: goal" only. The Offstage
  judge is told each horizon, and it will not end a lifelong aim without the story's reason. The Steward can mark a
  lifelong aim achieved or dropped on any quote that passes the checks.
- **Mitigations already in place:** every Steward change needs a verbatim quote; at most two per reading; one per aim;
  "most parts change no aim: write none rather than guess". So this is a gap in A15's lifelong rule, not an observed
  failure.

**Classification:** roadmap (P4-14 × P4-20 interaction). A small change within the existing call: the horizon in the
AIM list, a horizon field on `new`, and the lifelong guard mirrored. No new call. It needs design sign-off because it
changes the Steward's line format.

### 5.3 I-W13 and I-W14 — confirmed as they stand

- **I-W13:** fixed (D-0031). Unchanged by D-0037/D-0039, which made presence and place stricter, so there are fewer false
  witnesses, not more. Only the live end-to-end chain is outstanding (§4.1).
- **I-W14:** correctly closed as not a defect. The open part is P4-15 (live timescales) and §5.2, both distinct from
  the original filing.

### 5.4 Cross-system integration

The integration spine is now one ledger per concept:

```
messages ──Steward (D-0038/40)──► chronicle: events, status, place (D-0039), presence (D-0037), agenda
                                      │                     ▲
                                      ▼                     │
Offstage (D-0031, knowledge with place) ◄── presenceOf ──► gossip / takes / witnesses / reply lists (D-0036)
                                      │
                                      ▼
                          worldBrief → storyteller prompt (locals' talk, rumours, drives of the speaker)
```

Verified: Steward ↔ Offstage on/off in both modes (`presence.test.ts`, `aims.test.ts`); swipes, edits and deletes
reconcile every entry tied to a message; one presence for every consumer. **Unverified:** the full chain live
(§4.1), and long-campaign cost (`/inspect` ~1 s base on a 15k-row chronicle, unprofiled; 63 `chronicleOf` call sites
refold).

---

## 6 · Roadmap vs incidental

| Roadmap (Phase 4 scope, including A16–A18) | Incidental audit and playtest findings |
|---|---|
| P4-1 … P4-20 above; §5.1 (P4-16 applied to the Offstage); §5.2 (P4-14 × P4-20); P4-15 and P4-17 live acceptance | I-W25 (author report; its *principles* are now P4-16's); I-D6 scene place (D-0039); the presence memo (perf); backup round-trip; I-W11 classification; I-W21 (unquoted speech voicing); I-W22; the `/inspect` long-campaign cost; the 50 MB Windows zip |

The incidental items stay documented in `issues.md` and do not block Phase 4.

---

## 7 · Proposed sequence to close Phase 4

Each step is its own reviewable commit. Steps 1–3 make no model calls.

1. **Bookkeeping.** Correct the build labels in `issues.md` (I-W20, I-W23–I-W25) and refresh the coverage matrix
   header. Docs only.
2. **Offstage output rules (P4-16, §5.1)** — *after the author's ruling.* Finish-aware reading of thinking (reuse
   `completedAnswer`'s rule or the Offstage's own decision parser behind the same gate), finish reason and output source
   on `offstage_runs` (schema 12, additive), and the retry policy as ruled.
3. **Aim horizons in the Steward (P4-14 × P4-20, §5.2)** — *after design sign-off.* The horizon shown in the AIM list,
   optional on `new`, and the lifelong guard as the Offstage judge has it. Route tests in `aims.test.ts` and
   `horizon.test.ts`.
4. **One combined live acceptance run** on a disposable copy, designed to cover in a single continuous story:
   - P4-17, the full Offstage chain;
   - P4-15, immediate, long-term and lifelong aims, including a change of place;
   - P4-20, the Steward's aim observation;
   - I-W5 and I-W22 opportunistically.

   Token usage reported, as provider-given. Findings verified against the transcript before classification (I-W14 rule).
5. **Close Phase 4:** record the outcome per objective in `issues.md` §6; interim APK at the author's approval.
6. **Then Phase 5** (device checklist and mobile usability). Phase 6 (visual redesign) still waits for its go-ahead.

**Decisions needed from the author:**
- (a) The §5.1 Offstage ruling.
- (b) Sign-off on the §5.2 line-format change.
- (c) Whether the §4.4 speaker-selection residue is Phase 4 or later.

## 8 · Completion run, 20 December (after the author's rulings A–C and 1–6)

**Implemented and pushed:** D-0041 (Offstage output reliability), D-0042 (timescales), D-0043 (interpreting gossip), D-0044 (doers apart from watchers; met NPCs asked WHO), D-0045 (planted and dialogue-seeded rumours), D-0046 (narrator turns as prose), plus the aims rulings (desire, not plan; a lifelong desire beside tasks). Full suite 1819 pass, 0 fail; tsc clean. Speaker selection (ruling C) deferred; the storyteller's own handling of initiative and silence is unchanged.

**Live acceptance** (disposable copy `live4`, NanoGPT `z-ai/glm-5.3-flash`, servers started by `scripts/test-server.sh`, each restart at the commit under test, clean tree). Tokens over the whole run: replies 10 calls, 6,349 out / 126,485 read; Steward 10, 5,307 / 32,080; Offstage 6 days, 11,320 / 54,225. Cost not reported per call (the provider reported 0 USD earlier).

| Criterion | Result | Kind |
|---|---|---|
| Witnessed event → gossip → carrier met → storyteller uses it, with consequence | **Met** for a planted rumour: planted with a stable boy at the Hightower kitchen yard, claimed from Lord Mace; rated 3 ("a Lannister caught in a midnight tryst"); the boy told a page, who embellished it into Lord Mace having seen it "with his own eyes"; on a neutral turn ("Yvenna lingers in the kitchen yard") the storyteller had two pages whisper it unprompted, and Arys reacted: "a rumor with a witness is a sword… lies do not stay bought, my lady. They breed." It also noted it was not what she had planted. | Observed (transcript, ledger, server log) |
| Witness recorded apart from the act | Mechanism in place and observed in the record (events now carry doers and hearers; a maid told at the well holds the words she heard). A cast witness spreading what they saw onward was not observed in this run. | Observed partly; route-tested |
| Entertaining gossip from circumstance | Observed: "like a lovesick hound… the Kingsguard gone to door-keeping" (a sharp-tongued guard to Lord Leyton); "if that knight wasn't Ser Jaime himself… I'm a fish" (a doubtful maid to Lord Mace, kept as a guess). No absurd leap built from unrelated observations seen yet. | Observed |
| Planted rumour never fact; origin hidden | No event or claimed-source knowing written; the origin only in the ledger; the storyteller did not attribute it to Yvenna. | Observed + route-tested |
| Dialogue-seeded rumour | Yvenna's corset claim to a maid: the maid holds it with the words at the yard. Her dice-debt claim to the thin man was lost (fixed afterwards: example line, head-word matching). | Observed (after two fixes) |
| Character agency | Lord Mace wrote to his wool-factor asking what the Hightower household says; Jaime left the yard before dawn, which the story then used. | Observed |
| Ambition continuity | Soon aims set and lapsed with the scenes; promises written from the story. | Observed |
| Lifelong desire recorded, kept through frustration | **Unmet.** The causes were traced and fixed (see `issues.md`): the Steward filed it as a mood and a bond; the daily reading dropped any new goal for someone with a task. Not shown live: by the time the fixes ran, the confession lay outside what either reading is given. | Route-tested only |

**Findings left open:** the cast's wants marked Arys's promise "ask again" achieved as soon as it was asked (the answer is still owed); role holders' place is still unknown for witnesses recorded before the actor's place was on record (D-0031, as designed).
