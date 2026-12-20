# Phase 5 plan · Device testing and mobile usability (December 2026)

**Status:** approved (author, 20 Dec). In progress: the invitation timing is fixed (D-0047); the browser audit's results and repairs are in `issues.md` §6a.
**Scope:** story mode on an Android phone first; Tabletop preserved and tested proportionately (CLAUDE.md §5a). Interim APKs as work completes.
**Protected, unchanged:** the radial launcher (geometry, icons, animations), the bookshelf, the mode transition, the title and date interactions, the existing gestures (A13). Phase 6, the broader visual redesign, stays separate and needs approval.
**Carried in:** the Offstage invitation timing (issues.md, 20 Dec), and the three open Phase 4 live checks, tracked in play, not blocking.

## 1 · Where each kind of check can happen

The APK is a WebView over a local Node server (nodejs-mobile, Node 18, no ICU), built from a compiled base with `CallActivity`. That decides what a desktop browser can stand in for.

| Can be verified in a browser (Playwright, phone viewport and touch emulation) | Needs your Android device |
|---|---|
| Layout at 360–412 px, portrait and landscape; no sideways scroll; text not clipped | Real touch: swipe thresholds on a reply vs scrolling, accidental taps, thumb reach |
| Every panel, dialog and sheet opens, scrolls and closes at phone width | The on-screen keyboard: composer and fields staying visible, the page not jumping, Enter as newline |
| Tap-target sizes (≥ 44 px) and spacing, measured | The system back button and gesture navigation: closing dialogs and drawers before leaving the app |
| Narrator turns, Plant a rumour and the ledger at phone width (already checked 20 Dec) | How the narrator prose and scrim read on your screen, your wallpaper and brightness |
| Long replies, long names, many cast members, empty states | Performance: thread scrolling on a long chat, the launcher animation's smoothness, generation while scrolling |
| No `confirm`/`prompt`/`alert`, no blob downloads, no Unicode property escapes (already enforced by `phonesafe` and `mobilesafe` tests) | Saving and importing files through Android (cards, backups, chat exports) |
| Reduced-motion and font-scaling emulation | System font size and display size at their largest settings |
| The launcher's ring opening and closing without overlap at phone widths (visual check only, no change) | Calls and spoken replies: the microphone permission, audio playing without a tap, the screen locking mid-reply |
| Offstage invitation order (§3), deterministically, with a fake provider | Backgrounding: switching apps or locking the phone mid-generation, then returning; the app killed by Android and restarted |
| | Install over the previous build: data kept, signature accepted |
| | Network changes: Wi-Fi to mobile data, offline mid-reply |
| | Battery and heat on a long session (observation only) |

## 2 · Device checklist (for you, on build 208 and later)

Short, in the order a normal session meets them. For each, mark ok, or note what happened and the screen. A screen recording is the most useful evidence for timing and gesture issues.

1. **Install and open.** Installs over 207 without uninstalling; your library and settings are there; first screen appears.
2. **Library and launcher.** Open a chat from the home screen; open the radial launcher, open and close three panels; the bookshelf opens.
3. **Reading.** Scroll a long chat; swipe a reply to its alternate and back; scroll without triggering swipes by accident.
4. **Narrator turns.** In a group story, a narrator turn reads as prose; its controls (play, copy, edit, branch, delete) and swipe counter work; thinking opens and closes.
5. **Writing.** Type a long turn: the composer stays above the keyboard; Enter makes a newline; send; stop a reply mid-way.
6. **Back button.** With a dialog, the Story World window and the launcher each open, back closes it rather than leaving the app.
7. **Story World.** Open via the date line; Offstage tab; unseal the ledger; Plant a rumour with each kind of recipient; withdraw one; read "Who knows what".
8. **Offstage invitation.** Note when "Something has been brewing offstage. Let it in?" appears relative to the reply (before, during, after).
9. **Files.** Export a chat; import a card or backup.
10. **Voice.** Start a call; a spoken reply plays; the microphone prompt appears once.
11. **Interruptions.** Lock the phone during a reply and return; switch apps and return; turn Wi-Fi off mid-reply.
12. **Tabletop, briefly.** Enter tabletop mode through the title; one turn with a roll; leave it.
13. **Text size.** Set Android's font size to its largest and repeat 3 and 5.

## 3 · Work in Phase 5

In order. Each is investigated against the code first (CLAUDE.md §1), then fixed with regression tests and browser checks, then confirmed on the device.

1. **Offstage invitation timing (carried in).** Establish whether it is UI timing, generation context, or both: trace when the invitation is raised against when the next reply's prompt is assembled, and whether the pending development is already in that prompt (`POST /inspect` before acceptance). Intended order: eligible → invitation before the next reply → accepted, eligible for that reply, to be woven in naturally → dismissed or ignored, it stays offstage. It governs only the optional introduction of offstage developments: not world activity, gossip, or characters acting on what they know. Existing design, no new model calls.
2. **Browser pass at phone width**, every surface in the inventory (§3 of `inventory-2026-12.md`), with tap-target and overflow measurements; findings recorded in `issues.md`.
3. **Device checklist** (§2) on build 208, by you; findings recorded with the screen and build.
4. **Repairs** for what 2 and 3 find, story mode first, within the existing design. Anything that would change the look beyond a repair goes to the Phase 6 list instead.
5. **Interim APK** when a batch of repairs is complete, then the checklist items they touch, again.

## 4 · Out of scope

- The visual redesign (Phase 6) and any change to protected elements.
- New features, settings or panels.
- Dedicated speaker-selection mechanics (ruling C, deferred).
- The open Phase 4 live checks, beyond noting them when they occur in play.
