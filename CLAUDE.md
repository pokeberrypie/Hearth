# Working on Hearth

Hearth is one person's roleplay app: a Bun + Hono + SQLite server with a plain-JavaScript page. It ships as a Windows desktop app and an Android APK. These instructions are **mandatory** for anyone changing it, human or model. They come from the author's development directive of December 2026.

## 1 · Read before you change anything

| Document | Read it for |
|---|---|
| `docs/design-intent.md` | What each system is **for**, the approved rulings, and what is protected. Check every proposal against it. |
| `docs/architecture.md` | Each system's files, tables, producers, consumers, and its swipe/edit/branch behaviour. Trace from here. |
| `docs/decisions.md` | Why things are as they are, and **rejected proposals. Do not re-propose them.** |
| `docs/issues.md` | Known defects, hypotheses, untested scenarios, the coverage matrix, and what is planned in which phase. |
| `docs/inventory-2026-12.md` | Every control, setting, gesture and route. Check it before any interface change. |

**Before adding a registry, table, tracker, workflow, setting or subsystem:**
1. Trace the existing functionality, its authoritative sources, producers and consumers.
2. Write down why it is insufficient.

Most "missing" things already exist; the running cast (`npcs`) was overlooked once. Where design intent is uncertain, **flag it**. Don't present an assumption as an improvement.

## 2 · A change is complete only when

1. It has **regression tests**: `bun test` for logic and routes; a real process or browser where the bug lives there (see `src/signals.test.ts`).
2. `bunx tsc --noEmit -p .` is clean and **`bun test` passes in full**.
3. It is **verified against the running implementation** where it affects runtime behaviour (§3).
4. **The docs are updated in the same change:**
   - `architecture.md` if a mechanism changed;
   - `issues.md` (status and evidence);
   - `decisions.md` for a structural choice;
   - `design-intent.md` only for the author's rulings;
   - the inventory (`scripts/inventory/`) if controls or routes changed.
5. The commit is **independently reviewable**: one coherent repair per commit, with a message that says what was verified and how.

Schema changes must raise `SCHEMA_LEVEL` and record `SHAPE_AT_LEVEL` in `src/upgrade.ts`; a test enforces this. Migrations stay additive.

## 3 · Test servers

Start and stop test servers **only** with the preflight script:

```sh
scripts/test-server.sh start <data-dir> [port]   # refuses if the port or port+1 is taken; records commit, tree, database
scripts/test-server.sh status [port]             # says STALE if the record is not the process listening
scripts/test-server.sh stop [port]
```

- **A failed start is blocking. Never test against "whatever is on the port".**
- Report the pid, commit, clean/dirty tree and database printed by `start` with any live result.
- Use a **disposable copy** of a library, never the author's real data.
- Any change made in response to a result from a server you didn't verify must be re-examined.

## 4 · Resource use

- **Prefer, in this order:** deterministic tests, fixtures, database inspection, code tracing, `POST /api/chats/:id/inspect` (prompt assembly with no model call). **Only then** live model calls.
- Before a model call, verify the cheap prerequisites: the right server (§3), the right data, the setting on.
- Keep each experiment as a reusable regression test where possible.
- Report token or credit usage when the provider gives it. **Never invent estimates.**
- Use a dummy key value (e.g. `sk-proxy`) in sandboxes where keys are injected by a proxy.

## 5 · Scope, status and approval

- **Investigation ≠ implementation.** Keep experiments isolated: a local `wip/*` branch, never pushed.
- Record new issues in `issues.md` instead of widening the current change.
- **Never merge experimental work, build, or distribute without the author's approval.**
  - `mobile/patch/build-apk.sh` overwrites the tracked files in `releases/` and bumps `versionCode`, so **building is releasing**.
  - A commit message containing `[installer]` triggers the Windows installer build on push. Use it only when a build has been approved.
- **Label work precisely:** planned · implemented locally · tested · review-ready · merged · built · released.
- **Verify a live narrative finding against the actual story before classifying it as a defect.** Read the transcript (and branch, swipe and scene order) that the system read. A finding that turns out to be the system being right is recorded as such in `issues.md`; no implementation change follows, and none needs approval to skip (I-W14).
- **No speculative safeguards** that risk regressing resolved behaviour.
- **State what was tested and how,** using the coverage matrix's kinds: source inspection, unit/route, integration, browser, device, usability, performance. Never claim completeness you have not shown.
- Validate **meaningful outcomes**: realistic workflows and cross-system effects (does an Offstage consequence reach the narrative?), not only that a function returns.
- **Reduce complexity:** no unnecessary settings, approvals, admin panels, duplicate registries, parallel pipelines, model calls or user responsibilities.
- **Don't re-ask questions the rulings have settled.**

## 5a · Proportion (author's guidance, December 2026)

We are in implementation and delivery mode. Scrutiny follows risk.
- **Reuse verified findings** unless the relevant code or circumstances changed. Don't re-verify build procedures, infrastructure or documented architecture.
- **Batch** related repairs and their doc updates.
- **Targeted tests while implementing; the full suite** at integration and release checkpoints.
- **Live model calls** only for behaviour deterministic tests cannot establish.
- **Rigour stays high** for security, data integrity, migrations and complex state interactions.
- **Report** discoveries, decisions, blockers and milestones, not each investigative step. Proceed through approved work without asking.
- **Interim APKs** as phases complete. Story mode and mobile usability first; Tabletop preserved, tested proportionately.

## 5b · Product judgment (author's review, December 2026)

Build 197 replaced automatic name matching with a "Their card?" button: the same name match, made the user's chore, in the scene card, released without being seen in a browser. Build 198 had to undo it. So:
- **Never substitute user administration for intelligent internal behaviour.** If the system can't decide, first ask whether the undecided state is acceptable (an unlinked NPC is) before asking the user anything.
- **Check `design-intent.md` and the rejected proposals before adding any interaction.**
- **Keep the interface consistent while you work,** redesign scheduled or not. No unsolicited controls in frequently used views.
- **See and use every new interface element in a browser** (phone width) before it ships.
- **Judge a change against its purpose,** not against its tests passing. Efficient means the right solution with little waste, not the easiest one.

## 6 · Never

- Commit a signing keystore, an API key or any other secret.
- Add a SIGINT/SIGTERM listener that does not exit. Put cleanup on `"exit"`.
- Change the protected interface: the radial launcher, the bookshelf, the mode transition, the title and date interactions, and the existing gestures (`design-intent.md` A13).
- Begin the visual redesign (Phase 6) without the go-ahead.
- Skip, disable or weaken a test to get green.

## 7 · Useful commands

```sh
bun test                                  # the whole suite (~12s)
bun test src/chaos.slow.ts                # seeded chaos suite (slow; run before a build)
bunx tsc --noEmit -p .
bun scripts/inventory/extract.ts          # routes, settings and menus, for the inventory
```
