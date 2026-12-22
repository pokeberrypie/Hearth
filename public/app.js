const $ = (s) => document.querySelector(s);
/**
 * A failed request used to reject silently, which is how the persona importer
 * ended up saying "Reading…" forever. Now every call resolves, and anything
 * that went wrong comes back as { error } for the caller to show.
 */
async function api(path, options) {
  let res;
  try {
    res = await fetch("/api" + path, options);
  } catch (err) {
    console.error("Hearth: request failed", path, err);
    return { error: "Could not reach the server. Is it still running?" };
  }
  const body = await res.text();
  try {
    return JSON.parse(body);
  } catch {
    console.error("Hearth: bad response", path, res.status, body.slice(0, 200));
    return { error: `Server replied ${res.status}.` };
  }
}

/** Confirmation is a preference, so route every destructive prompt through here. */
let askBeforeDelete = true;
/**
 * Hearth's own confirm, and its own prompt.
 *
 * The browser's are not usable here. A page that asks a few times in a row has
 * its dialogs suppressed — Opera and Chrome both offer "prevent this page from
 * creating additional dialogs" — and from then on every confirm answers "no"
 * instantly, so every delete silently does nothing until the page is reloaded.
 * On Android it is worse: a WebView cancels confirm() and prompt() outright
 * unless the host app implements onJsConfirm/onJsPrompt, so on the phone they
 * never worked at all, and no bulk delete on the phone ever ran.
 *
 * Both return a promise, so every call site awaits.
 */
function askDialog({ title, text = "", confirmLabel = "Delete", value = null }) {
  const box = $("#askDialog");
  $("#askTitle").textContent = title;
  $("#askText").textContent = text;
  $("#askText").hidden = !text;
  $("#askYes").textContent = confirmLabel;

  const wantsText = value !== null;
  $("#askInputRow").hidden = !wantsText;
  if (wantsText) $("#askInput").value = value;

  return new Promise((resolve) => {
    const done = (answer) => {
      box.removeEventListener("close", onClose);
      $("#askYes").onclick = null;
      $("#askNo").onclick = null;
      $("#askInput").onkeydown = null;
      if (box.open) box.close();
      resolve(answer);
    };
    // Escape, or the backdrop, is a cancel like any other.
    const onClose = () => done(wantsText ? null : false);
    box.addEventListener("close", onClose);
    $("#askYes").onclick = () => done(wantsText ? $("#askInput").value : true);
    $("#askNo").onclick = () => done(wantsText ? null : false);
    if (wantsText) {
      $("#askInput").onkeydown = (e) => {
        if (e.key === "Enter") { e.preventDefault(); $("#askYes").click(); }
      };
    }
    box.showModal();
    if (wantsText) { $("#askInput").focus(); $("#askInput").select(); }
  });
}

/** Confirmation is a preference, so route every destructive prompt through here. */
const ask = async (message, detail = "This cannot be undone.") =>
  !askBeforeDelete || askDialog({ title: message, text: detail });

/** Asks for a line of text. Resolves to null when cancelled, like prompt(). */
const askFor = (message, value = "") =>
  askDialog({ title: message, confirmLabel: "Save", value: String(value ?? "") });

/**
 * Text onto the clipboard, by the modern way or, where that is refused, the old one — and whether it worked, so the
 * page never says "copied" when nothing was. A WebView may refuse the clipboard API where a browser allows it.
 */
async function copyText(text) {
  try { await navigator.clipboard.writeText(String(text ?? "")); return true; } catch {}
  try {
    const t = document.createElement("textarea");
    t.value = String(text ?? ""); t.setAttribute("readonly", ""); t.style.position = "fixed"; t.style.opacity = "0";
    document.body.append(t); t.select();
    const ok = document.execCommand("copy");
    t.remove();
    return ok;
  } catch { return false; }
}

/** A short-lived bar offering to put back whatever was just removed. */
let toastTimer = null;
function toast(text, undo) {
  const el = $("#toast");
  $("#toastText").textContent = text;
  $("#toastUndo").hidden = !undo;
  el.hidden = false;
  // Above any dialog that is open. A modal dialog is drawn in the top layer, over everything on the page, so a
  // toast that was only on the page went on behind it: every message said with a dialog open was never seen.
  // Shown as a popover it joins the top layer itself, over the dialogs already there.
  if (el.showPopover) {
    el.popover = "manual";
    try { if (el.matches(":popover-open")) el.hidePopover(); el.showPopover(); } catch {}
  }
  el.classList.add("in");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 9000 : 3500);

  $("#toastUndo").onclick = async () => {
    hideToast();
    await api("/undo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(undo),
    });
    await refreshAfterRestore();
    refreshBin();
    toast("Put back.");
  };
}
function hideToast() {
  $("#toast").classList.remove("in");
  setTimeout(() => {
    const el = $("#toast");
    try { if (el.matches?.(":popover-open")) el.hidePopover(); } catch {}
    el.hidden = true;
  }, 200);
}

/** Wraps a delete response so every path offers the same undo. */
function offerUndo(r, noun, n = 1) {
  if (r?.undo) toast(`${n} ${noun}${n > 1 ? "s" : ""} deleted.`, r.undo);
  refreshBin();
}

// Hearth's own phone app: an Android WebView showing the server on the phone itself. "localhost" here is the phone.
const ON_PHONE = /Android/i.test(navigator.userAgent) && /^(127\.0\.0\.1|localhost)$/.test(location.hostname);
const S = { onPhone: ON_PHONE, chatId: null, charName: "", charAvatar: "", personaAvatar: "", personaName: "You", editing: null, busy: false, abort: null,
  // Which chat is generating right now. Not the same as chatId: you can open
  // another chat while a reply is still coming in, and Stop must still reach
  // the one that is actually running.
  generating: null,
  // Group chats: everyone in the room, and who the next turn is aimed at.
  cast: [], speaker: null };

// ---- prose --------------------------------------------------------------

// Quotes too: this goes into attributes (value="…", title="…") as often as between tags, and an unescaped
// quote there cut a name off at it — and let whatever followed it out of the attribute.
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/*
 * Reading something we left for ourselves last time.
 *
 * Every write in here is already wrapped, because storage can be full or
 * switched off; the reads were not, and they are the half that matters. In
 * private browsing on iOS — which is where a lot of guests will open a link
 * somebody sent them — touching localStorage throws outright, and an
 * unguarded read in a boot path does not degrade, it stops the boot.
 */
function recall(key, fallback = "") {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

/**
 * Blocks a preset asks the model to plan in, rather than to say.
 *
 * The big roleplay presets — Lucid Loom, Nemo, DEUS EX MACHINA — all work the
 * same way: the model writes its working out into named blocks and the scene
 * into one of its own. In SillyTavern a pile of regex scripts hides the
 * working; anybody who brings the preset here without those scripts gets the
 * whole apparatus in every reply, which is the reader looking at the
 * scaffolding instead of the building.
 *
 * So they fold. Not hidden — folded, because it is genuinely useful to open
 * the plan when a scene goes somewhere strange, and because silently deleting
 * a third of what the model said is a thing an app should never do on a guess.
 */
const FOLDED = "scene_plan|scene-plan|sceneplan|plan|tracker|status|momentum|analysis|reasoning|notes";

/**
 * Structured tags a model may wrap its answer in. SillyTavern-style prompts ask
 * for these, and a reply full of visible `<true_thoughts>` is the reader seeing
 * the scaffolding instead of the scene. Known tags become real elements; any
 * other tag is stripped and its text kept, so nothing silently disappears.
 *
 * `prose` is the odd one and the important one: it is not scaffolding, it is
 * the scene. It gets unwrapped and read as what it is.
 */
const TAGGED = new RegExp(
  `<(prose|true_thoughts|thoughts|threads|thinking|${FOLDED})\\b([^>]*)>([\\s\\S]*?)<\\/\\1\\s*>`,
  "gi",
);

/** Straight and curly quotes both \u2014 models are not consistent about it. */
const attr = (attrs, name) =>
  (attrs.match(new RegExp(name + '\\s*=\\s*["\'\u201c\u201d]?([^"\'\u201c\u201d>]+)', "i"))?.[1] ?? "").trim();

/**
 * The inline styling - quotes, bold, italics - over text that has already
 * been escaped. Split out of plain() so the regex-script renderer can style
 * the text *inside* markup a script produced, without escaping that markup.
 * See sanitise().
 */
function styleInline(escaped) {
  // The span is written without quotes in it (class=say), so no later rule here can mistake its own markup for
  // dialogue. Straight quotes arrive escaped — esc() turns " into &quot; — and a regex script's markup may still
  // carry bare ones, but never one that opens an attribute's value (="…").
  return escaped
    .replace(/&quot;((?:(?!&quot;)[^\n])+)&quot;/g, "<span class=say>&ldquo;$1&rdquo;</span>")
    .replace(/(?<![=\w])"([^"\n<>]+)"/g, "<span class=say>&ldquo;$1&rdquo;</span>")
    .replace(/\u201c([^\u201d\n]+)\u201d/g, "<span class=say>&ldquo;$1&rdquo;</span>")
    .replace(/\*\*\*([^\n]+?)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*([^\n]+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\n]+?)\*/gm, "$1<em>$2</em>");
}

/**
 * Escapes, drops any leftover tag, and applies the usual dialogue styling.
 *
 * Bold runs before italic: the italic rule cannot match `**like this**` (its
 * body excludes `*`), so without a bold pass first every `**heading**` a
 * preset asks a model for arrives with its asterisks showing.
 */
/**
 * Markup a model may reasonably have meant to be rendered, rather than read.
 * A preset that asks for styled blocks — DEUS EX MACHINA does — gets replies
 * carrying a stylesheet and a few divs, and flattening those to text is how
 * you end up reading somebody's CSS in the middle of a scene.
 */
const LOOKS_LIKE_MARKUP = /<(style|div|span|details|summary|table|tbody|tr|td|font|ul|ol|li|p)\b[^>]*>/i;

function plain(text) {
  return styleInline(esc(
    String(text ?? "")
      // A style or script block is not prose. Dropping only the tags left the
      // whole stylesheet on screen as if the model had written an essay in CSS.
      .replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<\/?[a-z_][\w-]*(\s[^>]*)?>/gi, ""),
  ));
}

/** Prose, unless it is markup, in which case render it rather than read it. */
function segment(text) {
  // Last, so it only ever sees what the named renderers above left behind.
  return strayMarks(verbs(dice(LOOKS_LIKE_MARKUP.test(text) ? sanitise(text) : plain(text))));
}

/**
 * A scene the narrator moved everyone to, and a person it decided exists.
 *
 * The narrator writes these itself, mid-sentence — nobody types them — and
 * the server has already settled them by the time they arrive here, so
 * [[scene: the mill at night]] is a place that is now recorded and
 * [[npc: Marla]] is somebody with a card. What is left is drawing them as
 * what they are: a chapter rule across the message, and a name worth
 * remembering set apart from the prose around it.
 *
 * Runs over already-escaped text, like dice, so nothing captured here is
 * escaped again — doing it twice is how "Tom & Jerry" becomes "Tom &amp;amp;".
 */
/** How a narrator separates a name from the person. Mirrors SPLIT in verbs.ts. */
const NPC_SPLIT = /\s*(?:[—–]|,|:|;|\s-\s|\()\s*/;

/*
 * esc() escapes the three characters that matter between tags and leaves the
 * quote alone, which is right for text and wrong for an attribute value. These
 * strings are going into one.
 */
const quot = (s) => String(s).replace(/"/g, "&quot;");

function verbs(html) {
  return html
    .replace(
      /\[\[scene:\s*([^\]\n]{1,160}?)\s*\]\]/gi,
      (_whole, where) =>
        `<span class="scenemark"><span class="scenerule"></span>` +
        `<span class="scenewhere">${where}</span>` +
        `<span class="scenerule"></span></span>`,
    )
    /*
     * Somebody the narrator decided exists.
     *
     * The settled form is only a name — everything about them has moved onto a
     * card in the scene panel — which left the pill in the prose a dead label:
     * a gold name you could not press, standing for a description kept
     * somewhere you had to already know about. "Is this supposed to expand, or
     * is it intentionally mysterious like this" is how that landed, and
     * mysterious was not the intention.
     *
     * So the pill opens onto who they are, in the chat, where they were named.
     *
     * Splitting the payload here rather than trusting the settled form is what
     * makes that work in both rooms. Verbs are only resolved at the table, so
     * a story-mode chat still has the whole thing inline — and that half used
     * to draw as a pill with a sentence crammed inside it if it fitted under
     * sixty characters, and as raw brackets if it did not. Same feature, three
     * appearances. Now: the name, and the rest on tap, wherever it came from.
     */
    .replace(
      /\[\[npc:\s*([^\]\n]{1,240}?)\s*\]\]/gi,
      (whole, payload) => {
        const [rawName, ...rest] = String(payload).split(NPC_SPLIT);
        const name = rawName.trim().replace(/[.!?]+$/, "");
        // The same bounds readNpc uses. A bracket holding a sentence is a model
        // describing a moment, not naming a person, and the server leaves those
        // alone — so this must too, or the two disagree about what is a name.
        if (!name || name.length > 48 || name.split(/\s+/).length > 5) return whole;
        const brief = rest.join(", ").trim();
        return `<span class="metnpc" role="button" tabindex="0"` +
          ` data-name="${quot(name)}"` +
          (brief ? ` data-brief="${quot(brief)}"` : "") +
          `>${name}</span>`;
      },
    )
    /*
     * The order everyone acts in, once a fight starts.
     *
     * Drawn as the list it is rather than as a sentence, because the one
     * thing anybody wants from initiative is to find their own name in it
     * quickly. The rolls are shown: a fight you cannot see the dice of is a
     * fight the narrator could have made up, which is what the whole bracket
     * protocol exists to stop.
     */
    .replace(
      /\[\[initiative:\s*([^\]\n]{1,400}?)\s*\]\]/gi,
      (_whole, list) => {
        const rows = list.split(/,\s*/).map((entry) => {
          const m = entry.match(/^(.*?)\s+(-?\d+)$/);
          if (!m) return "";
          return `<span class="initrow"><span class="initname">${m[1]}</span>` +
                 `<span class="initroll">${m[2]}</span></span>`;
        }).join("");
        return rows
          ? `<span class="initiative"><span class="inithead">Initiative</span>${rows}</span>`
          : _whole;
      },
    )
    // A hit, or a mending. "down" rather than a number is somebody at zero,
    // which the story decides the rest of.
    .replace(
      /\[\[hp:\s*([^\]\n]{1,60}?)\s+([+-]\d{1,3}),\s*([^\]\n]{1,12}?)\s*\]\]/gi,
      (_whole, who, delta, left) =>
        `<span class="hpchip ${delta.startsWith("+") ? "mend" : "hurt"}` +
        `${left === "down" ? " downed" : ""}">` +
          `<span class="hpwho">${who}</span>` +
          `<span class="hpdelta">${delta.replace("-", "−")}</span>` +
          `<span class="hpleft">${left}</span>` +
        `</span>`,
    )
    // Whose go it is. Quiet, because the tracker at the bottom of the screen
    // is where you actually read this — but present, so a plain-text export
    // still says who was up.
    .replace(
      /\[\[turn:\s*([^\]\n]{1,60}?)\s*\]\]/gi,
      (_whole, who) => `<span class="turnmark">${who}</span>`,
    )
    /*
     * The world moving on, marked by the narrator and kept by Story World.
     *
     * Time passing is a divider, the same as a change of scene, because it
     * is one — "three days pass" is where the next chapter starts. The rest
     * are quiet marks in the line: something the chronicle now remembers, a
     * group the host is asked about, the party's standing moving, supplies
     * running low. Present, so the reader sees the game noticed; small,
     * because the story is the thing being read.
     */
    .replace(
      /\[\[passed:\s*([^\]\n]{1,80}?)\s*\]\]/gi,
      (_whole, how) =>
        `<span class="scenemark"><span class="scenerule"></span>` +
        `<span class="scenewhere passed">${how} pass</span>` +
        `<span class="scenerule"></span></span>`,
    )
    .replace(
      /\[\[(event|faction|supplies):\s*([^\]\n]{1,160}?)\s*\]\]/gi,
      (_whole, kind, what) => `<span class="worldmark ${kind.toLowerCase()}">${what}</span>`,
    )
    .replace(
      /\[\[standing:\s*([^\]\n]{1,100}?)\s+([+\u2212-]\d{1,3})\s*\]\]/gi,
      (_whole, who, delta) =>
        `<span class="worldmark standing ${delta.startsWith("+") ? "up" : "down"}">${who} <b>${delta}</b></span>`,
    )
    .replace(
      /\[\[fight over\]\]/gi,
      `<span class="scenemark"><span class="scenerule"></span>` +
        `<span class="scenewhere over">the fight is over</span>` +
        `<span class="scenerule"></span></span>`,
    )
    /*
     * A check against a sheet, which is a roll and was being shown as text.
     *
     * The dice renderer below only knows notation — 2d6+3 — and a check is
     * written "Dexterity check: 11 +0 = 11", so every ability check in a game
     * arrived on screen as literal double brackets. It is the same object as a
     * die roll and gets drawn as one, with the working kept on the title where
     * a roll you cannot check is a roll somebody could have made up.
     */
    .replace(
      /\[\[([A-Za-z][A-Za-z ]{2,20}?):\s*(-?\d+)\s*([+-]\s*\d+)?\s*=\s*(-?\d+)\s*\]\]/g,
      (_whole, label, die, mod, total) =>
        `<span class="roll" title="${label} — ${die}${mod ? ` ${mod}` : ""}">` +
          `<span class="die">${total}</span>` +
          `<span class="rollnote">${label}</span>` +
        `</span>`,
    );
}

/**
 * Anything still in double brackets when everything else has had its turn.
 *
 * The narrator invents marks. Told about six it will write a seventh — an
 * [[Attack: 1d20+0]] it never rolled, a bare [[fight:]] with nothing after
 * it — and whatever is not recognised was being printed as raw brackets in
 * the middle of the prose. Which is the worst of both: it means nothing to
 * the reader and it looks broken.
 *
 * So the leftovers are drawn quietly rather than shown or thrown away. Kept,
 * because it is what the narrator actually said and hiding it would make a
 * roll disappear; quiet, because it is not for reading.
 */
function strayMarks(html) {
  return html.replace(
    /\[\[([^\]\n]{0,120}?)\]\]/g,
    (_whole, body) => (body.trim()
      ? `<span class="straymark" title="the narrator wrote this">${body.trim()}</span>`
      : ""),
  );
}

/**
 * A resolved roll, drawn as dice rather than left as brackets.
 *
 * The server writes them as [[2d6+3: 4, 5 + 3 = 12]] — notation, the working,
 * the total — and this pulls the total out to be the thing you actually see.
 * Run over already-escaped text, so it only ever matches what the server put
 * there and never introduces markup of its own.
 */
function dice(html) {
  return html.replace(
    /*
     * The `=` is required, not optional.
     *
     * describeRoll writes arithmetic only when there is arithmetic to show: two
     * dice or a modifier gives "2d6+3: 4, 5 + 3 = 12", and a lone die gives
     * "1d20: 18". With the equals optional this pattern happily ate the second
     * form as well — lazily matching "1" as the working and "8" as the total,
     * so every d20 of ten or more displayed as its last digit and the tooltip
     * showed its first. Which is a spectacular way to lose a game.
     */
    /\[\[(\d+d\d+(?:[+-]\d+)?):\s*([^\]]+?)\s*=\s*(\d+)\]\]/g,
    (_whole, notation, working, total) =>
      `<span class="roll" title="${esc(notation)} — ${esc(working)}">` +
        `<span class="die">${esc(total)}</span>` +
        `<span class="rollwhat">${esc(notation)}</span>` +
      `</span>`,
  ).replace(
    // A single die with no arithmetic: "[[1d20: 17]]".
    /\[\[(\d+d\d+):\s*(\d+)\]\]/g,
    (_whole, notation, total) =>
      `<span class="roll" title="${esc(notation)}">` +
        `<span class="die">${esc(total)}</span>` +
        `<span class="rollwhat">${esc(notation)}</span>` +
      `</span>`,
  );
}

/** A folded list of story threads, one row per bullet, its `[state]` a chip. */
function threadsEl(inner) {
  const head = inner.match(/<summary>([\s\S]*?)<\/summary>/i)?.[1] ?? "Story threads";
  const rows = inner
    .replace(/<summary>[\s\S]*?<\/summary>/i, "")
    .split("\n")
    .map((l) => l.trim().replace(/^[-*]\s*/, ""))
    .filter((l) => l && !/^<\/?\w/.test(l))
    .map((l) => {
      const m = l.match(/^\[([^\]]+)\]\s*(.*)$/);
      return m
        ? `<li><span class="tchip ${esc(m[1].toLowerCase().replace(/\W+/g, ""))}">${esc(m[1])}</span>${plain(m[2])}</li>`
        : `<li>${plain(l)}</li>`;
    })
    .join("");
  return `<details class="threads"><summary>${plain(head.replace(/\*\*/g, ""))}</summary><ul>${rows}</ul></details>`;
}

function thoughtEl(attrs, inner) {
  const who = attr(attrs, "character") || attr(attrs, "name");
  return `<aside class="thought">` +
    (who ? `<span class="twho">${esc(who)}</span>` : "") +
    `<span class="ttext">${plain(inner.trim())}</span></aside>`;
}

/**
 * One of the model's working-out blocks, folded shut.
 *
 * The label comes from the tag, because that is what the preset author called
 * it and they were describing it to a reader as much as to a model. An inner
 * `<summary>` — several presets write one — is used instead, since a sentence
 * beats a noun.
 */
function foldEl(tag, inner) {
  const found = inner.match(/<summary>([\s\S]*?)<\/summary>/i);
  const one = found?.[1]?.trim().replace(/\s+/g, " ");
  /*
   * Only if it is actually a summary.
   *
   * Presets are not consistent about this: some write a sentence in there and
   * some write the whole table, and a `<details>` whose closed label is forty
   * lines of status block is worse than no label at all. Short and on one line
   * or the tag's own name is used instead — and the text stays in the body
   * either way, so nothing is lost by not believing it.
   */
  const said = one && one.length <= 80 && !/\n/.test(found[1].trim()) ? one : "";
  const name = String(tag).replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  // The whole element goes when its text becomes the label, not just its
  // tags: leaving the text behind printed the summary twice, once shut and
  // once open, which reads as the model having repeated itself.
  const body = (said ? inner.replace(found[0], "") : inner)
    .replace(/<\/?(details|summary)\s*>/gi, "")
    .trim();
  return `<details class="threads plan"><summary>${plain(said || name)}</summary>` +
    `<div class="planbody">${segment(body)}</div></details>`;
}

/**
 * Trackers written as headed blocks instead of tags.
 *
 * Some presets, and some models left to themselves, write their sheets as
 * plain text — `@Status`, `@Tracker`, `@Story Threads` on a line of their own
 * with the entries under it — and with no tag around them there was nothing
 * to fold, so the whole apparatus sat in the reply as if it were the scene.
 * A heading is a line that is only `@` and a few capitalised words; its block
 * runs to the next blank line. Neighbouring blocks become one fold, labelled
 * with their headings, through the same <tracker> path the tagged kind takes.
 */
const AT_HEADING = /^@([A-Z][A-Za-z'’]*(?: [A-Za-z'’]+){0,3})\s*:?\s*$/;
function foldAtBlocks(src) {
  if (!/(^|\n)@[A-Z]/.test(src)) return src;
  const lines = src.split("\n");
  const out = [];
  for (let i = 0; i < lines.length;) {
    if (!AT_HEADING.test(lines[i].trim())) { out.push(lines[i++]); continue; }
    const heads = [];
    const body = [];
    let j = i;
    // One or more headed blocks, blank lines between them allowed.
    while (j < lines.length && AT_HEADING.test(lines[j].trim())) {
      const head = lines[j].trim().match(AT_HEADING)[1];
      let k = j + 1;
      const rows = [];
      while (k < lines.length && lines[k].trim()) rows.push(lines[k++]);
      if (!rows.length) break;
      heads.push(head);
      body.push(`**${head}**`, ...rows, "");
      j = k;
      while (j < lines.length && !lines[j].trim() && j + 1 < lines.length && AT_HEADING.test(lines[j + 1].trim())) j++;
    }
    if (!heads.length) { out.push(lines[i++]); continue; }
    const label = heads.join(" · ");
    out.push(`<tracker>${label.length <= 80 ? `<summary>${label}</summary>` : ""}\n${body.join("\n").trim()}\n</tracker>`);
    i = j;
  }
  return out.join("\n");
}

/** Whether the model's tracker sheets show in replies at all. Off by default; Story World settings. */
let showTrackers = false;
const TRACKER_TAGS = /^(tracker|status)$/i;

function prose(text) {
  const src = foldAtBlocks(showTrackers ? String(text ?? "") : withoutSheets(String(text ?? "")));
  let out = "";
  let last = 0;
  let m;
  // Its own regex object: `prose` recurses into this function for what is
  // inside a <prose> block, and a shared `lastIndex` would be trampled by the
  // inner pass and skip everything after it in the outer one.
  const re = new RegExp(TAGGED.source, "gi");
  while ((m = re.exec(src))) {
    out += segment(src.slice(last, m.index));
    const tag = m[1].toLowerCase();
    out +=
      tag === "prose" ? prose(m[3])
      : tag === "threads" ? threadsEl(m[3])
      : TRACKER_TAGS.test(tag) && !showTrackers ? ""
      : new RegExp(`^(?:${FOLDED})$`, "i").test(tag) ? foldEl(tag, m[3])
      : thoughtEl(m[2], m[3]);
    last = m.index + m[0].length;
  }
  return out + segment(src.slice(last));
}


// ---- regex scripts --------------------------------------------------------

/**
 * SillyTavern regex scripts, display half. The server owns the prompt half in
 * src/regex.ts and never sends the two out of step: this list comes from
 * GET /api/regex, the same rows assembly reads.
 *
 * A display script exists to turn a model's raw block into something readable
 * — DEUS EX MACHINA folds its `<status>` dump into a card — so unlike every
 * other path in this file, its output is markup and has to survive as markup.
 * That is what sanitise() below is for.
 */
let regexScripts = [];
/**
 * Display scripts that need SillyTavern's macro engine, and the open chat's variables for it (D-0057). The page runs
 * the engine itself (public/stmacro.js): a replacement's macros are evaluated after its match is in it, as upstream
 * does — DEUS's format check builds `{{#if .scratchpad$17}}` from the match. Evaluated on copies: drawing changes
 * nothing. Without these, DEUS's tripwire ("Macro engine off") matched every reply.
 */
let spellEnv = null;
async function refreshSpellMacros() {
  const id = S.chatId;
  if (!id || !regexScripts.length || typeof STMacro === "undefined") { spellEnv = null; return; }
  try {
    const got = await api(`/chats/${id}/spells`);
    if (S.chatId === id) spellEnv = got && Array.isArray(got.ids) && got.ids.length ? { ...got, ids: new Set(got.ids) } : null;
  } catch { spellEnv = null; }
}
function spellMacro(text) {
  const e = spellEnv;
  return STMacro.evaluate(text, { locals: structuredClone(e.locals), globals: structuredClone(e.globals), values: e.values,
    pickKey: e.pickKey, lastMessageAt: e.lastMessageAt ? new Date(e.lastMessageAt) : null }).text;
}
/** Mirrors findWith() in src/regex.ts with the engine: raw, or each macro's value escaped. */
function spellFind(s) {
  if (!s.substitute) return s.find;
  return s.substitute === 2
    ? String(s.find).replace(/\{\{(?:(?!\{\{|\}\})[\s\S])*\}\}/g, (m) => spellMacro(m).replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"))
    : spellMacro(s.find);
}

async function refreshRegex() {
  const list = await api("/regex");
  regexScripts = Array.isArray(list) ? list : [];
  await refreshSpellMacros();
  renderRegexList();
  // The preset cards count their spells.
  if (typeof renderPresetList === "function" && presetsCache.length) renderPresetList();
}

/** Mirrors src/regex.ts compile(): "/pattern/flags", or a bare pattern. */
function compileScript(find) {
  const raw = String(find || "").trim();
  if (!raw) return null;
  const m = raw.match(/^\/([\s\S]*)\/([dgimsuy]*)$/);
  try {
    return m ? new RegExp(m[1], m[2]) : new RegExp(raw);
  } catch {
    return null;
  }
}

/** Mirrors src/regex.ts applies(), for the display side only. */
function scriptApplies(s, placement, depth) {
  // A preset's own spells rest while another preset is in use.
  if (!s.enabled || !s.display || s.active === false) return false;
  if (!Array.isArray(s.placement) || !s.placement.includes(placement)) return false;
  if (s.minDepth !== null && s.minDepth !== undefined && depth < s.minDepth) return false;
  if (s.maxDepth !== null && s.maxDepth !== undefined && depth > s.maxDepth) return false;
  return true;
}

/** Mirrors findWith() in src/regex.ts: SillyTavern's substituteRegex. */
function scriptFind(s, names) {
  if (!s.substitute) return s.find;
  const fill = (v) => (s.substitute === 2 ? String(v ?? "").replace(/[.*+?^${}()|[\]\\/]/g, "\\$&") : String(v ?? ""));
  return String(s.find).replace(/\{\{char\}\}/gi, fill(names.char)).replace(/\{\{user\}\}/gi, fill(names.user));
}

function applyDisplayScripts(text, placement, depth) {
  let out = String(text ?? "");
  const names = { char: S.charName, user: S.personaName };
  for (const s of regexScripts) {
    if (!scriptApplies(s, placement, depth)) continue;
    const ev = !!spellEnv && spellEnv.ids.has(s.id);
    const re = compileScript(ev ? spellFind(s) : scriptFind(s, names));
    if (!re) continue;
    const trim = Array.isArray(s.trim) ? s.trim : [];
    try {
      out = out.replace(re, (...args) => {
        const groups = args.slice(0, -2).map((g) =>
          typeof g === "string" ? trim.reduce((acc, t) => acc.split(t).join(""), g) : "");
        const filled = String(s.replace ?? "")
          .replace(/\{\{match\}\}/gi, groups[0] ?? "")
          .replace(/\{\{char\}\}/gi, () => names.char ?? "{{char}}")
          .replace(/\{\{user\}\}/gi, () => names.user ?? "{{user}}")
          .replace(/\$(\d+)/g, (_, d) => groups[Number(d)] ?? "");
        // Then the rest of its macros, once the match is in it.
        return ev ? spellMacro(filled) : filled;
      });
    } catch {
      // A pathological pattern is the script's bug, not a reason to lose the
      // message it was pointed at.
    }
  }
  return out;
}

/**
 * What a display script is allowed to produce.
 *
 * Everything else in Hearth escapes model output on principle, and that stays
 * true: this runs only over text a script has actually rewritten, and only
 * these tags and attributes survive. No script, no iframe, no event handler,
 * no javascript: URL — a regex pack is downloaded from the internet like any
 * other, and one that could run code would be a much worse problem than an
 * unstyled status block.
 */
const ALLOWED_TAGS = new Set([
  "div", "span", "p", "br", "hr", "b", "i", "em", "strong", "small", "u", "s",
  "details", "summary", "style", "ul", "ol", "li", "blockquote", "code", "pre",
  "table", "thead", "tbody", "tr", "td", "th", "font", "h1", "h2", "h3", "h4",
]);
const ALLOWED_ATTRS = new Set(["class", "style", "color", "colspan", "rowspan", "open", "title"]);
/** Text inside these is code or CSS; styling it would corrupt it. */
const VERBATIM = new Set(["style", "code", "pre"]);
/** A selector that would reach outside the message it came with. */
const GLOBAL_SELECTOR = /(^|[},])\s*(\*|html|body|:root)(?![\w-])/i;

/**
 * A message's stylesheet, made to reach only into messages. Every rule's selector is put under .body, read by the
 * browser's own CSS parser rather than by pattern: a rule aimed at the app around the message — ".drawer
 * { display: none }", the settings fields — slipped past the check for html, body and *, and restyled the app for
 * as long as the message was on screen. What is not a rule for a message (@import, which would fetch from anywhere)
 * is left out.
 */
function scopedSheet(css) {
  let sheet;
  try { sheet = new CSSStyleSheet(); sheet.replaceSync(String(css ?? "")); } catch { return ""; }
  const split = (sel) => {
    const out = []; let depth = 0, cur = "";
    for (const ch of sel) {
      if (ch === "(" || ch === "[") depth++;
      else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
      if (ch === "," && !depth) { out.push(cur); cur = ""; } else cur += ch;
    }
    return [...out, cur].map((x) => x.trim()).filter(Boolean);
  };
  const walk = (rules) => [...rules].map((r) => {
    if (r instanceof CSSStyleRule) return `${split(r.selectorText).map((x) => `.body ${x}`).join(", ")} { ${r.style.cssText} }`;
    if (r instanceof CSSMediaRule) return `@media ${r.conditionText} { ${walk(r.cssRules)} }`;
    if (typeof CSSSupportsRule !== "undefined" && r instanceof CSSSupportsRule) return `@supports ${r.conditionText} { ${walk(r.cssRules)} }`;
    if (r instanceof CSSKeyframesRule || r instanceof CSSFontFaceRule) return r.cssText;
    return "";
  }).join("\n");
  return walk(sheet.cssRules);
}

function sanitise(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const root = doc.body.firstElementChild;

  /**
   * One node. Dropping a disallowed wrapper promotes its children into the
   * parent, and those promoted children have to be walked too — they were not
   * in the caller's snapshot of the child list, so an earlier version left
   * everything inside an unknown tag unstyled, asterisks and all.
   */
  const visit = (node, verbatim) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (verbatim) return;
      // Style the prose without touching the markup around it.
      const span = doc.createElement("span");
      span.innerHTML = styleInline(esc(node.data));
      node.replaceWith(...span.childNodes);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) { node.remove(); return; }

    const tag = node.tagName.toLowerCase();
    /**
     * A stylesheet may dress up the block it arrived with, and must not touch
     * the app around it. A rule aimed at html, body, :root or * would restyle
     * every panel on the page and survive until a reload, so such a sheet is
     * dropped whole rather than picked apart — a preset's own classes, which
     * is all any of them actually use, come through untouched.
     */
    if (tag === "style" && GLOBAL_SELECTOR.test(node.textContent || "")) {
      node.remove();
      return;
    }
    if (tag === "style") {
      const css = scopedSheet(node.textContent || "");
      if (!css.trim()) { node.remove(); return; }
      node.textContent = css;
      for (const attr of [...node.attributes]) node.removeAttribute(attr.name);
      return;
    }
    if (!ALLOWED_TAGS.has(tag)) {
      const kids = [...node.childNodes];
      node.replaceWith(...kids);
      for (const k of kids) visit(k, verbatim);
      return;
    }
    for (const attr of [...node.attributes]) {
      const name = attr.name.toLowerCase();
      const value = attr.value;
      if (!ALLOWED_ATTRS.has(name) || /^\s*javascript:/i.test(value) ||
          (name === "style" && /expression\s*\(|url\s*\(\s*["']?\s*javascript:/i.test(value))) {
        node.removeAttribute(attr.name);
      }
    }
    const inner = verbatim || VERBATIM.has(tag);
    for (const k of [...node.childNodes]) visit(k, inner);
  };

  for (const k of [...root.childNodes]) visit(k, false);
  return root.innerHTML;
}

/**
 * One message, rendered. Display scripts run first; if any of them changed the
 * text it is treated as markup and sanitised, otherwise the ordinary escaping
 * path applies and nothing about the app's usual behavior changes.
 */
/**
 * The model's tracker sheets, gone — <status>/<tracker> blocks and the headed
 * @Status kind — before anything else sees the reply. Done here, at the door,
 * because a preset's display scripts send a reply down a different path from
 * prose(), and that path never hid them.
 */
function withoutSheets(text) {
  if (!/<(status|tracker)\b/i.test(text) && !/(^|\n)\s*@[A-Z]/.test(text)) return text;
  const lines = text.replace(/<(status|tracker)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "").split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!AT_HEADING.test(lines[i].trim())) { out.push(lines[i]); continue; }
    let k = i + 1;
    while (k < lines.length && lines[k].trim()) k++;
    if (k === i + 1) { out.push(lines[i]); continue; } // a lone "@Name" line is not a sheet
    i = k - 1;
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function renderBody(text, placement, depth) {
  const full = String(text ?? "");
  const raw = showTrackers ? full : withoutSheets(full);
  if (!regexScripts.length) return prose(raw);
  // A preset's display scripts see the reply whole (I-W35): DEUS draws its own <tracker> and <status> cards and checks
  // that the reply has them. Hidden before they ran, its format check called them missing on every reply. A sheet no
  // script drew is still hidden while "Show tracker sheets" is off.
  const scripted = applyDisplayScripts(full, placement, depth);
  if (scripted === full) return prose(raw);
  return sanitise(showTrackers ? scripted : withoutSheets(scripted));
}

// ---- thread -------------------------------------------------------------

/**
 * Which member actually said this. In a solo chat it is always S.charName —
 * the character_id lookup and the name fallback both resolve to them anyway.
 * In a group, matching by character_id is exact; the name fallback exists for
 * rows saved before group chats stored one.
 */
/** The narrator's turn (I-W18): saved under this name with no character. Mirrors TELLER_NAME in index.ts. */
const TELLER_NAME = "The narrator";
const isTellerTurn = (m) => !!m && m.role === "assistant" && !m.character_id && m.name === TELLER_NAME;

function speakerOf(m) {
  if (m.role === "user") {
    /*
     * At a table with other people in it, a turn belongs to whoever took it.
     *
     * Alone, every user turn is yours, so the persona's name is the right
     * answer and the stored one was never consulted. With four people at the
     * table that reads as four turns by "You" — a transcript nobody can
     * follow, including the narrator, which is handed the same names.
     */
    // At somebody else's table the host's turns are signed with the host's
    // name, and the transcript a guest gets carries names but not faces, so
    // the host's face comes from the table itself.
    const host = GUEST.on ? GUEST.state?.host : null;
    if (host && m.name && m.name === host.name) return { name: host.name, avatar: m.avatar || host.avatar || "" };
    if (m.name && m.name !== S.personaName) {
      // Signed with who wrote it: their own face, if they are one of your personas.
      return { name: m.name, avatar: m.avatar || personaCache.find((p) => p.name === m.name)?.avatar || "" };
    }
    // An unsigned turn at somebody else's table is the host's, never this
    // guest's: the host's turns were saved without a name until they were signed.
    if (GUEST.on) {
      if (m.name) return { name: m.name, avatar: m.avatar || "" };
      return { name: host?.name || "The host", avatar: host?.avatar || "" };
    }
    return { name: S.personaName, avatar: S.personaAvatar };
  }
  // The narrator's turn in a group story (I-W18): nobody's card, so nobody's face — said as the narrator.
  if (isTellerTurn(m)) return { name: TELLER_NAME, avatar: "" };
  const byId = m.character_id && S.cast.find((c) => c.id === m.character_id);
  const byName = !byId && m.name && S.cast.find((c) => c.name === m.name);
  const found = byId || byName;
  return found ? { name: found.name, avatar: found.avatar } : { name: S.charName, avatar: S.charAvatar };
}

/**
 * Drops a speaker's own name from the front of their line before drawing it.
 *
 * Group prompts label each reply with who said it, models copy the habit, and
 * the label used to be saved and then prefixed again next turn. The server no
 * longer stores it, but transcripts written before that fix still carry it —
 * sometimes several deep — and the plate above the message already says who
 * is talking.
 */
function stripLabel(text, name) {
  const who = (name || "").trim();
  if (!who) return text || "";
  let out = text || "";
  for (;;) {
    const lead = out.replace(/^[\s>*_]+/, "");
    if (lead.slice(0, who.length).toLowerCase() !== who.toLowerCase()) return out;
    const sep = lead.slice(who.length).match(/^\s*:[ \t]*/);
    if (!sep) return out;
    out = lead.slice(who.length + sep[0].length);
  }
}

/**
 * `depth` is how far back from the newest message this one sits, counting the
 * newest as 0. Regex scripts use it — "remove older <status> blocks" is
 * expressed as a depth floor — so it has to be passed in rather than guessed.
 */
function messageEl(m, depth = 0) {
  const el = document.createElement("article");
  el.className = "msg" + (m.role === "user" ? " mine" : "");
  el.dataset.id = m.id ?? "";
  el.dataset.raw = m.content ?? "";
  // Whose voice reads it aloud: the character who said it; yours is read in the default voice.
  el.dataset.voiceOf = m.role === "user" || isTellerTurn(m) ? "" : m.character_id || S.cast.find((c) => c.name === m.name)?.id || chatMeta?.character_id || "";
  // Read in the narrator's voice, all of it: nobody's card is behind it.
  if (isTellerTurn(m)) el.dataset.teller = "1";
  const { name: who, avatar: face } = speakerOf(m);
  el.innerHTML =
    `<div class="who">${medallion(face, who)}<span class="nametext">${esc(who)}</span></div>` +
    `<div class="plate">${inlay(face, who)}<span class="platename">${esc(who)}</span>` +
    `<div class="meta-line">${metaLine(m)}${statsLine(m)}</div>` +
    swipeBar(m) +
    thinkBlock(m) +
    `<div class="body">${renderBody(
        stripLabel(m.content, m.role === "user" ? "" : who),
        m.role === "user" ? 1 : 2,
        depth,
      )}</div>` +
    (m.id ? tools() : "") +
    `</div>`;
  const bar = el.querySelector(".swipes");
  if (bar) capSwipes(bar);
  extNotify("message:render", el, m);
  return el;
}
function metaLine(m) {
  const d = new Date(m.created_at ?? Date.now());
  const stamp = d.toLocaleString(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  });
  return esc(stamp);
}

/**
 * How many more takes a reply may have at the table. Mirrors the server's
 * allowance so the button greys out instead of failing when you press it.
 */
let tableSwipes = 3;

/**
 * The forward arrow does two jobs: step to an alternate that already exists,
 * and — at the end of the line — ask for a new one. Only the second is capped,
 * so a game with no swipes left can still look back through the takes it has.
 */
function capSwipes(bar) {
  const next = bar.querySelector('[data-swipe="1"]');
  if (!next) return;
  const count = Number(bar.dataset.count) || 1;
  const spent = count - 1;                       // the first take is not a swipe
  const atEnd = (Number(bar.dataset.i) || 0) >= count - 1;
  const capped = document.body.dataset.mode === "tabletop" && spent >= tableSwipes;
  next.disabled = atEnd && capped;
  next.title = next.disabled
    ? (tableSwipes === 0
        ? "No swipes at this table. What happened, happened."
        : `That is all ${tableSwipes} swipes this table allows.`)
    : "";
}

function swipeBar(m) {
  const n = Math.max(1, (m.swipes ? JSON.parse(m.swipes).length : 1));
  const i = (m.swipe_index ?? 0) + 1;
  return `<div class="swipes" data-count="${n}" data-i="${i - 1}">` +
    `<button data-swipe="-1" ${i <= 1 ? "disabled" : ""} aria-label="Previous alternate">&lsaquo;</button>` +
    `<span class="sn">${i} / ${n}</span>` +
    `<button data-swipe="1" aria-label="Next alternate">&rsaquo;</button></div>`;
}

const ICON = {
  copy: `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>`,
  tick: `<svg viewBox="0 0 24 24"><path d="M5 13l4.5 4.5L19 7"/></svg>`,
  say: `<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>`,
  hush: `<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="1.5"/></svg>`,
  edit: `<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z"/><path d="M14.5 6.5l3 3"/></svg>`,
  up:   `<svg viewBox="0 0 24 24"><path d="M12 19V6"/><path d="M6 12l6-6 6 6"/></svg>`,
  downArrow: `<svg viewBox="0 0 24 24"><path d="M12 5v13"/><path d="M6 12l6 6 6-6"/></svg>`,
  role: `<svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M4 12h10"/><path d="M4 17h13"/></svg>`,
  del:  `<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>`,
  down: `<svg viewBox="0 0 24 24"><path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M5 20h14"/></svg>`,
  plus: `<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`,
  folder: `<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.4h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`,
  up: `<svg viewBox="0 0 24 24"><path d="M12 19V6"/><path d="M6 12l6-6 6 6"/></svg>`,
  branch: `<svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="9" r="2.2"/><path d="M6 8.2v7.6M8.2 6h4.3a3 3 0 0 1 3 3"/></svg>`,
  grip: `<svg viewBox="0 0 24 24"><circle cx="9" cy="6" r="1.4"/><circle cx="15" cy="6" r="1.4"/><circle cx="9" cy="12" r="1.4"/><circle cx="15" cy="12" r="1.4"/><circle cx="9" cy="18" r="1.4"/><circle cx="15" cy="18" r="1.4"/></svg>`,
  more: `<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>`,
  flask: `<svg viewBox="0 0 24 24"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/></svg>`,
  move: `<svg viewBox="0 0 24 24"><path d="M4 12h13"/><path d="M13 7l5 5-5 5"/><path d="M20 5v14"/></svg>`,
  code: `<svg viewBox="0 0 24 24"><path d="M8 5.5 5 12l3 6.5"/><path d="m16 5.5 3 6.5-3 6.5"/><path d="M13.4 9.2 10.6 15"/></svg>`,
};

const tools = () =>
  `<div class="tools">` +
  `<button data-say title="Read aloud" aria-label="Read aloud">${ICON.say}</button>` +
  `<button data-copy title="Copy" aria-label="Copy">${ICON.copy}</button>` +
  `<button data-edit title="Edit" aria-label="Edit">${ICON.edit}</button>` +
  `<button data-branch title="Branch from here" aria-label="Branch from here">${ICON.branch}</button>` +
  `<button data-del title="Remove" aria-label="Remove">${ICON.del}</button></div>`;

function statsLine(m) {
  const bits = [];
  if (m.tokens) bits.push(`${m.tokens} tok`);
  if (m.ms) bits.push(`${(m.ms / 1000).toFixed(1)}s`);
  // Where the time went: reading what it was sent, before the first word, and writing after it. On a phone these
  // are two different slownesses with two different cures, and one figure for both hid which it was.
  const wait = m.wait_ms ?? m.wait ?? 0, read = m.read_tokens ?? m.read ?? 0;
  if (wait >= 1000) bits.push(`read ${read ? `${read.toLocaleString()} ` : ""}in ${(wait / 1000).toFixed(0)}s${read ? ` (${Math.round(read / (wait / 1000))}/s)` : ""}`);
  const writing = (m.ms || 0) - wait;
  if (m.tokens && wait && writing > 500) bits.push(`wrote ${(m.tokens / (writing / 1000)).toFixed(1)}/s`);
  return bits.length ? ` &middot; ${bits.join(" &middot; ")}` : "";
}

function thinkBlock(m) {
  if (!m.reasoning) return "";
  const secs = m.ms ? ` for ${(m.ms / 1000).toFixed(0)}s` : "";
  return `<details class="think"><summary>Thought${secs}</summary>` +
    `<div class="thinkbody">${esc(m.reasoning)}</div></details>`;
}

/**
 * Keeps the newest text in view — but only while the reader is already there.
 *
 * Every token of a stream used to yank the view back to the bottom, so
 * scrolling up to reread something during a long reply was impossible: the
 * next delta, a fraction of a second later, dragged you straight back down.
 * Scrolling away now means you have taken the wheel, and Hearth leaves it
 * alone until you come back to the bottom yourself. `stick(true)` forces it,
 * for the moments where the bottom is the whole point — opening a chat,
 * sending a turn, showing an error.
 */
const NEAR_BOTTOM = 80;

function atBottom() {
  const s = $("#scroll");
  return s.scrollHeight - s.scrollTop - s.clientHeight <= NEAR_BOTTOM;
}

let following = true;

/**
 * Sets the title in the bar, at whatever size makes it fit.
 *
 * Cinzel is a wide face and the bar gives the title what is left after two
 * button groups and two flourishes, so a long name — "Joffrey Baratheon" — ran
 * past the end and was cut off with an ellipsis. Shrinking the type is the
 * right trade here: the alternatives are truncating a name, wrapping a
 * single-line bar, or dropping the face that makes the bar look like a bar.
 *
 * Steps down until it fits or reaches a floor, then stops. Measured rather
 * than guessed from length, because the same number of letters is a different
 * width in every name.
 */
function setBarTitle(text, { title = "", branched = false, wrap = false } = {}) {
  const el = $("#barTitle");
  // The fit is redone whenever the bar changes width, long after this call, so
  // the name it started from has to be kept somewhere it can be read back.
  el.dataset.full = text;
  el.dataset.note = title;
  el.dataset.wrap = wrap ? "1" : "";
  el.classList.toggle("branched", branched);
  fitBarTitle();
  // Measured in a face that is not on screen yet: measured again once it is.
  const face = getComputedStyle(el);
  const spec = `${face.fontWeight} 16px ${face.fontFamily}`;
  try { if (document.fonts && !document.fonts.check(spec)) document.fonts.load(spec).then(() => fitBarTitle(), () => {}); } catch {}
}

let fitting = false;

function fitBarTitle() {
  const el = $("#barTitle");
  if (!el.dataset.full) return;
  fitting = true;
  try {
    fit(el, el.parentElement, el.dataset.full, el.dataset.note ?? "", el.dataset.wrap === "1");
  } finally {
    fitting = false;
  }
}

function fit(el, title, full, note, wrap = false) {
  // Height only matters once the name is allowed a second line; a single line
  // is as tall as its type, and the odd descender would fail it for nothing.
  //
  // No slack on the width. It used to allow a pixel, and the browser does not:
  // a name 179px wide in a 178px box was counted as fitting and then drawn as
  // "Wrenhollo…" — cut off by the ellipsis, the one thing this is here to stop.
  // On two or three lines, counted as lines rather than measured as height: a box only a hair taller than two lines
  // failed by a rounded pixel on a phone at every size, and the name fell through to one line and an ellipsis.
  // And measured by the words, not the box: the branch dot hangs past the last word on purpose, and counted in the
  // box's width it failed every size, sending a branched chat's name to one line and an ellipsis.
  const words = () => {
    const r = document.createRange();
    r.selectNodeContents(el);
    return [...r.getClientRects()].filter((x) => x.width > 0);
  };
  const fits = () => {
    if (!el.classList.contains("twoline")) return el.scrollWidth <= el.clientWidth;
    const box = el.getBoundingClientRect();
    const rects = words();
    return rects.every((x) => x.left >= box.left - 0.5 && x.right <= box.right + 0.5)
      && new Set(rects.map((x) => Math.round(x.top))).size <= (el.classList.contains("threeline") ? 3 : 2);
  };
  const shrinkTo = (from, to) => {
    for (let size = from; size >= to; size -= 0.05) {
      el.style.fontSize = `${size.toFixed(2)}rem`;
      if (fits()) return true;
    }
    return false;
  };
  // The note is usually the chat's own title, which tends to start with the
  // character's name already; saying it twice helps nobody.
  const done = (shortened) => {
    const parts = shortened && !note.includes(full) ? [full, note] : [note];
    el.title = parts.filter(Boolean).join(" — ");
  };

  el.textContent = full;
  title.classList.remove("tight");
  el.classList.remove("twoline", "threeline");
  if (shrinkTo(1.7, 1.2)) return done(false);

  /**
   * Still too long, so the flourishes go.
   *
   * They are worth a good deal of the bar — 84px each on a wide screen, and
   * still 31px on a narrow one — and a name is worth more than an ornament
   * beside it. Only a long name in a narrow window ever reaches this, and only
   * that name loses them: "Hearth" keeps its own.
   */
  title.classList.add("tight");
  if (shrinkTo(1.7, 0.85)) return done(false);

  /**
   * A chat's own name, rather than a person's, does not get cut down.
   *
   * The first-name rung below is right for "Joffrey Baratheon" and useless
   * for "The night the lamp failed", whose first word is "The". So a name
   * like that goes onto two lines instead, at whatever size lets both fit in
   * the bar's height, and every word of it stays.
   */
  // Nor does a name whose first word is not a name: "The Lion's Bargain" cut to its first word is "The", and a
  // character called "Ser Davos Seaworth" is not "Ser". Those wrap too, whoever's they are.
  const lead = full.trim().split(/\s+/)[0] ?? "";
  const nameless = /^(the|a|an|of|my|our|house|lord|lady|ser|sir|king|queen|prince|princess|maester|septa|septon|grand|old|young|little|big|saint|st\.?|dr\.?|mr\.?|mrs\.?|ms\.?|captain|commander)$/i.test(lead) || lead.length <= 2;
  if (wrap || (nameless && lead !== full.trim())) {
    el.classList.add("twoline");
    if (shrinkTo(1.1, 0.8)) return done(false);
    // A third line only for a name that will not go into two at a size worth
    // reading; still every word of it, which a first word alone would not be.
    el.classList.add("threeline");
    if (shrinkTo(0.9, 0.62)) return done(false);
    el.classList.remove("twoline", "threeline");
  }

  /**
   * And on the narrowest phones, not even that is enough: the two pairs of
   * buttons take 176px of a 320px bar and they are the width of their own
   * icons, so there is nothing left to take from them. "Joffrey Baratheon"
   * wants 153px at the floor and has 116.
   *
   * So it gives up the surname rather than the letters. "Joffrey" is a better
   * answer than "Joffrey Barath…" — a whole name at a readable size, with the
   * rest still on the tooltip — and it is the one place where the type is
   * allowed to stay large enough to read.
   */
  const first = full.split(/\s+/)[0];
  if (nameless) {
    // Nothing to cut it down to: as much of the whole name as fits, with the rest on the tooltip.
    el.textContent = full;
    el.style.fontSize = "0.85rem";
    return done(true);
  }
  if (first && first !== full) {
    el.textContent = first;
    // Starting from 1.2 rather than 1.7: this rung is reached on the narrowest
    // bar there is, and a first name set larger than the full one would have
    // been at a slightly wider window reads as a mistake.
    if (shrinkTo(1.2, 0.85)) return done(true);
  }
  done(true);
}

/*
 * The space available changes, and so does the answer.
 *
 * Not only with the window: opening the cast takes three hundred pixels off
 * the bar without the window moving at all, and a resize listener sleeps
 * through that. Watching the bar catches every way its width can change.
 *
 * The bar is watched rather than the title inside it because refitting rewrites
 * that title, and an observer that reacts to its own writes never settles. The
 * bar's own width does not depend on what the name does.
 */
new ResizeObserver(() => {
  if (fitting) return;
  fitBarTitle();
}).observe($(".bar"));

// Cinzel arrives after the first paint, and every width measured before it
// lands was measured in a fallback face that is not the one on screen.
document.fonts?.ready.then(fitBarTitle);
// And not only at start: the bold face the name is set in can arrive later, the first time a chat's name is drawn,
// long after "ready" has come and gone. Measured in the stand-in face, "The Champion of the Hand" fitted on one line,
// and was drawn "The Champion o…" in the real one.
document.fonts?.addEventListener?.("loadingdone", () => { if (!fitting) fitBarTitle(); });

function stick(force = false) {
  const s = $("#scroll");
  if (force) following = true;
  else if (!following) return;
  s.scrollTop = s.scrollHeight;
}

// A wheel or a drag decides who is in charge; coming back to the bottom hands
// it back. Passive, so this never delays a scroll.
/**
 * Marks the scroller while it is moving, and for a moment after.
 *
 * The splash cards lift 2px on hover. Scrolling with a wheel leaves the
 * cursor where it is and slides the cards *underneath* it, so every card that
 * passes beneath the pointer takes its turn lifting and settling — across a
 * grid that reads as the whole page jiggling. The class lets the CSS hold the
 * hover still until the scrolling stops. Clicks keep working throughout;
 * only the lift is suppressed.
 */
let scrollSettle = null;
$("#scroll").addEventListener("scroll", () => {
  following = atBottom();
  const el = $("#scroll");
  if (!scrollSettle) el.classList.add("scrolling");
  clearTimeout(scrollSettle);
  scrollSettle = setTimeout(() => {
    scrollSettle = null;
    el.classList.remove("scrolling");
  }, 140);
}, { passive: true });

// The thread made shorter — the phone's keyboard opening, a bar appearing above the composer — keeps a reader who was
// at the end at the end, instead of leaving the last lines under the keyboard (I-M3). One who had scrolled up is left
// where they were.
new ResizeObserver(() => stick()).observe($("#scroll"));

const initial = (n) => esc((n || "?").trim()[0] || "?").toUpperCase();

function medallion(avatar, name, cls = "") {
  return avatar
    ? `<span class="medallion ${cls}" style="background-image:url(&quot;${encodeURI(avatar)}&quot;)"></span>`
    : `<span class="medallion blank ${cls}">${initial(name)}</span>`;
}

/**
 * The face set into the plate itself, which is where Hearthside and Banner
 * draw it: Hearthside lets the prose wrap round it, Banner stretches it down
 * the message's whole length. Page still uses `.who`, so both are written and
 * the stylesheet picks one. Tapping it asks how that person is now.
 */
const inlay = (avatar, name) =>
  `<div class="inlay"><button type="button" class="inlayface" aria-label="How ${esc(name)} is now">` +
  `${medallion(avatar, name)}</button></div>`;

/** Changes who a message is from, everywhere the message says so. */
function setSpeaker(el, avatar, name) {
  const who = el.querySelector(".who");
  if (who) who.innerHTML = medallion(avatar, name) + `<span class="nametext">${esc(name)}</span>`;
  const face = el.querySelector(".inlay");
  if (face) face.outerHTML = inlay(avatar, name);
  const plate = el.querySelector(".platename");
  if (plate) plate.textContent = name;
}

/**
 * A readable snippet of the last thing said. Strips the asterisks and quote
 * marks so the line reads as prose rather than as markup.
 */
function preview(c, limit = 150) {
  const raw = (c.last_message ?? "").trim();
  if (!raw) return `<em>Nothing said yet</em>`;
  const flat = previewText(raw);
  if (!flat) return `<em>Nothing said yet</em>`;
  const who = c.last_role === "user" ? "You: " : "";
  return `<span class="who-tag">${who}</span>${esc(flat.slice(0, limit))}${flat.length > limit ? "…" : ""}`;
}

/** The words a list shows: no marks, sheets or tags. A roll keeps its total ("[[2d6+3: 4, 5 + 3 = 12]]" → "12"). (I-D9) */
function previewText(raw) {
  return String(raw ?? "")
    .replace(/<(status|tracker|think|thinking)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/?[a-z][\w-]*[^>]*>/gi, " ")
    .replace(/\[\[([^\]]*)\]\]/g, (_, inner) => {
      if (!/^\s*\d*d\d+/i.test(inner)) return " ";
      const total = inner.match(/=\s*(-?\d+)\s*$/) ?? inner.match(/:\s*(-?\d+)\s*$/);
      return total ? total[1] : " ";
    })
    .replace(/\s+/g, " ")
    .replace(/[*_`]/g, "")
    .replace(/^["\u201c]|["\u201d]$/g, "")
    .trim();
}

const ago = (t) => {
  if (!t) return "not started";
  const d = (Date.now() - t) / 6e4;
  if (d < 1) return "just now";
  if (d < 60) return `${Math.round(d)} min ago`;
  if (d < 1440) return `${Math.round(d / 60)} h ago`;
  return new Date(t).toLocaleDateString();
};

async function showSplash() {
  S.chatId = null;
  renderTogether?.();
  // No chat, no Story World line.
  const worldLine = $("#worldLine");
  if (worldLine) worldLine.hidden = true;
  const scenePrompt = $("#scenePrompt");
  if (scenePrompt) scenePrompt.hidden = true;
  // The face strip belongs to whichever chat was open — leaving without
  // clearing it left the last group's cast hanging over the splash page.
  S.cast = [];
  S.speaker = null;
  $("#castBar").hidden = true;
  $("#castBar").innerHTML = "";
  // Whichever room this is. Hardcoding "Hearth" here meant walking into
  // tabletop mode and finding the sign over the door had changed back.
  setBarTitle(MODES[document.body.dataset.mode]?.title ?? "Hearth");
  paintModeSwitch(true);
  $("#treeView").hidden = true;
  $("#thread").hidden = false;
  $("#composer").hidden = true;
  // The offer belongs to a chat. Left up, it stands over the shelf suggesting
  // something about a conversation nobody is in any more.
  $("#carryBar").hidden = true;
  $("#chatMenuBtn").hidden = true;
  /*
   * And the menu that button opens, which does not close itself.
   *
   * Hiding the button left an open sheet standing on the shelf, offering to
   * rename, fork, or close a chat that is no longer open — every row acting on
   * an S.chatId that is now null. Nothing threw; the rows simply did nothing,
   * which is a worse way to find out than an error would have been.
   */
  closeSheet();
  // No chat, no scene page. The Cast panel is the library again.
  castView = "library";
  paintCastView();
  $("#thread").innerHTML = "";
  $("#splash").hidden = false;
  chatMeta = null;
  applyChatWallpaper();
  applyChatRoom();
  refreshTaleNav();
  renderLoreList();
  setMsgSelect(false);

  await refreshChats();

  const list = await api("/recent");
  if (!Array.isArray(list)) return;
  const grid = $("#recentGrid");
  $("#empty").hidden = list.length > 0;
  grid.innerHTML = "";
  list.forEach((ch) => {
    const b = document.createElement("button");
    b.className = "portrait";
    b.innerHTML =
      (ch.avatar
        ? `<span class="face" style="background-image:url(&quot;${encodeURI(ch.avatar)}&quot;)"></span>`
        : `<span class="face blank">${initial(ch.name)}</span>`) +
      `<span class="scrim"></span>` +
      `<span class="label"><span class="n">${esc(ch.name)}</span>` +
      `<span class="when">${ago(ch.last_seen)}</span></span>`;
    b.onclick = () => (ch.last_chat ? openChat(ch.last_chat) : startChat(ch.id));
    grid.appendChild(b);
  });
}

async function startChat(character_id) {
  const { id } = await api("/chats", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ character_id }),
  });
  openChat(id);
}

async function openChat(id) {
  const got = await api("/chats/" + id).catch(() => null);
  /*
   * A chat that did not come back leaves everything exactly as it was.
   *
   * This used to destructure the response and set S.chatId on the next line,
   * so a request that answered `{ error }` — an id that has been deleted in
   * another tab, a fork whose creation half failed — pointed the whole app at
   * a chat that is not there and *then* threw on the line after. Every button
   * afterwards acted on that id: the composer, the menu, the strip. The throw
   * was the visible part and the worst part was silent.
   */
  if (!got || got.error || !got.chat) {
    fail(got?.error ?? "That chat could not be opened.");
    return;
  }
  /*
   * A chat is opened in its own room. Search and the recent bubbles reach chats of both, and a story chat opened
   * at the table was played by the table's rules — its preset, its locked edits, its marks — and left the room's
   * list saying the chat you were in had no chats. Through the doors first, as the mode card does.
   */
  const world = got.chat.character_world;
  const here = document.body.dataset.mode === "tabletop" ? "tabletop" : "story";
  if (!(typeof GUEST !== "undefined" && GUEST.on) && (world === "story" || world === "tabletop") && world !== here) {
    await setMode(world);
  }
  const { chat, messages, members } = got;
  S.chatId = id;
  await refreshSpellMacros();
  renderTogether?.();
  S.charName = chat.character_name;
  S.charAvatar = chat.avatar || "";
  // Set from this same response, so the very first render already knows every
  // speaker's face — a separate members fetch would land after the messages
  // were already drawn with the wrong one.
  S.cast = Array.isArray(members) ? members : [];
  S.speaker = null;
  chatMeta = chat;
  // Whoever this chat is played as, before a single turn is drawn: its own persona, not whichever one is active
  // for the library. Before, only pressing Save in the chat's settings did this, and a reload went back to the
  // active persona — every one of your turns in the chat relabelled as someone else.
  await useChatPersona();
  /*
   * Listen to this chat's table, if it has one open. The host only subscribed
   * when the drawer or the side panel was opened, so after the app restarted —
   * on a phone, every time it is swiped away — a host could open the shared chat
   * and never hear a guest: their turns sat there, unanswered and undrawn, with
   * nothing on the host's screen to say anyone had spoken.
   */
  if (!GUEST.on) tgFollow(id).catch(() => {});
  applyChatWallpaper();
  applyChatRoom();
  refreshTaleNav();
  renderLoreList();
  renderRoom();
  $("#chatMenuBtn").hidden = false;
  setMsgSelect(false);
  paintChatTitle();
  // Whether this chat's table is waiting on somebody else.
  hostTurnGate();
  // In here the bar is a name, not a sign. See paintModeSwitch.
  paintModeSwitch(false);
  // Opening a chat aims the Cast panel at it, whether or not the panel is up.
  castView = "scene";
  paintCastView();
  $("#splash").hidden = true;
  $("#treeView").hidden = true;
  $("#thread").hidden = false;
  $("#composer").hidden = false;
  const t = $("#thread");
  t.innerHTML = "";
  messages.forEach((m, i) => t.appendChild(messageEl(m, messages.length - 1 - i)));
  markCutoff();
  refreshWorld();
  if (!$("#guideRow").hidden) syncGuideActions();
  closeDrawer();
  paintCarry();
  // Story World's line under the title. Defined in storyworld.js, which loads after this file.
  if (typeof paintWorldLine === "function") paintWorldLine();
  checkNews();
  openingQuestions(chat);
  // Opening a chat always lands at the newest message, whatever the previous
  // chat's scroll position was. (Passing stick straight to rAF would hand it
  // a timestamp as `force`, which happens to work and reads like a mistake.)
  requestAnimationFrame(() => stick(true));
}

/**
 * Where this chat should keep its own notes. Asked once, at the top of a chat.
 *
 * The question is asked rather than assumed because the answer is genuinely
 * personal: some people keep one book per story, some keep one enormous book
 * for a whole world, and some do not want a machine writing in their lorebooks
 * at all. Declining is remembered exactly as firmly as accepting — the point of
 * asking once is to only ask once.
 */
/**
 * The things a new chat is asked once, in order, one dialog at a time.
 *
 * Where its notes go, and then — at a table — what the game is about. Both are
 * asked once and both remember a refusal, so this is nearly always nothing at
 * all; opening the twentieth chat of the evening should not be an interview.
 */
async function openingQuestions(chat) {
  /*
   * At a table the game comes first and the bookkeeping second — which is the
   * order anybody would do it in anyway, and it means the notes can be named
   * after the game rather than after the narrator. Three chats with the
   * Gamekeeper otherwise produce three books called "The Gamekeeper — notes".
   */
  if (document.body.dataset.mode === "tabletop" && !chat.campaign_asked) {
    await askAboutCampaign(chat);
    // The chat may have been left while the first question was open.
    if (S.chatId !== chat.id) return;
  }
  if (!chat.auto_lore_asked) await askAboutRecord(chat);
}

async function askAboutRecord(chat) {
  const dlg = $("#loreWelcome");
  const sel = $("#loreExistingSel");
  const name = $("#loreNewName");
  const story = $("#storyName");

  /*
   * The story's own name, asked once, here.
   *
   * A chat is created named after the character it is with, so the fourth
   * story with Jaime is the fourth thing on the shelf called "Jaime
   * Lannister". This is the moment to fix that and the only moment worth
   * interrupting for — it is already a question being asked at the top of a
   * chat, and it is about what this tale is rather than about the person in it.
   *
   * Blank rather than prefilled with the character's name: a box holding the
   * answer you would have got anyway is a box nobody reads. Left empty, the
   * chat keeps the name it has.
   */
  story.value = "";
  story.placeholder = chat.character_name;

  // Named after the game where there is one, since that is what you will be
  // looking for later. The server settles any remaining collision.
  const playing = campaignOf(chatMeta)?.title;
  const notesFor = (t) => `${t} — notes`;
  name.value = notesFor(playing || chat.character_name);

  /*
   * Naming the story renames the chronicle under it, until somebody types
   * their own — "The night the lamp failed" and "Jaime Lannister — notes" are
   * two names for one evening, and only one of them was chosen.
   */
  let notesTouched = false;
  name.oninput = () => { notesTouched = true; };
  story.oninput = () => {
    if (notesTouched) return;
    name.value = notesFor(story.value.trim() || playing || chat.character_name);
  };

  let books = [];
  try { books = await api("/lorebooks"); } catch { books = []; }
  sel.innerHTML = books.map((b) => `<option value="${b.id}">${esc(b.name)}</option>`).join("");
  $("#loreExistingOpt").hidden = !books.length;

  dlg.showModal();

  $("#loreWelcomeGo").onclick = async () => {
    const choice = dlg.querySelector('input[name="loreChoice"]:checked')?.value ?? "none";
    const body =
      choice === "new" ? { name: name.value.trim() || `${chat.character_name} — notes` }
      : choice === "existing" ? { book_id: sel.value }
      : {};
    dlg.close();

    /*
     * The name first, and separately: it is the answer to a different question
     * from the one about notes, and somebody who names their story and then
     * declines a chronicle should still have named their story.
     */
    const told = story.value.trim();
    if (told && told !== chat.title) {
      try {
        await api(`/chats/${chat.id}`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: told }),
        });
        // Only if it is still the chat on screen — this dialog can be left open
        // while somebody walks back to the shelf and opens something else.
        if (S.chatId === chat.id && chatMeta) chatMeta.title = told;
        chat.title = told;
        await refreshCast();
        await refreshChats();
      } catch { /* Naming is a courtesy; the notes question is the point. */ }
    }

    try {
      await api(`/chats/${chat.id}/autolore`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (choice !== "none") toast("This tale will keep its own notes.");
    } catch {
      toast("Could not set that up.");
    }
  };

  // Resolves when the dialog goes away, however it went — answered, or waved
  // off with Escape — so whatever is queued behind it can take the screen.
  return new Promise((resolve) => dlg.addEventListener("close", resolve, { once: true }));
}

/* ---- the tree ---------------------------------------------------------------
 * Where a story forked.
 *
 * A branch keeps its parent's id, so every chat a character has forms a
 * forest. A list of them tells you they exist; the shape tells you what
 * happened — where you kept trying the same moment, which attempt you carried
 * on with, which one you left standing. The shape is the information, so it is
 * drawn rather than listed.
 *
 * Grown upward from a trunk, with the branches tapering as they divide,
 * because that is the one visual convention nobody needs explained.
 */

/**
 * Compact layout: children spread along x, parents centred over them, depth = y.
 *
 * It used to give every chat at the end of a branch a whole column of its
 * own, top to bottom — so a stub one row tall claimed as much width as a
 * branch five rows tall, and a character with a handful of short tellings
 * came out several screens wide with nothing above most of them. Labels only
 * collide with labels on the same row, so each subtree now records, row by
 * row, how far left and right it reaches, and the next one along is moved in
 * until the two would touch on some row they share. A short telling tucks in
 * beneath its taller neighbour's branches instead of standing apart from them.
 *
 * A node also keeps the row just above itself clear. Without that, a twig of
 * the neighbouring subtree could land directly on top of a leaf and read as
 * growing out of it — the one thing a tree of who-came-from-what cannot do.
 */
function layoutTree(nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const kids = new Map();
  const roots = [];
  for (const n of nodes) {
    const parent = n.parent && byId.has(n.parent) ? n.parent : null;
    if (!parent) { roots.push(n); continue; }
    if (!kids.has(parent)) kids.set(parent, []);
    kids.get(parent).push(n);
  }
  // Oldest first, so a story reads left to right in the order it was lived.
  const childrenOf = (id) => (kids.get(id) ?? []).sort((a, b) => a.created - b.created);
  roots.sort((a, b) => a.created - b.created);

  /** Row -> [leftmost, rightmost] x, for everything in a subtree. */
  const reach = (contour, depth, x) => {
    const r = contour.get(depth);
    if (!r) contour.set(depth, [x, x]);
    else { r[0] = Math.min(r[0], x); r[1] = Math.max(r[1], x); }
  };

  /** How far `next` must move right so that it clears `sofar` on every shared row. */
  const clearance = (sofar, next, gap) => {
    let shift = -Infinity;
    for (const [d, [lo]] of next) {
      const r = sofar.get(d);
      if (r) shift = Math.max(shift, r[1] - lo + gap);
    }
    return shift;
  };

  /** Lays out a subtree with its own root at x = 0. */
  const build = (node, depth) => {
    const children = childrenOf(node.id);
    const items = [];
    const contour = new Map();
    if (children.length) {
      const subs = children.map((c) => build(c, depth + 1));
      let at = 0;
      const merged = new Map();
      const roots = [];
      subs.forEach((sub, i) => {
        if (i) at = Math.max(at + 0, clearance(merged, sub.contour, 1));
        if (!Number.isFinite(at)) at = roots[roots.length - 1] + 1;
        for (const it of sub.items) items.push({ ...it, x: it.x + at });
        for (const [d, [lo, hi]] of sub.contour) { reach(merged, d, lo + at); reach(merged, d, hi + at); }
        roots.push(at);
      });
      // The parent sits over the middle of its children; everything is moved
      // so that the parent is at 0, which is what its own parent expects.
      const mid = (roots[0] + roots[roots.length - 1]) / 2;
      for (const it of items) it.x -= mid;
      for (const [d, [lo, hi]] of merged) contour.set(d, [lo - mid, hi - mid]);
    }
    items.push({ node, x: 0, depth });
    reach(contour, depth, 0);
    // Keep the row above clear, so nothing appears to grow out of this node.
    if (!children.length) reach(contour, depth + 1, 0);
    return { items, contour };
  };

  // Separate trunks side by side, with a column between, so two unrelated
  // stories do not look joined.
  const placedList = [];
  const forest = new Map();
  let at = 0;
  roots.forEach((r, i) => {
    const t = build(r, 0);
    if (i) {
      const need = clearance(forest, t.contour, 2);
      at = Number.isFinite(need) ? need : at + 2;
    }
    for (const it of t.items) placedList.push({ ...it, x: it.x + at });
    for (const [d, [lo, hi]] of t.contour) { reach(forest, d, lo + at); reach(forest, d, hi + at); }
  });

  const placed = new Map(placedList.map((p) => [p.node.id, p]));
  const links = [];
  for (const [id, p] of placed) {
    const parent = byId.get(p.node.parent);
    if (parent && placed.has(parent.id)) links.push({ from: placed.get(parent.id), to: p });
  }
  return { placed: [...placed.values()], links };
}

/** A branch: a tapering shape rather than a stroke, so it thins as it divides. */
function branchPath(from, to, w0, w1) {
  const dy = from.y - to.y;
  const c0y = from.y - dy * 0.45;
  const c1y = to.y + dy * 0.45;
  const a = w0 / 2, b = w1 / 2;
  return `M${from.x - a} ${from.y}` +
         `C${from.x - a} ${c0y} ${to.x - b} ${c1y} ${to.x - b} ${to.y}` +
         `L${to.x + b} ${to.y}` +
         `C${to.x + b} ${c1y} ${from.x + a} ${c0y} ${from.x + a} ${from.y}Z`;
}

/** Stable per-node jitter, so leaves do not jump about on every redraw. */
function wiggle(id, spread) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return ((h % 1000) / 1000 - 0.5) * spread;
}

async function showTree() {
  const chats = await api("/chats");
  if (!Array.isArray(chats)) return;
  const mine = chats.filter((c) => c.character_id === chatMeta?.character_id);
  if (!mine.length) return;

  /*
   * One tree per character, not a row of saplings.
   *
   * Only a chat made by branching a message has a parent; one started fresh
   * has none, and treating every parentless chat as its own trunk drew a
   * thicket of unrelated stems — thirteen of them, for a character with
   * fifteen chats. They are all tellings of the same character, so the
   * character is the trunk and every chat grows out of it. A branch still
   * forks off the telling it came from, which is the shape worth seeing.
   */
  const TRUNK = "__character__";
  const nodes = mine.map((c) => ({
    id: c.id,
    parent: c.parent_chat_id ?? TRUNK,
    created: c.created_at ?? 0,
    title: c.title || "Untitled",
    turns: c.turns ?? 0,
    note: c.branch_note ?? "",
  }));
  nodes.push({
    id: TRUNK,
    parent: null,
    created: 0,
    title: chatMeta?.character_name ?? "",
    turns: 0,
    note: "",
    trunk: true,
  });

  const { placed, links } = layoutTree(nodes);
  const depth = Math.max(...placed.map((p) => p.depth)) + 1;

  /*
   * Chats are usually named after the character, so a column of them reads
   * "Jamie Lannister - 2026-08-…" fifteen times with the only distinguishing
   * part cut off the end. The heading already says whose tree this is.
   *
   * The repeated part is found by comparing the titles to each other rather
   * than by matching the character's name: this library has a character called
   * "Jaimie Lannister" whose chats are all titled "Jamie Lannister", and a name
   * match silently does nothing in exactly the case that needed it most.
   */
  const titles = placed.filter((p) => !p.node.trunk).map((p) => p.node.title);
  let shared = "";
  if (titles.length > 1) {
    shared = titles.reduce((a, b) => {
      let i = 0;
      while (i < a.length && i < b.length && a[i].toLowerCase() === b[i].toLowerCase()) i++;
      return a.slice(0, i);
    });
    // Only worth removing if it is a real repeated phrase, and never so much
    // that a label becomes empty.
    if (shared.trim().length < 6) shared = "";
  }
  const ownTitle = (title) => {
    const rest = shared ? title.slice(shared.length) : title;
    return rest.replace(/^[\s—–:_-]+/, "").trim() || title;
  };

  const labelOf = (node) => {
    const own = ownTitle(node.title);
    // Short enough that a row of them stays narrow; the whole title is the
    // branch's tooltip, and the chat's own heading once it is open.
    return own.length > 17 ? own.slice(0, 16) + "…" : own;
  };

  /*
   * Spacing, measured rather than guessed.
   *
   * It used to be a fixed 210 across and 150 up, which was wrong both ways at
   * once: a generation needs about 90px for its leaves and two lines of label,
   * so a long chain of branches was mostly empty stem — while a full label in
   * the display face runs to 225px, wider than its own column before the
   * jitter moved neighbours closer still, so names ran into each other. Now a
   * column is as wide as the longest label actually on this tree needs (about
   * 11.5px a character at the phone's size), and a row is what a node is.
   */
  const longest = Math.max(4, ...placed.filter((p) => !p.node.trunk).map((p) => labelOf(p.node).length));
  const LABEL_W = Math.max(120, Math.round(longest * 11.5) + 28);

  /*
   * Staggered, so a row can be half as wide.
   *
   * The widest row decides the width of the whole tree, and a row of seven
   * labels side by side is seven labels wide however tightly it is packed —
   * a long thin strip on a screen that is tall and narrow, with most of the
   * phone empty above and below it. So neighbours on a crowded row stand at
   * two heights, every other one lifted, and their labels can overlap in x
   * without touching. Columns are a little over half a label wide; a row is
   * tall enough that a lifted node clears the row above it.
   */
  const COL = Math.ceil(LABEL_W * 0.6);
  const LIFT = 50;
  const ROW = 146, PAD = 40, BASE = 70, LABEL = Math.ceil(LABEL_W / 2);

  // Which nodes stand higher: only where a neighbour on the same row is
  // closer than a label's width, alternating along the row.
  const lifted = new Set();
  const rows = new Map();
  for (const p of placed) {
    if (!rows.has(p.depth)) rows.set(p.depth, []);
    rows.get(p.depth).push(p);
  }
  for (const row of rows.values()) {
    row.sort((a, b) => a.x - b.x);
    row.forEach((p, i) => {
      const prev = row[i - 1];
      if (prev && (p.x - prev.x) * COL < LABEL_W && !lifted.has(prev.node.id)) lifted.add(p.node.id);
    });
  }
  // Room under the root for the trunk to reach the ground, or it is cut off at
  // the bottom edge.
  const H = depth * ROW + LIFT + PAD * 2 + BASE;
  const groundY = H - PAD;

  /*
   * Sized to what was actually drawn, rather than to the slots it was laid out
   * in. The layout leaves a spare column after every trunk so two unrelated
   * stories do not look joined, and counting that gap into the width left a
   * dead column on the right — which is a tree sitting half a column
   * off-centre. Measuring the placed nodes and shifting them into the middle
   * is right whatever the layout does next.
   */
  const raw = new Map(placed.map((p) => [p.node.id, {
    // A little life in the columns, kept smaller than the gap between labels.
    x: p.x * COL + wiggle(p.node.id, 10),
    y: groundY - BASE - p.depth * ROW - (lifted.has(p.node.id) ? LIFT : 0),
  }]));
  const xs = [...raw.values()].map((p) => p.x);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  // The labels are centred on their node and stick out either side, so the
  // margin has to clear a label, not a twig.
  const W = (maxX - minX) + (PAD + LABEL) * 2;
  const shift = LABEL + PAD - minX;
  const pos = new Map([...raw].map(([id, p]) => [id, { x: p.x + shift, y: p.y }]));
  const widthAt = (d) => Math.max(3, 17 * Math.pow(0.62, d));

  const parts = [];

  // The trunk continues below the root, into the ground.
  for (const p of placed.filter((p) => p.depth === 0)) {
    const o = pos.get(p.node.id);
    parts.push(`<path class="bough" d="${branchPath({ x: o.x, y: groundY }, o, widthAt(0) * 1.25, widthAt(0))}"/>`);
  }

  for (const l of links) {
    const a = pos.get(l.from.node.id), b = pos.get(l.to.node.id);
    parts.push(`<path class="bough" d="${branchPath(a, b, widthAt(l.from.depth), widthAt(l.to.depth))}"/>`);
  }

  for (const p of placed) {
    const o = pos.get(p.node.id);
    // The character's own node is where the tree comes out of the ground.
    // Nothing to open and nothing to label — its name is already the heading.
    if (p.node.trunk) continue;
    const here = p.node.id === S.chatId;
    const tilt = wiggle(p.node.id, 40);
    const label = labelOf(p.node);
    parts.push(
      `<g class="bud${here ? " here" : ""}" data-chat="${p.node.id}" tabindex="0" role="button" ` +
      `aria-label="Open ${esc(p.node.title)}">` +
        `<title>${esc(p.node.title)}</title>` +
        `<circle class="hit" cx="${o.x}" cy="${o.y}" r="46"/>` +
        `<g transform="translate(${o.x} ${o.y}) rotate(${tilt})">` +
          `<path class="leaf" d="M0 0c-11-4-19-13-21-25 12 2 21 10 25 21z"/>` +
          `<path class="leaf" d="M0 0c11-4 19-13 21-25-12 2-21 10-25 21z"/>` +
          `<circle class="pip" cx="0" cy="0" r="4.5"/>` +
        `</g>` +
        `<text class="name" x="${o.x}" y="${o.y + 40}">${esc(label)}</text>` +
        `<text class="turns" x="${o.x}" y="${o.y + 58}">${p.node.turns} message${p.node.turns === 1 ? "" : "s"}</text>` +
      `</g>`,
    );
  }

  $("#treeCanvas").innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="group" aria-label="Branches of this story">${parts.join("")}</svg>`;

  const tellings = placed.filter((p) => !p.node.trunk);
  const forks = tellings.filter((p) => p.depth > 1).length;
  $("#treeTitle").textContent = chatMeta?.character_name ?? "The tree";
  $("#treeLine").textContent = forks
    ? `${tellings.length} tellings, ${forks} of them branched from another.`
    : `${tellings.length} telling${tellings.length === 1 ? "" : "s"}, none branched yet. ` +
      `Branch a message and it will fork here.`;

  $("#thread").hidden = true;
  $("#splash").hidden = true;
  $("#composer").hidden = true;
  $("#treeView").hidden = false;

  // Opened on the chat you are in, at a size you can read, rather than on
  // the top-left corner of a tree three screens wide.
  treeCam.w = W;
  treeCam.h = H;
  treeCam.focus(pos.get(S.chatId) ?? { x: W / 2, y: H - PAD });
}

/* ---- moving about the tree ---------------------------------------------------
   A tree with a few forks is wider than a phone, and it used to sit in a box
   that only scrolled sideways: names cut off at both edges, and no way to see
   the whole shape at once, which is the one thing the page is for. So it is a
   canvas now. One finger drags it, two pinch it, a double tap goes between
   the whole tree and full size, and the wheel zooms on a desktop. A press that
   turned into a drag never opens the chat it started on. */

const treeCam = (() => {
  const box = $("#treeCanvas");
  const cam = { s: 1, x: 0, y: 0, w: 0, h: 0 };
  const MAX = 3;
  const fit = () => Math.min(1, (box.clientWidth - 16) / cam.w, (box.clientHeight - 16) / cam.h);
  const floor = () => Math.min(fit(), 1);

  function apply() {
    const svg = box.querySelector("svg");
    if (svg) svg.style.transform = `translate(${cam.x}px, ${cam.y}px) scale(${cam.s})`;
  }

  /* Never lets the tree be thrown off the screen. Smaller than the box, it
     sits in the middle; bigger, an edge can come in only so far. */
  function clamp() {
    const edge = 48;
    for (const [pos, size, room] of [["x", cam.w * cam.s, box.clientWidth], ["y", cam.h * cam.s, box.clientHeight]]) {
      cam[pos] = size <= room ? (room - size) / 2 : Math.min(edge, Math.max(room - size - edge, cam[pos]));
    }
  }

  /** Scales by `by`, keeping the point under (px, py) where it is. */
  function zoomAt(px, py, by) {
    const s = Math.min(MAX, Math.max(floor(), cam.s * by));
    cam.x = px - (px - cam.x) * (s / cam.s);
    cam.y = py - (py - cam.y) * (s / cam.s);
    cam.s = s;
    clamp();
    apply();
  }

  const local = (e) => {
    const r = box.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const pointers = new Map();
  let dragged = false;
  let travel = 0;
  let pinch = null;
  let lastTap = 0;

  box.addEventListener("pointerdown", (e) => {
    pointers.set(e.pointerId, local(e));
    if (pointers.size === 1) { dragged = false; travel = 0; }
    pinch = null;
  });

  box.addEventListener("pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const now = local(e);
    pointers.set(e.pointerId, now);

    if (pointers.size === 1) {
      cam.x += now.x - prev.x;
      cam.y += now.y - prev.y;
      travel += Math.abs(now.x - prev.x) + Math.abs(now.y - prev.y);
      if (travel > 8) dragged = true;
      clamp();
      apply();
      return;
    }

    // Two fingers: the gap between them sets the scale, and the point between
    // them carries the tree along, so it zooms where you are looking.
    const [a, b] = [...pointers.values()];
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const gap = Math.hypot(a.x - b.x, a.y - b.y);
    dragged = true;
    if (pinch) {
      cam.x += mid.x - pinch.mid.x;
      cam.y += mid.y - pinch.mid.y;
      zoomAt(mid.x, mid.y, gap / pinch.gap);
    }
    pinch = { mid, gap };
  });

  const lift = (e) => {
    pointers.delete(e.pointerId);
    pinch = null;
  };
  box.addEventListener("pointerup", lift);
  box.addEventListener("pointercancel", lift);
  box.addEventListener("pointerleave", lift);

  // Capturing, so a drag that ends over a branch does not open it.
  box.addEventListener("click", (e) => {
    if (dragged) { e.stopPropagation(); e.preventDefault(); dragged = false; return; }
    // Two taps close together: the whole tree, or back to full size.
    const t = Date.now();
    if (t - lastTap < 320 && !e.target.closest("[data-chat]")) {
      const p = local(e);
      zoomAt(p.x, p.y, (cam.s < 0.98 ? 1 : fit()) / cam.s);
    }
    lastTap = t;
  }, true);

  box.addEventListener("wheel", (e) => {
    e.preventDefault();
    const p = local(e);
    zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });

  // The buttons, for anyone who would rather press than pinch.
  $("#treeZoom").onclick = (e) => {
    const b = e.target.closest("[data-zoom]");
    if (!b) return;
    const cx = box.clientWidth / 2, cy = box.clientHeight / 2;
    if (b.dataset.zoom === "fit") zoomAt(cx, cy, fit() / cam.s);
    else zoomAt(cx, cy, b.dataset.zoom === "in" ? 1.4 : 1 / 1.4);
  };

  addEventListener("resize", () => { if (!$("#treeView").hidden) { clamp(); apply(); } });

  /** Centres a point of the tree on screen, at a size that can be read. */
  cam.focus = (at) => {
    // All of it when all of it can still be read; opening on a corner of a
    // tree that would fit reads as half the tree being missing. Only a tree
    // too big to read whole opens on your chat instead — pinch out, or press
    // fit, for the shape of that one.
    const whole = fit();
    if (whole >= 0.3) {
      cam.s = whole;
      clamp();
      apply();
      return;
    }
    cam.s = Math.max(whole, 0.7);
    cam.x = box.clientWidth / 2 - at.x * cam.s;
    cam.y = box.clientHeight * 0.55 - at.y * cam.s;
    clamp();
    apply();
  };
  return cam;
})();

function hideTree() {
  $("#treeView").hidden = true;
  $("#thread").hidden = false;
  $("#composer").hidden = !S.chatId;
}

$("#treeCanvas").addEventListener("click", (e) => {
  const bud = e.target.closest("[data-chat]");
  if (!bud) return;
  hideTree();
  openChat(bud.dataset.chat);
});
$("#treeCanvas").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const bud = e.target.closest("[data-chat]");
  if (!bud) return;
  e.preventDefault();
  hideTree();
  openChat(bud.dataset.chat);
});

// ---- who is in the room ---------------------------------------------------

/**
 * The face strip above a group chat. Tapping a face hands them the next turn;
 * tapping the one already chosen hands it back to whoever has been quietest.
 * A solo chat has nothing to choose, so the bar stays hidden.
 */
function renderRoom() {
  const bar = $("#castBar");
  bar.innerHTML = "";
  bar.hidden = S.cast.length < 2;
  if (bar.hidden) return;

  S.cast.forEach((m) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "castface" +
      (m.muted ? " muted" : "") +
      (S.speaker === m.id ? " picked" : "");
    b.title = m.muted ? `${m.name} — muted` : `${m.name} speaks next`;
    b.setAttribute("aria-label", b.title);
    b.innerHTML = medallion(m.avatar, m.name) + `<span class="cn">${esc(m.name)}</span>`;
    b.onclick = () => {
      if (m.muted) return;
      S.speaker = S.speaker === m.id ? null : m.id;
      renderRoom();
    };
    bar.appendChild(b);
  });

  const any = document.createElement("span");
  any.className = "casthint";
  // What will actually happen: the face picked, else the chat's own way of choosing.
  const way = chatMeta?.turn_order ?? "";
  any.textContent = S.speaker
    ? S.cast.find((m) => m.id === S.speaker)?.name + " replies next"
    : way === "named" ? "the first you name replies" : way === "list" ? "next in the list replies" : "quietest replies next";
  bar.appendChild(any);

  // Adding or dropping someone should not require hunting through the menu.
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "castedit";
  edit.title = "Add or remove someone";
  edit.setAttribute("aria-label", "Add or remove someone from this scene");
  edit.innerHTML = ICON.plus;
  edit.onclick = openRoom;
  bar.appendChild(edit);
}

/**
 * Naming a chat. Three places ask for it — this scene's page in the Cast
 * panel, the chat menu, and the row for any chat in "Manage chat files" — and
 * they are one function because they were three, and the three had already
 * drifted: two refused an empty name by treating a cancelled prompt and a
 * cleared box as the same answer.
 *
 * Defaults to the open chat, so the two callers that mean "this one" say
 * nothing. Returns whether anything changed, for the callers that have their
 * own list to redraw.
 */
/**
 * What the bar says inside a chat.
 *
 * Whose chat it is, for a chat with one character. A group's founder is just
 * whoever happened to be added first, and the bar saying "Jaime Lannister"
 * over a scene with six people in it describes nothing — so a group shows
 * its own name, and keeps all of it (see fit).
 */
function paintChatTitle() {
  const chat = chatMeta;
  if (!chat) return;
  const group = !!chat.is_group && !!chat.title?.trim();
  setBarTitle(group ? chat.title : chat.character_name, {
    title: chat.parent_title ? `Branched from ${chat.parent_title}`
      : group ? `Started with ${chat.character_name}` : chat.title ?? "",
    branched: !!chat.parent_chat_id,
    wrap: group,
  });
  // setBarTitle rewrites the element; whether it renames is set separately.
  paintModeSwitch(false);
}

async function renameChat(id = S.chatId, current = chatMeta?.title ?? "") {
  if (!id) return false;
  const title = await askFor("Name this chat", current);
  // askFor resolves null on cancel and "" on an emptied box. Cancel means
  // leave it alone; an emptied box is refused because a chat with no name at
  // all reads as a bug on the shelf.
  if (title === null) return false;
  const next = title.trim();
  if (!next || next === current) return false;
  await api("/chats/" + id, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: next }),
  });
  if (id === S.chatId) {
    if (chatMeta) chatMeta.title = next;
    paintCastView();
    paintChatTitle();
  }
  await refreshCast();
  await refreshChats();
  toast("Renamed.");
  return true;
}

/* ---- this scene, in the Cast panel -----------------------------------------
 * Everything about the room you are in, in the panel that is already about
 * people — rather than piled on top of the story you are reading.
 *
 * The Cast panel has two pages now. With a chat open it shows this one first,
 * because that is what you came in for; the whole library is one press away
 * and stays one press away. With no chat open there is only the library, and
 * none of this exists.
 */

/** Which page the Cast panel is showing: "scene" or "library". */
let castView = "library";

function paintCastView() {
  if (!$("#sceneNow")) return;
  const inChat = !!S.chatId;
  const scene = inChat && castView === "scene";
  $("#sceneNow").hidden = !scene;
  $("#castLibrary").hidden = scene;
  /*
   * The count in the header belongs to the library list, and the library list
   * is not what is on screen. Left showing, the panel read "Cast · 6" over a
   * room with three people in it — a number counting something the reader
   * cannot see, next to a list they can.
   */
  const count = document.querySelector('[data-count-for="castList"]');
  if (count) count.hidden = scene;
  // The way back exists exactly when there is somewhere to go back to.
  $("#sceneBack").hidden = !inChat;
  if (scene) renderScene();
}

$("#sceneAll").onclick = () => { castView = "library"; paintCastView(); };
$("#sceneBack").onclick = () => { castView = "scene"; paintCastView(); };
$("#sceneTitleBtn").onclick = () => renameChat();

/**
 * Draws the scene page: what this story is called, who is standing in it, and
 * the premise they are standing in.
 *
 * Redrawn rather than patched after every change, because each of these edits
 * can change the others — dropping somebody can turn a group back into a solo
 * chat, which changes what the mute switches mean.
 */
async function renderScene() {
  if (!S.chatId) return;

  $("#sceneTitleBtn").querySelector(".snm").textContent =
    (chatMeta?.title ?? "").trim() || "Name this story";

  await loadRoom();
  const group = S.cast.length > 1;

  const box = $("#sceneMembers");
  box.innerHTML = "";
  S.cast.forEach((m) => {
    const row = document.createElement("div");
    row.className = "blockrow" + (m.muted ? " off" : "");
    row.innerHTML =
      `<div class="brow">` +
      `<span class="grip" title="Drag to reorder" aria-label="Drag to reorder" role="button">${ICON.grip}</span>` +
      medallion(m.avatar, m.name) +
      `<span class="b-fixed">${esc(m.name)}</span>` +
      `<span class="btools">` +
        // Muting and dropping are group questions. In a solo chat there is
        // nobody to take the turn instead and nobody left if they go.
        (group
          ? `<label class="switch" title="Let them speak"><input type="checkbox" class="m-on"><span></span></label>`
          : "") +
        `<button type="button" class="bico" data-edit-member title="Edit ${esc(m.name)}"` +
        ` aria-label="Edit ${esc(m.name)}">${ICON.edit}</button>` +
        (group
          ? `<button type="button" class="bico danger" data-drop title="Remove from the scene"` +
            ` aria-label="Remove ${esc(m.name)} from this scene">&minus;</button>`
          : "") +
      `</span></div>`;

    const on = row.querySelector(".m-on");
    if (on) {
      on.checked = !m.muted;
      on.onchange = async () => {
        await api(`/chats/${S.chatId}/members`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ mute: { id: m.id, on: !on.checked } }),
        });
        renderScene();
      };
    }
    row.querySelector("[data-edit-member]").onclick = () => editChar(m);
    const drop = row.querySelector("[data-drop]");
    if (drop) {
      drop.onclick = async () => {
        if (S.cast.length < 2) return void toast("A scene needs someone in it.");
        await api(`/chats/${S.chatId}/members`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ remove: m.id }),
        });
        renderScene();
        refreshChats();
      };
    }
    box.appendChild(row);
  });

  // Adding to a solo chat is how it becomes a group — the server has always
  // done that, and this is the way in.
  const here = new Set(S.cast.map((m) => m.id));
  const all = await api("/characters");
  $("#scene_search").value = "";
  wirePicker(
    $("#scene_search"), $("#scene_results"),
    (Array.isArray(all) ? all : []).filter((c) => !here.has(c.id)),
    async (id) => {
      await api(`/chats/${S.chatId}/members`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ add: id }),
      });
      renderScene();
      refreshChats();
    },
  );

  wireTurns($("#sceneTurns"));
  $("#sceneTurns").closest("label").hidden = !group;

  const sc = $("#sceneScenario");
  sc.value = chatMeta?.scenario ?? "";
  sc.onchange = async () => {
    await api("/chats/" + S.chatId, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenario: sc.value }),
    });
    if (chatMeta) chatMeta.scenario = sc.value;
    // The members dialog holds the same field and is only filled when opened.
    if ($("#roomScenario")) $("#roomScenario").value = sc.value;
  };
}

async function loadRoom() {
  const list = await api(`/chats/${S.chatId}/members`);
  S.cast = Array.isArray(list) ? list : [];
  // Keep the chosen speaker across a reload — opening the members dialog must
  // not quietly hand the turn back to whoever happens to be quietest.
  if (!S.cast.some((m) => m.id === S.speaker && !m.muted)) S.speaker = null;
  renderRoom();
}

/** Who answers when the player sends, in a group: one choice, shown in Chat settings and in Actors. */
function wireTurns(sel) {
  if (!sel) return;
  sel.value = chatMeta?.turn_order ?? "";
  sel.onchange = async () => {
    const r = await api(`/chats/${S.chatId}/turns`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ order: sel.value }),
    }).catch(() => null);
    if (!r || r.error) return toast("That could not be saved.");
    if (chatMeta) chatMeta.turn_order = r.order;
    renderRoom();
  };
}

/** The members dialog: mute, drop, add, the order they stand in, and who answers. */
async function openRoom() {
  await loadRoom();
  const el = $("#memberList");
  el.innerHTML = "";
  S.cast.forEach((m) => {
    const row = document.createElement("div");
    row.className = "blockrow" + (m.muted ? " off" : "");
    row.innerHTML =
      `<div class="brow">` +
      `<span class="grip" title="Drag to reorder" aria-label="Drag to reorder" role="button">${ICON.grip}</span>` +
      medallion(m.avatar, m.name) +
      `<span class="b-fixed">${esc(m.name)}</span>` +
      `<span class="btools">` +
        `<label class="switch" title="Let them speak"><input type="checkbox" class="m-on"><span></span></label>` +
        // Editing the card of somebody standing in front of you should not mean
        // closing the scene, opening the drawer, and finding them in the library.
        `<button type="button" class="bico" data-edit-member title="Edit ${esc(m.name)}"` +
        ` aria-label="Edit ${esc(m.name)}">${ICON.edit}</button>` +
        `<button type="button" class="bico danger" data-drop title="Remove from the scene" aria-label="Remove ${esc(m.name)}">&minus;</button>` +
      `</span></div>`;
    const on = row.querySelector(".m-on");
    on.checked = !m.muted;
    on.onchange = async () => {
      await api(`/chats/${S.chatId}/members`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ mute: { id: m.id, on: !on.checked } }),
      });
      openRoom();
    };
    row.querySelector("[data-edit-member]").onclick = () => {
      // The character dialog is modal too, and two open at once leaves the
      // wrong one taking the keyboard.
      $("#castDialog").close();
      editChar(m);
    };
    row.querySelector("[data-drop]").onclick = async () => {
      if (S.cast.length < 2) return void toast("A scene needs someone in it.");
      await api(`/chats/${S.chatId}/members`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ remove: m.id }),
      });
      openRoom();
      refreshChats();
    };
    el.appendChild(row);
  });

  const here = new Set(S.cast.map((m) => m.id));
  const all = await api("/characters");
  $("#room_search").value = "";
  wirePicker($("#room_search"), $("#room_results"), (Array.isArray(all) ? all : []).filter((c) => !here.has(c.id)),
    async (id) => {
      await api(`/chats/${S.chatId}/members`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ add: id }),
      });
      openRoom();
      refreshChats();
    });

  wireTurns($("#roomTurns"));

  const scenario = $("#roomScenario");
  scenario.value = chatMeta?.scenario ?? "";
  scenario.onchange = async () => {
    await api("/chats/" + S.chatId, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ scenario: scenario.value }),
    });
    if (chatMeta) chatMeta.scenario = scenario.value;
  };

  if (!$("#castDialog").open) $("#castDialog").showModal();
}

/* ---- the quill -------------------------------------------------------------
 * A pen scratching as the reply is written.
 *
 * Tuned against a real recording of a quill on parchment rather than by ear,
 * because two guesses had already been wrong in opposite directions. Measured
 * off that reference, in bands, relative to its loudest:
 *
 *     125-250  0.46      1k-2k  0.47      4k-8k   1.00
 *     250-500  0.32      2k-4k  0.62      8k-16k  0.77
 *
 * So a quill is *bright* — its energy lives between four and eight kilohertz.
 * The first attempt fired short bright bursts, which is the right colour at
 * the wrong rate and sounds like typing. The second rolled everything above
 * 3kHz away to fix that, which left a low continuous hiss: quieter on paper,
 * far more annoying in a room, and the reason it still read as loud.
 *
 * The envelope of the reference is 17% near-silent with peaks under three
 * times its mean — continuous friction, varying constantly, with the pen
 * lifting now and then. Not a click, not a flat hiss. That is what this
 * follows, at a fraction of the recording's level, since a recording is
 * mastered to be heard and this only has to be noticed.
 */
const quill = (() => {
  let ctx = null;
  let gain = null;
  let band = null;
  let wobble = 0;
  let lastAt = 0;
  let voicing = false;

  const BASE = 0.016;         // quiet: this sits under the room, not in it
  const QUIET_AFTER = 200;    // ms without new letters before the pen lifts

  const build = () => {
    if (ctx) return ctx;
    const Ctx = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();

    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    // Rumble out: everything the reference has below a kilohertz is body, not
    // sound, and on a phone speaker it only muddies.
    const cut = ctx.createBiquadFilter();
    cut.type = "highpass";
    cut.frequency.value = 1100;

    // The scratch itself, sat where the reference peaks.
    band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 5200;
    band.Q.value = 0.45;      // broad: a nib is not a whistle

    // Takes the hiss off the very top without dulling it back to a rumble.
    const top = ctx.createBiquadFilter();
    top.type = "lowpass";
    top.frequency.value = 11000;

    gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(cut).connect(band).connect(top).connect(gain).connect(ctx.destination);
    src.start();
    return ctx;
  };

  const stir = () => {
    if (!ctx || !voicing) return;
    const t = ctx.currentTime;
    if (performance.now() - lastAt > QUIET_AFTER) {
      voicing = false;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(0, t + 0.14);
      clearInterval(wobble);
      wobble = 0;
      return;
    }
    // Roughly one stroke in six is the pen lifting, which is what the
    // reference's near-silent sixth of a second is.
    const lift = Math.random() < 0.17;
    const level = lift ? BASE * 0.12 : BASE * (0.45 + Math.random() * 0.85);
    gain.gain.linearRampToValueAtTime(level, t + 0.1);
    band.frequency.linearRampToValueAtTime(4200 + Math.random() * 2200, t + 0.1);
  };

  return {
    /** Letters are appearing. Keeps the scratch alive; it lifts on its own. */
    scratch() {
      if (!$("#sound")?.checked) return;
      lastAt = performance.now();
      const c = build();
      if (!c || c.state !== "running") return;
      if (voicing) return;

      voicing = true;
      const t = c.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(BASE, t + 0.05);
      clearInterval(wobble);
      wobble = setInterval(stir, 110);
    },
    /** Called from a click, because a context may not start without a gesture. */
    prime() {
      if (!$("#sound")?.checked) return;
      const c = build();
      if (c?.state === "suspended") c.resume().catch(() => {});
    },
  };
})();

/* ---- the character sheet ---------------------------------------------------
   Shown only in tabletop mode, and only for whoever you are currently playing.
   A sheet nobody is holding is a form; a sheet attached to the persona the
   narrator is talking to is a character. */

let activePersonaId = null;
const ABIL = ["str", "dex", "con", "int", "wis", "cha"];
const ABIL_NAME = { str: "Strength", dex: "Dexterity", con: "Constitution",
                    int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
const mod = (n) => Math.floor((n - 10) / 2);
const sgn = (n) => (n < 0 ? `${n}` : `+${n}`);

async function refreshSheet() {
  const section = $("#sheetSection");
  if (!section) return;
  const tabletop = document.body.dataset.mode === "tabletop";
  section.hidden = !tabletop;
  if (!tabletop || !activePersonaId) {
    if (tabletop) {
      $("#sheetBody").innerHTML =
        `<p class="hint">Make a persona and set it active — the sheet belongs to whoever you are playing.</p>`;
    }
    return;
  }

  let sheet = null;
  try { ({ sheet } = await api(`/sheets/${activePersonaId}`)); } catch {}
  $("#sheetBody").innerHTML = sheet ? sheetCard(sheet) : await classChooser();
  wireSheet(sheet);
}

/* ---- the scene, and who is standing in it -----------------------------------
   Everything here was written by the narrator rather than by you: it writes
   [[scene: ...]] and [[npc: ...]] inside its own prose as the story moves, the
   server keeps what it said, and this is where it comes back as furniture. The
   panel is hidden until the game has actually met somebody, so a story that
   has not left the fireside is not given an empty list to look at. */

/* ---- the initiative tracker -------------------------------------------------
   A fight is the one time a chat window needs a heads-up display, so one pulls
   up from the bottom while there is one and goes away when there is not.

   The throw is real and the sorting is real; what is staged is the order of
   events. The server rolls everyone at once and stores them already sorted, so
   the tracker uses the arrival order each combatant carries (see `entered` in
   fight.ts) to put the room back the way it was before anybody rolled — then
   lands the dice one at a time and lets the list sort itself. Nothing invented:
   every number on screen is the number the server rolled. */

let trackKey = "";          // which fight is on screen, so a new one animates
let trackFolded = false;

function renderTrack(fight) {
  const track = $("#initTrack");
  const rows = $("#initRows");
  if (!track) return;

  if (!fight || document.body.dataset.mode !== "tabletop") {
    if (!track.hidden && !track.classList.contains("going")) {
      track.classList.add("going");
      setTimeout(() => { track.hidden = true; track.classList.remove("going"); }, 420);
    }
    trackKey = "";
    return;
  }

  // A different fight, not the same one a message later.
  const key = fight.order.map((c) => `${c.name}:${c.initiative}`).join("|");
  const fresh = key !== trackKey;
  trackKey = key;

  track.hidden = false;
  track.classList.remove("going");
  track.classList.toggle("folded", trackFolded);

  const up = fight.order[fight.turn] ?? null;
  $("#initGripNow").textContent = up ? `${up.name} is up` : "";

  const row = (c, i) => {
    const left = Math.max(0, Math.round((c.hp / c.maxHp) * 100));
    return `<button type="button" class="initwho${c.player ? " you" : ""}` +
      `${c.hp <= 0 ? " out" : ""}${i === fight.turn ? " up" : ""}" data-who="${esc(c.name)}"` +
      ` title="Hand ${esc(c.name)} the turn">` +
      `<span class="initroll2" data-roll="${c.initiative}">${c.initiative}</span>` +
      `<span class="initname2">${esc(c.name)}</span>` +
      `<span class="inithp">${c.hp <= 0 ? "down" : `${c.hp}/${c.maxHp}`}</span>` +
      `<span class="initbar"><span style="width:${left}%"></span></span>` +
      `</button>`;
  };
  // A card per combatant, side by side in the order they act — so the turn
  // order is a thing you read left to right rather than a list you scan.

  if (!fresh) {
    rows.innerHTML = fight.order.map(row).join("");
    wireTrack();
    return;
  }

  /*
   * A new fight: show the room before the dice, then land them.
   *
   * Everyone appears in the order the narrator named them with an empty
   * marker, each rattles and settles on its real roll in turn, and only then
   * does the list sort itself into initiative order.
   */
  const arrival = [...fight.order].sort((a, b) => a.entered - b.entered);
  rows.innerHTML = arrival.map((c, i) => row(c, -1)).join("");
  wireTrack();

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (calm) { rows.innerHTML = fight.order.map(row).join(""); wireTrack(); return; }

  const els = [...rows.children];
  els.forEach((el) => {
    el.classList.add("rolling");
    el.querySelector(".initroll2").textContent = "—";
  });

  arrival.forEach((c, i) => {
    setTimeout(() => {
      // The tracker may have moved on to another fight while these were queued.
      if (trackKey !== key || !el(els, i)) return;
      const node = els[i];
      node.classList.remove("rolling");
      node.classList.add("justlanded");
      node.querySelector(".initroll2").textContent = String(c.initiative);
      setTimeout(() => node.classList.remove("justlanded"), 450);
      if (i === arrival.length - 1) setTimeout(() => sortTrack(fight, key), 380);
    }, 260 + i * 230);
  });
}

/** Guards a staggered callback against the list having been rebuilt under it. */
const el = (list, i) => list[i]?.isConnected ? list[i] : null;

/**
 * The sort, animated.
 *
 * FLIP: measure where every row is, reorder the list, measure again, put each
 * row back where it started with a transform and then release it. Animating
 * the positions rather than re-rendering is what makes it read as the table
 * sorting itself out rather than as a list being replaced.
 */
function sortTrack(fight, key) {
  const rows = $("#initRows");
  if (!rows || trackKey !== key) return;

  const before = new Map();
  for (const node of rows.children) {
    const box = node.getBoundingClientRect();
    before.set(node.dataset.who, { x: box.left, y: box.top });
  }

  const order = new Map(fight.order.map((c, i) => [c.name, i]));
  [...rows.children]
    .sort((a, b) => (order.get(a.dataset.who) ?? 0) - (order.get(b.dataset.who) ?? 0))
    .forEach((node) => rows.appendChild(node));

  for (const node of rows.children) {
    const was = before.get(node.dataset.who);
    if (!was) continue;
    const box = node.getBoundingClientRect();
    // Both axes: the cards sit side by side, so a sort mostly moves them
    // sideways — and could move them down a line if the row ever wrapped.
    const dx = was.x - box.left, dy = was.y - box.top;
    if (!dx && !dy) continue;
    node.style.transition = "none";
    node.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  /*
   * Then let go — this frame, not the next one.
   *
   * Reading a layout property flushes the styles above, so the browser has
   * already taken the old positions as the starting point and clearing the
   * transform animates from there. The obvious version releases them inside
   * requestAnimationFrame, and that version is broken: rAF is parked while
   * the app is in the background, so a fight that started as you switched
   * away came back with every card frozen in its pre-sort position and
   * `transition: none` still on it. Same trap as the boot screen and the
   * doors, third time in this codebase.
   */
  rows.getBoundingClientRect();
  for (const node of rows.children) {
    node.style.transition = "";
    node.style.transform = "";
  }

  // And the marker arrives once the shuffling has stopped. A timer, for the
  // same reason: throttled in the background, but it does run.
  setTimeout(() => {
    if (trackKey !== key) return;
    const who = fight.order[fight.turn]?.name;
    for (const node of rows.children) node.classList.toggle("up", node.dataset.who === who);
  }, 560);
}

function wireTrack() {
  for (const node of $("#initRows").children) {
    node.onclick = async () => {
      // The narrator moves this nearly always; this is for when a reply
      // covered three combatants and named none of them.
      try {
        const { fight } = await api(`/chats/${S.chatId}/fight/turn`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: node.dataset.who }),
        });
        renderTrack(fight);
        refreshWorld();
      } catch { /* A fight that ended between the render and the tap. */ }
    };
  }
}

$("#initGrip").onclick = () => {
  trackFolded = !trackFolded;
  $("#initTrack").classList.toggle("folded", trackFolded);
  $("#initGrip").setAttribute("aria-expanded", String(!trackFolded));
};

/**
 * Who the names in the prose belong to.
 *
 * A settled [[npc: Andres Vega]] keeps nothing but the name — the description
 * the narrator wrote went onto his card — so the pill in the message has to
 * ask somewhere for the rest of him. This is that somewhere: the same cards
 * the scene panel draws, keyed by name, filled whenever the panel refreshes.
 *
 * Lower-cased because the server matches names COLLATE NOCASE when it decides
 * whether it has met somebody before, and a lookup stricter than the write is
 * a lookup that misses.
 */
const MET = new Map();

function rememberMet(cast) {
  MET.clear();
  for (const n of cast ?? []) {
    if (n?.name && n.brief) MET.set(String(n.name).trim().toLowerCase(), String(n.brief));
  }
}

/**
 * Opens a name onto the person.
 *
 * The brief is looked for in three places, nearest first: on the pill itself
 * (an unresolved bracket carries it inline, which is every story-mode chat),
 * then the cards already loaded, then the server. The fetch is the slow path
 * and usually unnecessary — but the panel it would have come from is
 * tabletop-only and lives behind the drawer, so somebody who has never opened
 * it would otherwise press a name and get nothing, which is the exact
 * complaint this is answering.
 */
async function openMet(pill) {
  if (pill.classList.contains("open")) { pill.classList.remove("open"); return; }

  const who = (pill.dataset.name || pill.textContent || "").trim().toLowerCase();
  let brief = pill.dataset.brief || MET.get(who) || "";

  if (!brief && S.chatId) {
    try {
      const data = await api(`/chats/${S.chatId}/npcs`);
      rememberMet(Array.isArray(data.npcs) ? data.npcs : []);
      brief = MET.get(who) || "";
    } catch { /* offline, or a guest with no panel. Say so below. */ }
  }

  if (!brief) { toast("The narrator only gave a name."); return; }
  pill.dataset.brief = brief;
  pill.classList.add("open");
}

$("#thread").addEventListener("click", (e) => {
  const pill = e.target.closest?.(".metnpc");
  // Not while a sweep is running: in there a tap on a message is a tap on the
  // message, and picking one to delete should not also unfold somebody.
  if (!pill || $("#thread").classList.contains("picking")) return;
  openMet(pill);
});

$("#thread").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const pill = e.target.closest?.(".metnpc");
  if (!pill || $("#thread").classList.contains("picking")) return;
  e.preventDefault();
  openMet(pill);
});

async function refreshWorld() {
  const section = $("#worldSection");
  if (!section) return;
  if (document.body.dataset.mode !== "tabletop" || !S.chatId) {
    section.hidden = true;
    renderTrack(null);
    return;
  }

  let where = "", cast = [], fight = null;
  try {
    const data = await api(`/chats/${S.chatId}/npcs`);
    where = data.location ?? "";
    cast = Array.isArray(data.npcs) ? data.npcs : [];
    fight = data.fight ?? null;
    rememberMet(cast);
  } catch { section.hidden = true; renderTrack(null); return; }

  // The tracker is driven from the same fetch as the panel, so the two can
  // never disagree about whether a fight is happening.
  renderTrack(fight);

  section.hidden = !where && !cast.length && !fight;
  if (section.hidden) return;

  $("#worldBody").innerHTML =
    /*
     * A fight goes first and loudest. While one is happening it is the only
     * thing in the panel anybody is looking at, and the number that matters
     * is how much of each combatant is left — so a bar, which you read at a
     * glance, rather than a fraction, which you have to do arithmetic on.
     */
    (fight
      ? `<div class="fightbox">
          <div class="fighthead">
            <span>In the fight</span>
            <button class="ico" id="fightOff" title="Call it off"
                    aria-label="Call off the fight">
              <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </div>
          ${fight.order.map((c) => {
            const left = Math.max(0, Math.round((c.hp / c.maxHp) * 100));
            return `<div class="combat${c.player ? " you" : ""}${c.hp <= 0 ? " out" : ""}">
              <span class="cbname">${esc(c.name)}</span>
              <span class="cbhp">${c.hp <= 0 ? "down" : `${c.hp}/${c.maxHp}`}</span>
              <span class="cbbar"><span style="width:${left}%"></span></span>
            </div>`;
          }).join("")}
        </div>`
      : "") +
    (where
      ? `<div class="wherenow"><span class="wheretext">${esc(where)}</span>` +
        `<button class="ico" id="whereEdit" title="Somewhere else" aria-label="Change where everyone is">` +
        `<svg viewBox="0 0 24 24"><path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></button></div>`
      : "") +
    (cast.length
      ? `<ul class="metlist">${cast.map((n) => `
          <li data-npc="${n.id}">
            <span class="metrow">
              <span class="metname">${esc(n.name)}${n.seen === 0 ? ` <span class="metbrief">· known of</span>` : ""}</span>
              ${n.brief ? `<span class="metbrief">${esc(n.brief)}</span>` : ""}
            </span>
            <button class="ico" data-forget="${n.id}" title="Forget them"
                    aria-label="Forget ${esc(n.name)}">
              <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
            </button>
          </li>`).join("")}</ul>`
      : "");

  // Someone the party left three towns ago should stop crowding the prompt.
  // Hidden rather than unmade, like everything else — they may walk back in.
  for (const b of section.querySelectorAll("[data-forget]")) {
    b.onclick = async () => {
      await api(`/npcs/${b.dataset.forget}`, { method: "DELETE" });
      refreshWorld();
    };
  }

  const off = $("#fightOff");
  if (off) off.onclick = async () => {
    if (!(await ask("Call off this fight? Everyone keeps the damage they took."))) return;
    await api(`/chats/${S.chatId}/fight`, { method: "DELETE" });
    refreshWorld();
    refreshSheet();
  };

  const edit = $("#whereEdit");
  if (edit) edit.onclick = () => {
    const line = section.querySelector(".wherenow");
    line.innerHTML = `<input class="whereinput" value="${esc(where)}" maxlength="160">`;
    const box = line.querySelector("input");
    box.focus();
    box.select();
    const save = async () => {
      box.onblur = null;                       // Enter would otherwise save twice.
      await api(`/chats/${S.chatId}/location`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ location: box.value.trim() }),
      });
      refreshWorld();
    };
    box.onblur = save;
    box.onkeydown = (e) => {
      if (e.key === "Enter") { e.preventDefault(); save(); }
      if (e.key === "Escape") { box.onblur = null; refreshWorld(); }
    };
  };
}

/**
 * An ability, drawn as a ring with its modifier on a medallion.
 *
 * The modifier is the number you use and the score is the number you own, so
 * the score sits in the middle and the modifier hangs off it — which is how
 * every paper sheet has done it for fifty years, and why it reads instantly.
 * The whole thing is a button: pressing Dexterity rolls Dexterity.
 */
function abilityRing(sheet, a, big) {
  const score = sheet.abilities[a];
  return `
    <button class="ring${big ? " big" : ""}" data-roll-ability="${a}"
            title="Roll a ${ABIL_NAME[a]} check" aria-label="Roll a ${ABIL_NAME[a]} check">
      <span class="ringname">${ABIL_NAME[a]}</span>
      <span class="ringdisc">
        <span class="ringscore">${score}</span>
      </span>
      <span class="ringmod">${sgn(mod(score))}</span>
    </button>`;
}

/** The condensed sheet, for the sidebar. */
function sheetCard(sheet) {
  const rings = ABIL.map((a) => abilityRing(sheet, a, false)).join("");
  return `
    <div class="charsheet">
      <div class="cshead">
        ${medallion(S.personaAvatar, S.personaName || "You", "csface")}
        <span class="csclass">Level ${sheet.level} ${
          sheet.race && raceName(sheet.race) ? `${esc(raceName(sheet.race))} ` : ""
        }${esc(klassName(sheet.klass))}</span>
        <span class="cshp"><span id="hpNow">${sheet.hp}</span> / ${sheet.maxHp} hp</span>
      </div>
      <div class="csstats">${rings}</div>
      <div class="hprow">
        <button class="ico" data-hp="-1" title="Take a point" aria-label="Take a point">–</button>
        <button class="ico" data-hp="1" title="Heal a point" aria-label="Heal a point">+</button>
        <span class="grow"></span>
        <button class="ico" id="csRoll" title="Roll dice" aria-label="Roll dice">
          <svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="15" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="9" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="15" r="1.3" fill="currentColor" stroke="none"/></svg>
        </button>
        <button class="ico" id="csOpen" title="Open the full sheet" aria-label="Open the full sheet">
          <svg viewBox="0 0 24 24"><path d="M8 3H5a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9"/><path d="M14 3h7v7"/><path d="M21 3l-9 9"/></svg>
        </button>
      </div>
      <button class="ghost wide" id="csReroll">Start again with a different character</button>
    </div>`;
}

/** The full sheet, for the dialog. */
function fullSheet(sheet, name) {
  const rings = ABIL.map((a) => abilityRing(sheet, a, true)).join("");
  const skills = sheet.skills.map((k) => `<li>${esc(k)}</li>`).join("");
  const kit = sheet.inventory.map((i) => `<li>${esc(i)}</li>`).join("");
  const pips = Array.from({ length: sheet.maxHp }, (_, i) =>
    `<span class="pip${i < sheet.hp ? " lit" : ""}"></span>`).join("");
  /*
   * The portrait, at the top, the way every paper sheet puts the art.
   *
   * It is the persona's own avatar rather than a separate picture to manage:
   * the sheet is for who you are already playing, and asking somebody to set
   * a second image for the same character would be a chore with no payoff.
   */
  const face = S.personaAvatar
    ? `<span class="fsface" style="background-image:url(&quot;${encodeURI(S.personaAvatar)}&quot;)"></span>`
    : `<span class="fsface blank">${initial(name)}</span>`;

  return `
    <div class="fsportrait">${face}</div>
    <h2 class="fsname">${esc(name)}</h2>
    <div class="fsbanner">
      <span>${esc(klassName(sheet.klass))}</span>
      <span class="fsdot">&#9670;</span>
      <span>Level ${sheet.level}</span>
    </div>

    <div class="fsrings">${rings}</div>

    <section class="fspanel">
      <h3>Health</h3>
      <div class="fshp">
        <span class="fshpnum"><span id="fsHpNow">${sheet.hp}</span> / ${sheet.maxHp}</span>
        <div class="pips">${pips}</div>
      </div>
      <div class="hprow">
        <button class="ico" data-hp="-1" aria-label="Take a point">–</button>
        <button class="ico" data-hp="1" aria-label="Heal a point">+</button>
        <span class="hint">At zero you are down, not gone.</span>
      </div>
    </section>

    <div class="fscols">
      <section class="fspanel">
        <h3>Trained in</h3>
        ${skills ? `<ul class="fslist">${skills}</ul>` : `<p class="hint">Nothing yet.</p>`}
      </section>
      <section class="fspanel">
        <h3>Carrying</h3>
        ${kit ? `<ul class="fslist">${kit}</ul>` : `<p class="hint">Empty-handed.</p>`}
      </section>
    </div>

    <p class="hint fsfoot">Press an ability to roll a check with it. The result goes to the table.</p>`;
}

let CLASS_CACHE = null;
async function classChooser() {
  if (!CLASS_CACHE) {
    const where = GUEST.on ? "/table/classes" : "/tabletop/classes";
    try { CLASS_CACHE = await api(where); } catch { CLASS_CACHE = []; }
  }
  const cards = CLASS_CACHE.map((k) => `
    <button class="classcard" data-klass="${k.id}">
      <span class="t">${esc(k.name)}</span>
      <span class="s">${esc(k.blurb)}</span>
      <span class="kbits">d${k.hitDie} &middot; ${k.primary.map((p) => p.toUpperCase()).join(" / ")}</span>
    </button>`).join("");
  /*
   * People first, calling second.
   *
   * A race adjusts what you already are, so it has to be chosen before the
   * roll rather than applied to one — and the class is the thing you press to
   * commit, which makes it the natural last step.
   */
  const races = await raceList();
  const people = races.length
    ? `<label>Your people
         <select id="sheetRace">
           <option value="">Not using them</option>
           ${races.map((r) => `<option value="${esc(r.id)}" title="${esc(r.blurb)}">${esc(r.name)}</option>`).join("")}
         </select>
       </label>`
    : "";
  return `
    <p class="hint">Pick what you are. The two abilities your class leans on get your best scores.</p>
    ${people}
    <div class="classes">${cards}</div>
    <label class="check"><input type="checkbox" id="sheetArray"> Take an even spread instead of rolling</label>`;
}

let RACE_CACHE = null;
async function raceList() {
  if (!RACE_CACHE) {
    const where = GUEST.on ? "/table/races" : "/tabletop/races";
    try { RACE_CACHE = await api(where); } catch { RACE_CACHE = []; }
  }
  return Array.isArray(RACE_CACHE) ? RACE_CACHE : [];
}
const raceName = (id) => (RACE_CACHE ?? []).find((r) => r.id === id)?.name ?? "";

const klassName = (id) => (CLASS_CACHE ?? []).find((k) => k.id === id)?.name ?? id;

/** A check the player asked for. It goes to the table, like any other roll. */
async function rollCheck(ability) {
  try {
    const { text, check } = await api(`/sheets/${activePersonaId}/check`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ability, chat: S.chatId }),
    });
    if (!S.chatId) { toast(text); return; }
    closeDrawer();
    $("#sheetDialog").close();
    // Pressing your own Dexterity and being told to roll it by the story are
    // the same die and get the same throw; two different treatments of one
    // roll would make the sheet feel like a different app.
    await showDie({
      label: `${ABIL_NAME[ability]} check`,
      die: check.die,
      total: check.total,
      parts: [
        { label: "d20", value: check.die },
        { label: ABIL_NAME[ability], value: check.modifier },
      ],
    });
    run("reply", `[[${text}]]`);
  } catch (err) {
    fail(err?.message ?? "Could not roll that.");
  }
}

function wireRolls(root, sheet) {
  root.querySelectorAll("[data-roll-ability]").forEach((b) => {
    b.onclick = () => rollCheck(b.dataset.rollAbility);
  });
  root.querySelectorAll("[data-hp]").forEach((b) => {
    b.onclick = async () => {
      const next = Math.max(0, Math.min(sheet.maxHp, sheet.hp + Number(b.dataset.hp)));
      if (next === sheet.hp) return;
      sheet.hp = next;
      document.querySelectorAll("#hpNow, #fsHpNow").forEach((el) => (el.textContent = next));
      document.querySelectorAll(".pips .pip").forEach((p, i) => p.classList.toggle("lit", i < next));
      try {
        await api(`/sheets/${activePersonaId}`, {
          method: "PUT", headers: { "content-type": "application/json" },
          body: JSON.stringify({ sheet, kind: "persona" }),
        });
      } catch { fail("Could not save that."); }
    };
  });
}

async function openFullSheet(sheet) {
  const dlg = $("#sheetDialog");
  $("#fsBody").innerHTML = fullSheet(sheet, S.personaName || "You");
  wireRolls($("#fsBody"), sheet);
  dlg.showModal();
}

$("#fsClose").onclick = () => $("#sheetDialog").close();

function wireSheet(sheet) {
  const body = $("#sheetBody");
  body.querySelectorAll("[data-klass]").forEach((b) => {
    b.onclick = async () => {
      const how = $("#sheetArray")?.checked ? "array" : "roll";
      try {
        await api(`/sheets/${activePersonaId}/roll`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({
            klass: b.dataset.klass, race: $("#sheetRace")?.value ?? "", how, kind: "persona",
          }),
        });
        await refreshSheet();
        toast(how === "roll" ? "Rolled." : "Set.");
      } catch (err) { fail(err?.message ?? "Could not make that sheet."); }
    };
  });

  if (sheet) wireRolls(body, sheet);

  const open = $("#csOpen");
  if (open) open.onclick = () => openFullSheet(sheet);

  const die = $("#csRoll");
  if (die) die.onclick = () => $("#diceBtn").click();

  /*
   * `#csReroll` — the id sheetCard actually writes.
   *
   * This asked for an id the sheet has never drawn, so it always found
   * nothing and the button under the sheet did nothing at all:
   * no dialog, no error, no clue. Reported by somebody who reasonably assumed
   * the feature was unfinished rather than the handler unwired.
   */
  const again = $("#csReroll");
  if (again) {
    again.onclick = async () => {
      /*
       * askDialog rather than ask, because ask() takes a title and nothing
       * else. The sentence written for this — the one that says what actually
       * happens — was being passed as a second argument and dropped on the
       * floor, so the question came up under the stock "This cannot be undone".
       * Nobody noticed, because until now the button it belongs to never
       * opened a dialog at all.
       *
       * The preference is still honoured: somebody who has turned
       * confirmations off should not be asked here either.
       */
      if (askBeforeDelete && !(await askDialog({
        title: "Start again?",
        text: "The sheet you have now is replaced. Your persona stays as they are.",
        confirmLabel: "Start again",
      }))) return;
      // Into the bin, with a way back: the old sheet is not lost by starting again (I-D15).
      offerUndo(await api(`/sheets/${activePersonaId}`, { method: "DELETE" }), "character sheet");
      await refreshSheet();
    };
  }
}

/* ---- modes -------------------------------------------------------------
 * Hearth is a chat app, and Hearth is a tabletop. Same rooms, different table.
 *
 * The switch is shown as a change of room rather than a setting taking effect:
 * the doors shut, the sign above them changes, and they open on the other
 * mode. It is theatre, and it is the point — a mode you can feel yourself
 * walking into is a mode you remember you are in, which matters when the
 * difference is whether a narrator rolls for what happens to you.
 */

const MODES = {
  story: { sign: "HEARTH", title: "Hearth" },
  tabletop: { sign: "HEARTH: TABLETOP", title: "Hearth: Tabletop" },
};

function applyMode(mode) {
  const m = MODES[mode] ? mode : "story";
  document.body.dataset.mode = m;
  if ($("#splash")?.hidden === false || !S.chatId) {
    setBarTitle(MODES[m].title);
    paintModeSwitch(true);
  }
  if ($("#modeCardTitle")) paintModeCard();
  if ($("#show_stats")) applyToggles();
  // Who you are is a different answer in each room, so the list and the sheet
  // are both redrawn. refreshPersonas repaints the sheet on its way out.
  if ($("#personaList")) refreshPersonas();
  else if ($("#sheetSection")) refreshSheet();
  // The shelf is per-room too.
  if ($("#loreList")) refreshLore();
  if ($("#worldSection")) refreshWorld();
  // The table has its own cast, and its own way of adding to it.
  if ($("#bringOverBtn")) $("#bringOverBtn").hidden = m !== "tabletop";
  // Walking through the door changes what a reply is allowed to be rerolled,
  // and whether it can be rewritten at all.
  for (const bar of document.querySelectorAll(".swipes")) capSwipes(bar);
  applyEditLock();
  return m;
}

/**
 * Walks you from one mode to the other.
 *
 * The work happens while the doors are shut, so nothing is ever seen
 * half-changed. If it fails, the doors still open — being stuck behind them
 * would be a far worse bug than a mode that did not change.
 */
async function switchMode(to, doWork) {
  const doors = $("#doors");
  const mode = MODES[to] ? to : "story";
  const quick = matchMedia("(prefers-reduced-motion: reduce)").matches;

  doors.hidden = false;
  /*
   * A frame between unhidden and shut, or the transition has nothing to
   * animate from and the doors simply appear closed.
   *
   * Whichever comes first, a frame or a moment. A backgrounded tab stops
   * serving frames, and waiting only on one leaves you stood in a doorway
   * that never closes — the mode never changes and nothing says why. The
   * animation is worth a frame; correctness is not worth waiting for one.
   */
  await new Promise((r) => {
    let done = false;
    const go = () => { if (!done) { done = true; r(); } };
    requestAnimationFrame(() => requestAnimationFrame(go));
    setTimeout(go, 60);
  });
  doors.classList.add("shut");
  await new Promise((r) => setTimeout(r, quick ? 0 : 640));

  $("#doorText").textContent = MODES[mode].sign;
  try {
    await doWork?.();
  } catch (err) {
    console.error("Hearth: switching mode failed", err);
  }
  applyMode(mode);

  await new Promise((r) => setTimeout(r, quick ? 120 : 620));
  doors.classList.remove("shut");
  await new Promise((r) => setTimeout(r, quick ? 0 : 640));
  doors.hidden = true;
}

function paintModeCard() {
  const tabletop = document.body.dataset.mode === "tabletop";
  $("#modeCardTitle").textContent = tabletop ? "Leave tabletop mode" : "Tabletop mode";
  $("#modeCardSub").textContent = tabletop
    ? "Back to ordinary chats"
    : "Sheets, classes and a narrator who rolls";
}

$("#modeCard").onclick = () =>
  setMode(document.body.dataset.mode === "tabletop" ? "story" : "tabletop");

/**
 * The sign over the door, made into the door.
 *
 * Which room you are in is the largest thing on the screen and the only way to
 * change it was a card most of the way down the menu — so people played in
 * story mode without ever learning there was a table, or found the table once
 * and could not find the way back out. Reported by somebody a week in who
 * assumed they had missed something obvious. They had not; it was hidden.
 *
 * Only on the shelf, and only for the person whose Hearth it is. Inside a chat
 * the bar holds the name of whoever you are sitting with, and a tap there that
 * walked you out of the room to change worlds would be a far worse bug than a
 * switch that is hard to find. A guest has no menu and no say in the mode; the
 * title is the one thing left they could press, so it must stay a title.
 */
function paintModeSwitch(on) {
  const el = $("#barTitle");
  if (!el) return;
  const live = !!on && !GUEST.on;
  el.classList.toggle("switch", live);
  /*
   * Inside a chat the name is a way to rename the chat instead — it is the
   * first thing anyone tries, and it used to do nothing at all. It never
   * leaves the room, which is what the comment above is guarding against.
   */
  const renames = !live && !!S.chatId && !GUEST.on;
  el.classList.toggle("renames", renames);
  if (renames) {
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    el.setAttribute("aria-label", "Rename this chat");
    return;
  }
  if (!live) {
    el.removeAttribute("role");
    el.removeAttribute("tabindex");
    el.removeAttribute("aria-label");
    return;
  }
  const hint = document.body.dataset.mode === "tabletop"
    ? "Leave tabletop mode" : "Tabletop mode";
  el.setAttribute("role", "button");
  el.setAttribute("tabindex", "0");
  el.setAttribute("aria-label", hint);
  // fit() is what actually writes the tooltip, from the note it was handed —
  // setting el.title here would be undone by the next resize.
  el.dataset.note = hint;
  fitBarTitle();
}

const barSwitch = () => {
  if (!$("#barTitle").classList.contains("switch")) return;
  setMode(document.body.dataset.mode === "tabletop" ? "story" : "tabletop");
};
$("#barTitle").addEventListener("click", barSwitch);

/*
 * Inside a chat the same name renames the chat instead. A separate handler
 * rather than a branch in barSwitch, on purpose: changing worlds is the
 * dangerous one, and keeping its guard exactly as it was means no edit to
 * renaming can ever loosen it. Each checks its own class; the two are never
 * set together (see paintModeSwitch).
 */
const barRename = () => {
  if (!$("#barTitle").classList.contains("renames")) return;
  renameChat();
};
$("#barTitle").addEventListener("click", barRename);

// It is an h1 wearing a button's clothes, so it does not get Enter and Space
// for nothing. A control you can see but not reach from the keyboard is worse
// than one that was never announced as a control at all.
$("#barTitle").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const el = $("#barTitle");
  if (!el.classList.contains("switch") && !el.classList.contains("renames")) return;
  e.preventDefault();
  barSwitch();
  barRename();
});

async function setMode(to) {
  await switchMode(to, async () => {
    await api("/settings", {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: to }),
    });
    // Opening the door onto a table with nobody at it would be a poor trick.
    // Idempotent, and it leaves a deleted narrator deleted.
    if (to === "tabletop") {
      try { await api("/tabletop/narrator", { method: "POST" }); } catch {}
    }
    await refreshCast();
    await showSplash();
  });
}

/* ---- extensions -------------------------------------------------------------
 * Other people's code, running in the page.
 *
 * The server half lives in src/extensions.ts; this is the other one. An
 * extension registers against `hearth` and gets called back when things
 * happen: a message is drawn, a turn is about to be sent, the app has
 * finished loading.
 *
 * Everything an extension does is wrapped. A hook that throws is reported and
 * skipped, and a hook returning the wrong shape leaves the value it was given
 * alone — one broken extension should cost you that extension, not your chat.
 *
 * There is no sandbox here and none is implied. Code in the page can reach the
 * page; that is what makes it able to do anything worth doing. See the note
 * where extensions are installed.
 */
const EXT = { hooks: new Map(), styles: null };

function extHooks(hook) {
  return EXT.hooks.get(hook) ?? [];
}

/** Runs a hook for its side effects only. */
function extNotify(hook, ...args) {
  for (const { name, fn } of extHooks(hook)) {
    try { fn(...args); }
    catch (err) { console.error(`[extension] ${name} threw in ${hook}`, err); }
  }
}

/** Runs a hook that may transform a value, and refuses a nonsense answer. */
function extTransform(hook, value) {
  let current = value;
  for (const { name, fn } of extHooks(hook)) {
    try {
      const out = fn(current);
      if (out !== undefined && out !== null && typeof out === typeof current) current = out;
    } catch (err) {
      console.error(`[extension] ${name} threw in ${hook}`, err);
    }
  }
  return current;
}

const CLIENT_HOOKS = ["ready", "message:render", "send:before"];

function extApi(name) {
  return {
    on(hook, fn) {
      if (!CLIENT_HOOKS.includes(hook)) {
        console.error(`[extension] ${name}: unknown hook "${hook}"`);
        return;
      }
      if (typeof fn !== "function") return;
      EXT.hooks.set(hook, [...extHooks(hook), { name, fn }]);
    },
    /** A button in the composer's row, beside continue and regenerate. */
    addButton(label, onClick, icon) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ico";
      b.title = label;
      b.setAttribute("aria-label", label);
      b.innerHTML = icon ?? `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/></svg>`;
      b.onclick = () => {
        try { onClick(); }
        catch (err) { console.error(`[extension] ${name} threw from ${label}`, err); }
      };
      $(".quickrow").appendChild(b);
      return b;
    },
    /**
     * A part for the face maker: a hairstyle, a hat, a set of wings.
     *
     * The same path the built-in gear and installed packs take, with no
     * privileges — an extension cannot replace a part by claiming its id, and
     * a face already made keeps its picture if the extension goes away.
     */
    addAvatarPart(part) {
      return window.HearthAvatar
        ? window.HearthAvatar.addPart({ ...part, name: part?.name ?? name })
        : false;
    },
    /** Styling, in one element per session rather than one per call. */
    css(text) {
      if (!EXT.styles) {
        EXT.styles = document.createElement("style");
        EXT.styles.id = "extensionCss";
        document.head.appendChild(EXT.styles);
      }
      EXT.styles.append(`
/* ${name} */
${text}`);
    },
    log: (...args) => console.log(`[${name}]`, ...args),
    /** Read-only facts an extension might reasonably want. */
    get chatId() { return S.chatId; },
    get characterName() { return S.charName; },
  };
}

async function loadExtensions() {
  EXT.hooks.clear();
  window.HearthAvatar?.clearAddedParts();
  let list = [];
  try { list = await api("/extensions"); } catch { return; }
  if (!Array.isArray(list)) return;

  for (const e of list) {
    if (!e.enabled || !String(e.client ?? "").trim()) continue;
    try {
      // Function rather than eval, so an extension cannot see this scope.
      new Function("hearth", `"use strict";
${e.client}`)(extApi(e.name));
    } catch (err) {
      console.error(`[extension] ${e.name} failed to load`, err);
      toast(`${e.name} could not load.`);
    }
  }
  extNotify("ready");
}


/* ---- managing extensions ---------------------------------------------------
   The list, and the three ways one arrives: pasted from a repository, written
   here, or imported from a file. */

let extensions = [];

function paintExtensions() {
  const list = $("#extList");
  list.innerHTML = "";
  if (!extensions.length) {
    list.innerHTML = `<p class="hint">Nothing installed yet.</p>`;
    return;
  }
  for (const e of extensions) {
    const row = document.createElement("div");
    row.className = "item ext" + (e.enabled ? "" : " off");
    const halves = [e.client.trim() && "page", e.server.trim() && "server"].filter(Boolean).join(" + ");
    row.innerHTML =
      `<label class="exton"><input type="checkbox" ${e.enabled ? "checked" : ""} aria-label="Enabled"></label>` +
      `<span class="meta"><span class="t">${esc(e.name)}` +
      `<span class="when">${esc(e.version)}</span></span>` +
      `<span class="preview">${esc(e.description || "No description")}</span>` +
      `<span class="s">${halves || "nothing to run"}</span></span>` +
      `<span class="rowtools">` +
      `<button data-edit title="Edit" aria-label="Edit">${ICON.edit}</button>` +
      `<button data-del title="Remove" aria-label="Remove">${ICON.del}</button>` +
      `</span>`;
    row.querySelector("input").onchange = async (ev) => {
      await api(`/extensions/${e.id}`, {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: ev.target.checked }),
      });
      await refreshExtensions();
      toast("Reload for that to take effect.");
    };
    row.querySelector("[data-edit]").onclick = () => editExtension(e);
    row.querySelector("[data-del]").onclick = async () => {
      if (!(await ask(`Remove ${e.name}?`, "It goes to the bin, code and all, and can be put back from there."))) return;
      const r = await api(`/extensions/${e.id}`, { method: "DELETE" });
      await refreshExtensions();
      offerUndo(r, "extension");
    };
    list.appendChild(row);
  }
}

async function refreshExtensions() {
  try { extensions = await api("/extensions"); }
  catch { extensions = []; }
  if (!Array.isArray(extensions)) extensions = [];
  paintExtensions();
}

function editExtension(e) {
  const dlg = $("#extDialog");
  $("#extTitle").textContent = e ? e.name : "New extension";
  $("#extName").value = e?.name ?? "";
  $("#extDesc").value = e?.description ?? "";
  $("#extClient").value = e?.client ?? "";
  $("#extServer").value = e?.server ?? "";
  dlg.returnValue = "";
  dlg.showModal();
  dlg.onclose = async () => {
    if (dlg.returnValue !== "save") return;
    const body = {
      name: $("#extName").value.trim() || "Untitled extension",
      description: $("#extDesc").value.trim(),
      client: $("#extClient").value,
      server: $("#extServer").value,
    };
    if (e) await api(`/extensions/${e.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    else await api("/extensions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    await refreshExtensions();
    toast("Reload for that to take effect.");
  };
}

$("#extAdd").onclick = () => editExtension(null);

$("#extInstall").onclick = async () => {
  const url = $("#extUrl").value.trim();
  if (!url) return;
  const btn = $("#extInstall");
  btn.disabled = true;
  btn.textContent = "Fetching…";
  try {
    const made = await api("/extensions/install", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
    });
    $("#extUrl").value = "";
    await refreshExtensions();
    toast(`${made.name} installed. Reload to run it.`);
  } catch (err) {
    fail(err?.message ?? "Could not install that.");
  } finally {
    btn.disabled = false;
    btn.textContent = "Install";
  }
};
$("#extUrl").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); $("#extInstall").click(); }
});

$("#extImportBtn").onclick = () => $("#extImport").click();
$("#extImport").onchange = async (e) => {
  for (const file of [...e.target.files]) {
    try {
      const body = JSON.parse(await file.text());
      await api("/extensions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    } catch {
      fail(`${file.name} is not an extension.`);
    }
  }
  e.target.value = "";
  await refreshExtensions();
};

// ---- generation ---------------------------------------------------------

async function run(mode, content = "", forcedGuide = "") {
  if (S.busy || !S.chatId) return;
  const chatId = S.chatId;
  S.busy = true;
  S.generating = chatId;
  S.abort = new AbortController();
  leftDuringRun = false;
  quill.prime();
  $("#sendBtn").disabled = true;
  $("#stopBtn").disabled = false;
  $("#stopBtn").hidden = false;

  const thread = $("#thread");
  let target, existingText = "";
  /** A swipe's discarded reasoning, kept only so a failed swipe can undo. */
  let staleThink = null;

  if (mode === "reply" || mode === "silent") {
    if (content) thread.appendChild(messageEl({ role: "user", content }));
    target = messageEl({ role: "assistant", content: "" });
    thread.appendChild(target);
  } else if (mode === "continue") {
    target = thread.querySelector(".msg:not(.mine):last-of-type");
    const all = [...thread.querySelectorAll(".msg")];
    target = all[all.length - 1];
    if (!target || target.classList.contains("mine")) {
      fail("There is no reply to continue.");
      return done();
    }
    existingText = target.dataset.raw;
  } else if (mode === "swipe") {
    const all = [...thread.querySelectorAll(".msg")];
    target = all[all.length - 1];
    if (!target || target.classList.contains("mine")) {
      fail("There is no reply to swipe.");
      return done();
    }
    target.querySelector(".body").innerHTML = "";
    /*
     * The reasoning goes with it.
     *
     * A swipe replaces the reply, and the thinking belonged to the reply being
     * replaced — clearing only the body left the previous take's "Thought for
     * 8s" sitting above an empty bubble, which reads as the model still
     * thinking about something it has already forgotten. A new block is made
     * when new reasoning arrives, so there is nothing to put back unless this
     * generation never happens; see abandon().
     */
    staleThink = target.querySelector(".think");
    staleThink?.remove();
  } else if (mode === "impersonate") {
    target = messageEl({ role: "user", content: "" });
    thread.appendChild(target);
  }

  const body = target.querySelector(".body");
  body.classList.add("cursor");
  /*
   * A die lands once, not forty times.
   *
   * Every chunk rewrites this body's innerHTML, which builds a fresh element
   * for each roll in it and restarts the landing animation from its first
   * frame — `opacity: 0`, rotated, scaled down. Chunks arrive faster than the
   * animation is long, so a roll inside a reply being written never got past
   * about half opacity: it sat there tumbling and faint instead of landing.
   * Measured at 0.41 to 0.69 through a stream, and 1 only once it stopped.
   *
   * So while the words are still arriving the die simply is; the throw plays
   * when the message settles and the class comes off.
   */
  body.classList.add("writing");
  // Asking for a reply is a decision to watch it arrive, so this one wins
  // even if you had scrolled away from the bottom beforehand.
  stick(true);

  /**
   * Give up on this generation and leave the thread as the database has it.
   * Reply, silent and impersonate drew a fresh bubble that can simply go away.
   * Continue and swipe are working on a message that still exists, so removing
   * it would wipe a turn from the screen that is very much still saved.
   */
  const abandon = () => {
    if (mode === "continue" || mode === "swipe") {
      body.innerHTML = prose(target.dataset.raw ?? "");
      // The text is back, so the reasoning that went with it should be too.
      if (staleThink && !target.querySelector(".think")) body.before(staleThink);
    } else {
      target.remove();
    }
  };

  let text = "";
  let think = "";

  /*
   * The reveal.
   *
   * A provider does not send prose evenly — it sends nothing for two hundred
   * milliseconds and then eleven words at once, so text landed on screen in
   * slabs. Deltas now go into a queue that is drained on a frame timer, which
   * is what makes it read as writing rather than as paste.
   *
   * The rate is proportional to how far behind the queue is, so it hurries
   * when a big chunk lands and eases as it catches up, and never stalls or
   * dumps. Nothing is lost either way: the queue is flushed before the text is
   * used for anything, and the message is saved server-side regardless.
   */
  let queued = "";
  let frame = 0;

  const paint = () => {
    body.innerHTML = prose(existingText + text);
    stick();
  };

  const pump = () => {
    frame = 0;
    if (!queued) return;
    const take = Math.min(queued.length, Math.max(2, Math.ceil(queued.length / 8)));
    text += queued.slice(0, take);
    queued = queued.slice(take);
    paint();
    quill.scratch();
    if (queued) frame = requestAnimationFrame(pump);
  };

  /** Everything received is on screen, now, with no animation left owing. */
  const flush = () => {
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    if (!queued) return;
    text += queued;
    queued = "";
    paint();
  };
  const t0 = Date.now();
  const tick = setInterval(() => {
    const el = target.querySelector(".meta-line");
    if (el) el.innerHTML = `${metaLine({ created_at: Date.now() })} &middot; ${((Date.now() - t0) / 1000).toFixed(1)}s`;
  }, 200);
  try {
    const res = await fetch(`/api/chats/${chatId}/generate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content, mode, guide: forcedGuide || guideText(), speaker: S.speaker || "" }),
      signal: S.abort.signal,
    });
    // A refusal comes back as plain JSON, not as a stream. Without this the
    // reader below finds no `data:` frames and the reason is never shown.
    if (!res.ok) {
      let why = `The server replied ${res.status}.`;
      try { why = JSON.parse(await res.text()).error ?? why; } catch {}
      abandon();
      fail(why);
      return;
    }
    // A face picked in the cast bar is for this one reply: after it, whoever the chat's way says answers again.
    // Kept, it overrode that way for every reply after — "whoever was just named" never ran once a face was tapped.
    if (S.speaker && (mode === "reply" || mode === "silent")) { S.speaker = null; renderRoom(); }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) !== -1) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 2);
        if (!line.startsWith("data:")) continue;
        const evt = JSON.parse(line.slice(5));
        if (evt.userMessageId) {
          // The row was drawn optimistically; now it has an id it can be edited.
          const mine = [...thread.querySelectorAll(".msg.mine")].pop();
          if (mine && !mine.dataset.id) {
            mine.dataset.id = evt.userMessageId;
            mine.querySelector(".plate").insertAdjacentHTML("beforeend", tools());
          }
        } else if (evt.speaker) {
          // The bubble is drawn before anyone knows whose turn it is, and used
          // to fall back to the chat's founder — in a group that left the wrong
          // face and name above the text for the whole stream.
          setSpeaker(target, evt.speaker.avatar, evt.speaker.name || S.charName);
        } else if (evt.reasoning) {
          think += evt.reasoning;
          let d = target.querySelector(".think");
          if (!d) {
            target.querySelector(".plate").insertAdjacentHTML(
              "beforeend",
              `<details class="think" open><summary>Thinking…</summary><div class="thinkbody"></div></details>`,
            );
            d = target.querySelector(".think");
            target.querySelector(".plate").appendChild(body.parentElement === target.querySelector(".plate") ? body : body);
          }
          d.querySelector(".thinkbody").textContent = think;
          stick();
        } else if (evt.delta) {
          queued += evt.delta;
          if (!frame) frame = requestAnimationFrame(pump);
        } else if (evt.notice) {
          // Asked again (it thought through the whole reply and wrote nothing): said, and the thinking shown starts
          // over, as the saved reply will only have the second.
          toast(evt.notice);
          think = "";
          const d = target.querySelector(".think .thinkbody");
          if (d) d.textContent = "";
        } else if (evt.warning) {
          // Cut off partway, and kept: the reply is saved as far as it got, and the done frame follows.
          toast(evt.warning);
        } else if (evt.error) {
          flush();
          abandon();
          fail(evt.error);
        } else if (evt.stopped) {
          flush();
          // Stopped before a single token arrived, so there is nothing to keep.
          if (!text) abandon();
        } else if (evt.done) {
          flush();
          clearInterval(tick);
          /*
           * The reply as the server settled it, not as the model wrote it.
           *
           * Everything in double brackets is resolved once the stream ends —
           * dice rolled, checks made against the sheet, anyone the narrator
           * introduced given a card. Without this the screen keeps the
           * request while the database keeps the answer, and you only see the
           * die by reloading the page.
           */
          if (typeof evt.text === "string" && evt.impersonated === undefined) {
            existingText = "";
            text = evt.text;
            // The reply may have moved the chat's variables, which a macro-using display script reads (D-0057).
            if (spellEnv) await refreshSpellMacros();
            paint();
            if (document.body.dataset.mode === "tabletop") {
              refreshWorld();
              // A hit that landed on you came off your sheet server-side; the
              // ring in the sidebar has to agree or you are reading two
              // different accounts of the same hit point.
              refreshSheet();
            }
            /*
             * And the die, if the narrator threw one.
             *
             * A roll it called for itself used to arrive as a finished
             * sentence with nothing happening, while pressing the die button
             * beside it threw one you could watch — the same roll off the same
             * server, told two different ways depending on who asked. The last
             * one, because a narrator that rolls initiative and then an attack
             * has ended on the attack.
             */
            if (Array.isArray(evt.thrown) && evt.thrown.length) {
              showDie(evt.thrown[evt.thrown.length - 1]);
            }
          }
          // Story World, now, for what the narrator marked — and again once
          // the Steward has had time to read the reply in the background.
          if (typeof paintWorldLine === "function") {
            paintWorldLine();
            setTimeout(paintWorldLine, 8000);
          }
          // The world offstage takes its turn after the reply, in the background: look for what came of it.
          watchNews();
          // Display regex scripts run once, here, rather than on every delta:
          // a pack like DEUS EX MACHINA has fifty of them and re-running the
          // lot per token would make a long reply crawl. Nothing they produce
          // is meaningful mid-sentence anyway.
          if (regexScripts.length && text) {
            body.innerHTML = renderBody(existingText + text, mode === "impersonate" ? 1 : 2, 0);
          }
          const meta = target.querySelector(".meta-line");
          if (meta) meta.innerHTML = metaLine({ created_at: Date.now() }) +
            statsLine({ tokens: evt.tokens, ms: evt.ms, wait: evt.wait, read: evt.read });
          const th = target.querySelector(".think");
          if (th) {
            th.open = false;
            th.querySelector("summary").textContent =
              `Thought${evt.ms ? ` for ${(evt.ms / 1000).toFixed(0)}s` : ""}`;
          }
          if (evt.impersonated !== undefined) {
            // Impersonation is a draft, not a saved turn — hand it to the box.
            target.remove();
            $("#input").value = evt.impersonated.trim();
            $("#input").dispatchEvent(new Event("input"));
            $("#input").focus();
          } else {
            target.dataset.id = evt.id;
            target.dataset.raw = existingText + text;
            // In a group the reply may not be from whoever the bubble was
            // optimistically drawn for — nextSpeaker() is decided server-side,
            // after the bubble already exists. Rebuild the face and name from
            // what the server settled on rather than patching pieces of it:
            // two characters can share a name (this cast has plenty that do),
            // so comparing names to decide "did the speaker change" is not
            // reliable — always resync instead. `medallion()` is the same
            // markup a fresh page load produces, so there is nothing to drift.
            if (evt.name) setSpeaker(target, evt.avatar, evt.name);
            // And whose voice reads it aloud: the bubble was drawn before the server chose who answers, so it had the
            // chat's first character's voice, and every new reply in a group was read in it until the page reloaded.
            if (isTellerTurn({ role: "assistant", character_id: evt.character_id, name: evt.name })) { target.dataset.voiceOf = ""; target.dataset.teller = "1"; }
            else if (evt.character_id || evt.name) { target.dataset.voiceOf = evt.character_id || S.cast.find((c) => c.name === evt.name)?.id || target.dataset.voiceOf; delete target.dataset.teller; }
            const bar = target.querySelector(".swipes");
            if (bar && evt.swipes) {
              bar.dataset.count = evt.swipes;
              bar.dataset.i = evt.index;
              bar.querySelector(".sn").textContent = `${evt.index + 1} / ${evt.swipes}`;
              bar.querySelector('[data-swipe="-1"]').disabled = evt.index === 0;
              capSwipes(bar);
            }
            if (!target.querySelector(".tools"))
              target.querySelector(".plate").insertAdjacentHTML("beforeend", tools());
          }
        }
      }
    }
  } catch (e) {
    if (e.name !== "AbortError") {
      // A reply interrupted because the app went to the background is not a
      // failure and must not be reported as one: the server is still writing
      // it and will save it. Collect it on the way back in instead.
      if (leftDuringRun) {
        abandon();
        interrupted = chatId;
      } else {
        abandon();
        fail("Lost the connection to the server.");
      }
    } else {
      flush();
      // The fallback path: the server was never told, so keep what is on screen.
      if (text) target.dataset.raw = existingText + text;
    }
  } finally {
    flush();
    clearInterval(tick);
    body.classList.remove("cursor");
    // Off last, so the final paint is the one the dice land on.
    body.classList.remove("writing");
    done();
  }
}

/*
 * Leaving the app mid-reply.
 *
 * Android drops the socket the moment Hearth stops being the foreground app,
 * which used to end the turn. The server now runs it to the end and saves it
 * either way (see /chats/:id/generate), so what is left for the page is to
 * notice it was away, wait for the reply to land if it has not yet, and go and
 * fetch what it missed.
 */
let leftDuringRun = false;
let interrupted = null;

addEventListener("visibilitychange", async () => {
  if (document.hidden) {
    if (S.busy) leftDuringRun = true;
    return;
  }
  const chatId = interrupted;
  interrupted = null;
  leftDuringRun = false;
  if (!chatId || chatId !== S.chatId) return;

  // The reply may still be being written. Wait for it rather than reloading
  // into a thread that is missing its last line.
  for (let i = 0; i < 400; i++) {
    let still = false;
    try {
      still = (await api(`/chats/${chatId}/running`))?.running === true;
    } catch { break; }
    if (!still) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (chatId === S.chatId) openChat(chatId);
});

function done() {
  if (!$("#guideRow").hidden) syncGuideActions();
  S.busy = false;
  S.generating = null;
  S.abort = null;
  $("#sendBtn").disabled = false;
  $("#stopBtn").hidden = true;
  stick();
  // A chat only ever gets longer, so this is the moment to look: the turn
  // that crossed the line is the turn you would want to be told about.
  paintCarry();
}

/**
 * An error, in the thread.
 *
 * It used to sit there until the page was reloaded, so a run of failures
 * stacked up between the messages and stayed there for the rest of the
 * session. Now: tap it to be rid of it, or leave it and it goes on its own.
 * Long enough to read a provider's error message, not long enough to become
 * furniture.
 */
$("#reloadBtn").onclick = () => location.reload();

// Anywhere on it closes it — a picture on screen has one obvious gesture, and
// hunting for a small × in the corner of a dark image is not it.
$("#faceDialog").onclick = () => $("#faceDialog").close();
$("#faceDialog").addEventListener("close", () => { $("#faceImage").src = ""; });

function fail(msg) {
  const n = document.createElement("div");
  n.className = "notice";
  n.textContent = msg;
  n.title = "Tap to dismiss";

  const dismiss = () => {
    clearTimeout(timer);
    n.classList.add("going");
    // Let the fade finish before the node goes, but never leave it behind if
    // the transition never fires (a hidden tab, reduced motion).
    setTimeout(() => n.remove(), 400);
  };
  n.onclick = dismiss;
  const timer = setTimeout(dismiss, 12000);

  $("#thread").appendChild(n);
  stick(true);
}

async function rollFor(notation) {
  try {
    const result = await api("/dice", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ notation, chat: S.chatId }),
    });
    // Thrown where you can watch it, the same as at the table. Story mode was
    // the only place a roll arrived as a line of text with nothing happening.
    await showDie(result);
    return `[[${result.text}]]`;
  } catch (err) {
    fail(err?.message ?? "That is not dice.");
    return null;
  }
}

/**
 * The die, thrown where you can watch it.
 *
 * The number is scrambled through the tumble and settled at the end, so the
 * result arrives when the die stops rather than being printed on it from the
 * start — which is the whole difference between a die landing and a label
 * appearing. The working is shown underneath for the same reason the notation
 * is never hidden anywhere else in Hearth: a roll you cannot check is a roll
 * somebody could have made up.
 *
 * Resolves when the die has landed, so the caller can put the result into the
 * conversation while the stage is still up.
 */
function showDie(result) {
  const stage = $("#dieStage");
  const num = stage.querySelector(".dienum");
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  stage.hidden = false;
  stage.classList.remove("going", "landed");
  stage.classList.add("rolling");
  stage.querySelector(".dielabel").textContent = result.label ?? "Roll";

  // A modifier of zero is not worth a column; the die always is, even when it
  // is the only thing that happened. The die is whatever came first, which is
  // the d20 at the table and "2d6" in a story chat — it used to be spelled
  // "d20", so a story roll got a + in front of its dice.
  const parts = (result.parts ?? []).filter((p, i) => i === 0 || p.value !== 0);
  stage.querySelector(".diebreak").innerHTML =
    parts.map((p, i) => {
      // Label then number, so it reads "d20 16" rather than "16 d20".
      const sign = i === 0 || p.value < 0 ? "" : "+";
      return `<span>${esc(p.label)} <b>${esc(sign + String(p.value))}</b></span>`;
    }).join(`<span class="diesep">·</span>`) +
    `<span class="diesep">=</span><span class="dietot">${esc(String(result.total))}</span>`;

  const dismiss = () => {
    stage.classList.add("going");
    setTimeout(() => { stage.hidden = true; stage.classList.remove("going", "rolling", "landed"); }, 360);
  };
  stage.onclick = dismiss;

  return new Promise((resolve) => {
    const land = () => {
      num.textContent = String(result.die ?? result.total);
      stage.classList.remove("rolling");
      stage.classList.add("landed");
      // Long enough to read the working, short enough not to be in the way.
      setTimeout(dismiss, 2600);
      resolve();
    };

    if (calm) { land(); return; }

    // Faces flicking past while it tumbles. Stopped by the same timer that
    // lands it, so there is no way for the scramble to outlive the throw.
    // Bounded by what was actually thrown, so a d6 does not flicker through
    // seventeen on its way down.
    const lo = result.faces?.min ?? 1;
    const hi = result.faces?.max ?? 20;
    const spin = setInterval(() => {
      num.textContent = String(lo + Math.floor(Math.random() * (hi - lo + 1)));
    }, 60);
    setTimeout(() => { clearInterval(spin); land(); }, 950);
  });
}

$("#diceBtn").onclick = async () => {
  // A guest rolls on the table's dice, and everybody watches it land.
  if (GUEST.on) {
    const notation = await askFor("Roll what?", recall("hearth.lastRoll") || "1d20");
    if (!notation?.trim()) return;
    try { localStorage.setItem("hearth.lastRoll", notation.trim()); } catch {}
    return guestRoll(notation.trim());
  }
  /*
   * At a table, the dice are already chosen.
   *
   * The narrator has just told you what is at stake and you would pick up the
   * d20 without being told which one — so tabletop mode reads the moment and
   * throws it, rather than asking you to translate the last paragraph into
   * "1d20+3". A story chat has no situation to read, so there it still asks.
   */
  if (document.body.dataset.mode === "tabletop" && S.chatId) {
    let result;
    try {
      result = await api(`/chats/${S.chatId}/roll`, { method: "POST" });
    } catch (err) {
      fail(err?.message ?? "Could not roll.");
      return;
    }
    await showDie(result);
    run("reply", `[[${result.text}]]`);
    return;
  }

  // The last thing rolled is the likely next thing rolled, so it is offered
  // back rather than making you retype it every time.
  const notation = await askFor("Roll what?", recall("hearth.lastRoll") || "1d20");
  if (!notation?.trim()) return;
  try { localStorage.setItem("hearth.lastRoll", notation.trim()); } catch {}
  const line = await rollFor(notation.trim());
  if (line) run("reply", line);
};

function send() {
  const input = $("#input");
  /*
   * A guest's turn goes to the table instead.
   *
   * Everything below this point talks to routes a guest cannot reach — the
   * generation stream, the chat's own message list, the swipe machinery — so
   * the fork is here at the top rather than threaded through all of it.
   */
  if (GUEST.on) {
    const text = extTransform("send:before", input.value.trim());
    if (!text) return;
    input.value = "";
    input.style.height = "auto";
    guestSay(text);
    return;
  }
  // Extensions see what was typed before it becomes a turn, so a slash command
  // or a bit of shorthand can be expanded into what actually gets sent.
  const content = extTransform("send:before", input.value.trim());

  /*
   * `/roll 2d6` is a turn like any other.
   *
   * The result becomes the message, so it is in the history the model reads
   * rather than a decoration beside it — a roll nobody at the table can see is
   * not a roll. The server does the rolling; see POST /dice.
   */
  const asked = content.match(/^\/(?:roll|r)\s+(.+)$/i);
  if (asked) {
    input.value = "";
    input.style.height = "auto";
    rollFor(asked[1].trim()).then((line) => { if (line) run("reply", line); });
    return;
  }

  input.value = "";
  input.style.height = "auto";

  // Nothing typed: stay quiet and let the scene move on by itself.
  if (!content) {
    const all = [...$("#thread").querySelectorAll(".msg")];
    const last = all[all.length - 1];
    if (last && !last.classList.contains("mine")) return run("silent");
  }
  run("reply", content);
}

const guideText = () => ($("#guideRow").hidden ? "" : $("#guide").value.trim());

$("#guideBtn").onclick = () => {
  const row = $("#guideRow");
  row.hidden = !row.hidden;
  $("#guideBtn").classList.toggle("on", !row.hidden);
  if (!row.hidden) { syncGuideActions(); $("#guide").focus(); }
};
const closeSteer = () => {
  $("#guide").value = "";
  $("#guideRow").hidden = true;
  $("#guideBtn").classList.remove("on");
};
$("#guide").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); send(); }
  if (e.key === "Escape") { e.preventDefault(); closeSteer(); }
});

// The same direction can be applied three ways, so name all three rather than
// leaving people to guess that a guide also covers swiping. Sending is not one
// of them: the arrow on the writing line already sends, and two send buttons
// on one composer is one too many whichever one you meant.
$("#guideCont").onclick = () => run("continue");
$("#guideSwipe").onclick = () => run("swipe");
$("#guideImper").onclick = () => run("impersonate");

/** Only offer what the thread can actually do right now. */
function syncGuideActions() {
  const all = [...$("#thread").querySelectorAll(".msg")];
  const last = all[all.length - 1];
  const canFollow = !!last && !last.classList.contains("mine");
  $("#guideCont").disabled = !canFollow;
  $("#guideSwipe").disabled = !canFollow;
  $("#guideImper").disabled = false;   // writing your turn is always available
  // Nothing to tidy in an empty chat, and the greeting is not deletable on
  // its own — so an empty thread leaves this off rather than opening a
  // selection mode with nothing in it.
  const pick = $("#guidePick");
  if (pick) pick.disabled = all.length === 0;
}

/**
 * Stopping has to reach the server, not just this fetch. Dropping the
 * connection alone left the provider streaming — the completion was paid for in
 * full and the finished reply was saved anyway. The server keeps whatever
 * arrived before the stop and still sends `done`, so the thread stays honest.
 */
// The plus opens the tray. The writing line is on its own until you ask, and
// what it opens is a card joined to the top of the box rather than a row
// wedged inside it.
$("#plusBtn").onclick = () => {
  const c = $("#composer");
  const open = c.dataset.guided !== "true";
  c.dataset.guided = open ? "true" : "false";
  $("#plusBtn").setAttribute("aria-expanded", open ? "true" : "false");
  if (open) syncGuideActions();
};

$("#stopBtn").onclick = async () => {
  const btn = $("#stopBtn");
  btn.disabled = true;
  const r = S.generating ? await api(`/chats/${S.generating}/stop`, { method: "POST" }) : { error: true };
  // If the server could not be told, at least stop listening.
  if (r?.error) S.abort?.abort();
};

// ---- message tools ------------------------------------------------------

$("#thread").addEventListener("click", async (e) => {
  const msg = e.target.closest(".msg");
  if (!msg) return;

  /**
   * A portrait, opened. In banner mode the art is the size of a thumbnail and
   * in portrait mode a coin, and there is nowhere else in Hearth that shows a
   * character's picture large — which is a shame, because it is usually the
   * best thing about the card.
   */
  // In Hearthside and Banner the portrait is the status button, and only that.
  const inlaid = e.target.closest(".inlay");
  if (inlaid) {
    e.preventDefault();
    if (typeof openStatus === "function") openStatus(msg, inlaid);
    return;
  }

  const face = e.target.closest(".who .medallion");
  if (face && !face.classList.contains("blank")) {
    const url = (face.style.backgroundImage.match(/url\(["']?(.*?)["']?\)/) ?? [])[1];
    if (url) {
      $("#faceImage").src = url;
      $("#faceName").textContent = msg.querySelector(".platename")?.textContent ?? "";
      $("#faceDialog").showModal();
      return;
    }
  }

  const sw = e.target.closest("[data-swipe]");
  if (sw) {
    const bar = msg.querySelector(".swipes");
    const count = +bar.dataset.count;
    const next = +bar.dataset.i + +sw.dataset.swipe;
    if (next < 0) return;
    // Walking past the last alternate asks for a fresh one.
    if (next >= count) return run("swipe");
    const r = await api(`/messages/${msg.dataset.id}/swipe`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ index: next }),
    });
    if (r.content !== undefined) {
      msg.dataset.raw = r.content;
      msg.querySelector(".body").innerHTML = prose(r.content);
      bar.dataset.i = next;
      bar.querySelector(".sn").textContent = `${next + 1} / ${count}`;
      bar.querySelector('[data-swipe="-1"]').disabled = next === 0;
      capSwipes(bar);
    }
    return;
  }

  if (e.target.closest("[data-say]")) {
    window.hearthReadAloud?.(e.target.closest("[data-say]"), msg.dataset.raw || "", msg.dataset.voiceOf || "", msg.classList.contains("mine"), msg.dataset.id || "", msg.dataset.teller === "1");
    return;
  }

  if (e.target.closest("[data-copy]")) {
    const btn = e.target.closest("[data-copy]");
    if (!(await copyText(msg.dataset.raw || ""))) { toast("Could not copy that here."); return; }
    btn.innerHTML = ICON.tick;
    btn.classList.add("done");
    setTimeout(() => { btn.innerHTML = ICON.copy; btn.classList.remove("done"); }, 1400);
    return;
  }

  if (e.target.closest("[data-branch]")) {
    const r = await api(`/messages/${msg.dataset.id}/branch`, { method: "POST" });
    if (r.id) { await refreshChats(); await refreshCast(); openChat(r.id); }
    return;
  }

  if (e.target.closest("[data-del]")) {
    await api("/messages/" + msg.dataset.id, { method: "DELETE" });
    msg.remove();
    return;
  }

  if (e.target.closest("[data-edit]")) {
    const body = msg.querySelector(".body");
    const btn = e.target.closest("[data-edit]");
    if (body.isContentEditable) {
      const text = body.innerText;
      body.contentEditable = "false";
      body.innerHTML = prose(text);
      msg.dataset.raw = text;
      btn.innerHTML = ICON.edit;
      btn.classList.remove("done");
      await api("/messages/" + msg.dataset.id, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ content: text }),
      });
    } else {
      body.textContent = msg.dataset.raw;
      body.contentEditable = "true";
      body.focus();
      btn.innerHTML = ICON.tick;
      btn.classList.add("done");
    }
  }
});

// ---- chat options -------------------------------------------------------

let chatMeta = null;

const openSheet = () => {
  $("#chatSheet").hidden = false;
  // Offered only to a branch still writing its notes into somebody else's book.
  $("#ownNotesRow").hidden = true;
  const id = S.chatId;
  if (id && !GUEST.on) api(`/chats/${id}/own-notes`).then((r) => {
    if (S.chatId === id) $("#ownNotesRow").hidden = !r?.shared;
  }).catch(() => {});
};
const closeSheet = () => { $("#chatSheet").hidden = true; };

$("#chatMenuBtn").onclick = openSheet;
$("#chatSheet").onclick = (e) => { if (e.target.id === "chatSheet") closeSheet(); };

/*
 * The chat menu's actions, wherever they are pressed from.
 *
 * Two of them — skipping ahead and throwing in a twist — moved into the tray
 * above the writing line, because they are things you do to the story while
 * writing rather than settings you go and find. They are the same actions, so
 * they go through the same dispatcher rather than a copy of it; a second copy
 * is how the menu and the tray end up meaning slightly different things.
 *
 * Three others left the menu entirely: regenerate, impersonate and continue
 * were already discs in that tray, and a menu row that duplicates a button
 * eight pixels away is a menu row that makes the app look bigger than it is.
 */
document.addEventListener("click", async (e) => {
  const row = e.target.closest?.("[data-act]");
  if (!row) return;
  if (!row.closest("#chatSheet") && !row.closest(".hc-guided")) return;
  closeSheet();

  switch (row.dataset.act) {
    case "rolls":
      openRollLog();
      break;
    case "campaign":
      // Straight into the storybook with whatever this game already is, since
      // wanting to change it and wanting to see the three again are different
      // errands and this row is the first one.
      openStorybook(chatMeta, campaignOf(chatMeta));
      break;
    case "note":
      $("#n_text").value = chatMeta?.author_note ?? "";
      $("#n_depth").value = chatMeta?.note_depth ?? 2;
      api("/settings").then((st) => {
        $("#default_author_note").value = st.default_author_note ?? "";
        $("#use_default_note").checked = st.use_default_note !== "0";
      });
      $("#noteDialog").showModal();
      break;

    case "tree":
      showTree();
      break;

    case "ownnotes": {
      const r = await api(`/chats/${S.chatId}/own-notes`, { method: "POST" });
      if (r?.error) toast(r.error);
      else toast("This branch keeps its own notes now — a copy, marked BRANCH.");
      break;
    }

    case "cast": openRoom(); break;
    case "files": openFiles(); break;
    case "carry": if (await confirmCarry()) carryOn($("#filesCarry")); break;
    case "inspect": openInspect(); break;
    case "scene": openScene(); break;

    case "timeskip":
      run("reply", "", "Move the scene forward in time. Open on a later moment — " +
        "later that day, the next morning, a week on, whatever the story wants. " +
        "Begin the reply by saying how much time has passed, in so many words, as its very first " +
        "phrase (\"Three days later,\" or \"The next morning,\"), then continue.");
      break;

    case "twist":
      run("reply", "", "Introduce an unexpected complication that changes the situation. " +
        "It must be earned by what has already happened rather than arriving from nowhere, " +
        "and it should make things harder, not easier.");
      break;

    case "new":
      if (chatMeta?.character_id) startChat(chatMeta.character_id);
      break;

    case "close":
      showSplash();
      break;

    case "select": setMsgSelect(true); break;
    case "regen":  run("swipe"); break;
    case "imper":  run("impersonate"); break;
    case "cont":   run("continue"); break;
  }
});

$("#noteForm").addEventListener("submit", async (e) => {
  if (e.submitter?.value !== "save") return;
  const body = { author_note: $("#n_text").value, note_depth: $("#n_depth").value };
  await api("/chats/" + S.chatId, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  await api("/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      default_author_note: $("#default_author_note").value,
      use_default_note: $("#use_default_note").checked ? "1" : "0",
    }),
  });
  Object.assign(chatMeta, body);
  toast($("#n_text").value.trim() ? "Note saved." : "Note cleared.");
});

// ---- lorebooks -----------------------------------------------------------

let books = [];
let editingBook = null;

const POSITIONS = [
  ["before_char", "Before the character"],
  ["after_char", "After the character"],
  ["at_depth", "In the conversation"],
];
const LOGICS = [
  ["and_any", "and any of"], ["and_all", "and all of"],
  ["not_any", "and none of"], ["not_all", "and not all of"],
];

const linked = (b, scope, target) =>
  b.links.some((l) => l.scope === scope && (l.target_id ?? "") === (target ?? ""));

async function refreshLore() {
  const r = await api("/lorebooks");
  if (!Array.isArray(r)) return;
  books = r;
  renderLoreList();
  // The other shelf in the same case, kept in step with whichever chat is open.
  if (shelfWing === "apocrypha") refreshApocrypha();
}

/** Drawn separately, because which scope buttons exist depends on whether a
    chat is open — and that changes without the books themselves changing. */
/* ---- the shelf --------------------------------------------------------------
   The same books as the list below, standing up.

   Which is not only for the pleasure of it: a lorebook is a thing you go
   looking for by half-remembering it, and a row of identical text rows is the
   worst possible shape for that. A spine has a colour, a width and a height,
   all of them derived from the name, so the same book looks the same every
   time and your eye learns it. The list is still there for the wiring — what a
   book is linked to is a fact about a row, not about an object. */

/** A number from a name. The same name always gives the same book. */
function spineSeed(name) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/* Bindings rather than arbitrary hues: six leathers that sit with the gold
   instead of arguing with it. */
const LEATHERS = ["#7a3a30", "#3d5644", "#37456a", "#8a6234", "#5b3757", "#4a4c42"];

function shelfBook(b) {
  const seed = spineSeed(b.name);
  // Books are not uniform, and a shelf of identical spines is a bar chart.
  const w = 30 + (seed % 5) * 5;
  const h = 132 + ((seed >> 3) % 6) * 9;
  const leather = LEATHERS[(seed >> 7) % LEATHERS.length];
  const on = b.entries.filter((e) => e.enabled).length;
  // In play here, by any of the three routes — the one fact worth seeing from
  // across the room, so it gets a ribbon rather than a word.
  const inPlay = linked(b, "global", null) ||
    (chatMeta && (linked(b, "character", chatMeta.character_id) || linked(b, "chat", chatMeta.id)));
  return `<div role="button" tabindex="0" class="spine${inPlay ? " inplay" : ""}" data-book="${b.id}"
      style="--w:${w}px;--h:${h}px;--leather:${leather}"
      title="${esc(b.name)} — ${on} of ${b.entries.length} entries in use">
      <span class="band"></span>
      <span class="spinetitle">${esc(b.name)}</span>
      <span class="band"></span>
      <span class="spinecount">${b.entries.length}</span>
      <input type="checkbox" class="pick" data-id="${b.id}" aria-label="Select ${esc(b.name)}">
    </div>`;
}

/** Which book is pulled off the shelf, if any. */
let pulledBook = null;

function renderShelf(shown) {
  const shelf = $("#loreShelf");
  if (!shelf) return;
  shelf.hidden = loreAsList;
  $("#loreDetail").hidden = loreAsList || !pulledBook;
  if (loreAsList) return;

  shelf.innerHTML = shown.length
    ? shown.map(shelfBook).join("")
    : `<p class="hint">${books.length ? "Nothing on the shelf matches that." : "The shelf is empty."}</p>`;

  for (const s of shelf.querySelectorAll("[data-book]")) {
    s.classList.toggle("pulled", s.dataset.book === pulledBook);
    // Enter and space on a div that behaves like a button.
    s.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); s.click(); }
    };
    s.onclick = () => {
      // While picking, the whole shelf is a set of checkboxes; the capture
      // handler in makeSelectable has already dealt with the click.
      if (loreSelection?.isOn()) return;
      // Pulling one out shows what it is and what it is wired to. Pressing it
      // again puts it back — the shelf is the browsing view, and a detail card
      // that will not go away is a panel, not a book.
      pulledBook = pulledBook === s.dataset.book ? null : s.dataset.book;
      renderLoreList();
    };
  }
  renderPulled();
  loreSelection?.repaint();
}

/**
 * The book you took down, opened flat.
 *
 * Everything a lorebook row has ever had — what it is linked to, and the three
 * things you can do with it — lives here. The shelf on its own was a picture:
 * it looked lovely and hid every control behind a view toggle, which is a
 * straight downgrade dressed up as a feature.
 */
function renderPulled() {
  const box = $("#loreDetail");
  if (!box) return;
  const b = books.find((x) => x.id === pulledBook);
  if (!b) { box.hidden = true; return; }

  const on = b.entries.filter((e) => e.enabled).length;
  box.hidden = false;
  box.innerHTML =
    `<div class="pulledhead">` +
    `<span class="pulledname">${esc(b.name)}</span>` +
    `<span class="pulledcount">${on} of ${b.entries.length} in use</span>` +
    `</div>` +
    `<div class="pulledwire">` +
    `<span class="pulledlabel">Used in</span>` +
    `<span class="scopes-inline">${scopeButtons(b)}</span>` +
    `</div>` +
    `<div class="pulledacts">` +
    `<button class="ghost" data-edit>Open and edit</button>` +
    (S.chatId
      ? (chatMeta?.auto_lore_book_id === b.id
          ? `<button class="ghost" disabled>This chat's notes go here</button>`
          : `<button class="ghost" data-notes>Take this chat's notes here</button>`)
      : "") +
    `<button class="ghost" data-export>Export</button>` +
    `<button class="ghost danger" data-del>Delete</button>` +
    `</div>`;
  box.onclick = async (e) => {
    if (e.target.closest("[data-notes]")) {
      await sendNotesTo(b.id);
      return renderPulled();
    }
    loreRowClick(e, b);
  };
}

let loreSelection = null;
let loreAsList = false;
try { loreAsList = localStorage.getItem("hearth.loreList") === "1"; } catch {}

function setLoreView(asList) {
  loreAsList = asList;
  try { localStorage.setItem("hearth.loreList", asList ? "1" : "0"); } catch {}
  const b = $("#loreView");
  if (b) {
    b.title = asList ? "Stand them on a shelf" : "Show them as a list";
    b.setAttribute("aria-label", b.title);
    b.classList.toggle("on", asList);
  }
  renderLoreList();
}

/*
 * What a book is wired to, and what you can do with it.
 *
 * Shared by the shelf's detail card and the list row rather than written
 * twice, because they are the same three questions asked in two places and
 * two copies would answer them differently by Christmas.
 */
const SCOPE_ICON = {
  global: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.4 2.3 3.6 5.2 3.6 8.5S14.4 18.2 12 20.5c-2.4-2.3-3.6-5.2-3.6-8.5S9.6 5.8 12 3.5z"/></svg>`,
  character: `<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c0-3.7 3.1-6 7-6s7 2.3 7 6"/></svg>`,
  chat: `<svg viewBox="0 0 24 24"><path d="M20 14.5a2 2 0 0 1-2 2H9l-4 3.5v-3.5H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z"/></svg>`,
};

function scopeButtons(b) {
  const one = (kind, target, title) =>
    `<button class="scopebtn${linked(b, kind, target) ? " on" : ""}" ` +
    `data-scope="${kind}" data-target="${target ?? ""}" title="${title}" ` +
    `aria-label="${title}">${SCOPE_ICON[kind]}</button>`;
  return one("global", null, "Use in every chat") +
    (chatMeta ? one("character", chatMeta.character_id, `Use with ${chatMeta.character_name}`) : "") +
    (chatMeta ? one("chat", chatMeta.id, "Use in this chat only") : "");
}

async function loreRowClick(e, b) {
  const sc = e.target.closest("[data-scope]");
  if (sc) {
    // Attach or detach right here — no need to open anything.
    const on = !sc.classList.contains("on");
    sc.classList.toggle("on", on);
    await api(`/lorebooks/${b.id}/link`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ scope: sc.dataset.scope, target_id: sc.dataset.target || null, on }),
    });
    await refreshLore();
    return;
  }
  if (e.target.closest("[data-export]")) {
    window.location.href = `/api/lorebooks/${b.id}/export`;
    return;
  }
  if (e.target.closest("[data-del]")) {
    if (!(await ask(`Delete the lorebook "${b.name}"?`))) return;
    const r = await api("/lorebooks/" + b.id, { method: "DELETE" });
    if (pulledBook === b.id) pulledBook = null;
    await refreshLore();
    return offerUndo(r, "lorebook");
  }
  if (e.target.closest("[data-edit]")) openBook(b);
}

function renderLoreList() {
  const list = $("#loreList");
  const q = ($("#loreSearch")?.value ?? "").trim().toLowerCase();
  const shown = q
    ? books.filter((b) => b.name.toLowerCase().includes(q) ||
        b.entries.some((e) => (e.comment || "").toLowerCase().includes(q) ||
          e.keys.some((k) => k.toLowerCase().includes(q))))
    : books;

  renderShelf(shown);
  list.hidden = !loreAsList;

  list.innerHTML = books.length
    ? (shown.length ? "" : `<p class="listempty">No lorebook matches “${esc(q)}”.</p>`)
    : `<p class="hint">No lorebooks yet.</p>`;
  if (!loreAsList) return;

  shown.forEach((b) => {
    const on = b.entries.filter((e) => e.enabled).length;
    const row = document.createElement("div");
    row.className = "item lorerow";
    row.innerHTML =
      `<span class="meta"><span class="t">${esc(b.name)}</span>` +
      `<span class="s" title="${on} of ${b.entries.length} entries enabled">${on}/${b.entries.length}</span></span>` +
      `<span class="scopes-inline">${scopeButtons(b)}</span>` +
      `<span class="rowtools">` +
      `<button data-edit title="Edit">${ICON.edit}</button>` +
      `<button data-export title="Export">${ICON.down}</button>` +
      `<button data-del title="Delete">${ICON.del}</button></span>`;

    row.onclick = (e) => loreRowClick(e, b);
    list.appendChild(rowShell(b.id, row));
  });

  renderActiveLore();
}

/** What would fire right now, so keywords can be debugged against a real chat. */
async function renderActiveLore() {
  const box = $("#loreActive");
  if (!S.chatId) { box.innerHTML = ""; return; }
  const active = await api(`/chats/${S.chatId}/lore`);
  if (!Array.isArray(active)) { box.innerHTML = ""; return; }
  box.innerHTML = active.length
    ? `<div class="activehead">Firing in this chat</div>` +
      active.map((a) =>
        `<span class="lorechip" title="${esc(a.keys.join(", ")) || "always on"}">` +
        `<em>${a.via === "constant" ? "always" : a.via}</em> ${esc(a.comment || a.keys[0] || "entry")}</span>`
      ).join("")
    : `<div class="activehead dim">Nothing firing in this chat yet</div>`;
}

function openBook(b) {
  editingBook = JSON.parse(JSON.stringify(b));
  $("#b_name").value = b.name;
  $("#b_search").value = "";
  renderEntries();
  $("#bookDialog").showModal();
}

/**
 * When an entry was saved or last changed — or, for one from before entries were dated, made, which Hearth's
 * own ids record ("e" and the time in base 36 for a note, "new" and the time for one added here). 0 if unknown.
 */
function entryWhen(e) {
  const stamped = Math.max(e.changed_at || 0, e.added_at || 0);
  if (stamped) return stamped;
  const id = String(e.id ?? "");
  const t = /^e[0-9a-z]{8}/.test(id) ? parseInt(id.slice(1, 9), 36) : /^new\d{13}/.test(id) ? Number(id.slice(3, 16)) : 0;
  return t > Date.UTC(2020, 0, 1) && t < Date.now() + 86400000 ? t : 0;
}

function entryAge(e) {
  const t = entryWhen(e);
  if (!t) return { text: "undated", title: "Imported, and not changed here since — no date" };
  const m = Math.round((Date.now() - t) / 60000);
  const text = m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 60 * 24 * 60 ? `${Math.round(m / 1440)} d ago` : new Date(t).toLocaleDateString();
  const how = e.changed_at && e.added_at && e.changed_at > e.added_at ? "changed" : "added";
  return { text: `${how} ${text}`, title: new Date(t).toLocaleString() };
}

function renderEntries() {
  const q = $("#b_search").value.trim().toLowerCase();
  const box = $("#b_entries");
  box.innerHTML = "";

  // Recaps first, newest first — only the newest is where the story stands now — then the entries, in the
  // book's own order.
  const all = editingBook.entries.map((e, i) => [e, i]);
  const recaps = all.filter(([e]) => e.recap).sort(([a], [b]) => entryWhen(b) - entryWhen(a));
  const facts = all.filter(([e]) => !e.recap);
  // The one that is read: the newest that is in use and says something — as the server chooses it.
  const newest = recaps.find(([e]) => e.enabled && String(e.content ?? "").trim())?.[1];
  const SCROLL = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8"/><path d="M7 4a2 2 0 0 0-2 2v1h4V6a2 2 0 0 0-2-2z"/><path d="M8 20a2 2 0 0 1-2-2V7M10 9h6M10 12h6M10 15h4"/></svg>`;
  const SPARK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z"/></svg>`;
  const heading = (icon, text, hint) => {
    const h = document.createElement("div");
    h.className = "ebookhead";
    h.innerHTML = `<div class="ebh-rule"><span class="ebh-icon">${icon}</span><span class="ebh-title">${text}</span><span class="ebh-icon">${icon}</span></div><p class="ebh-hint">${hint}</p>`;
    box.appendChild(h);
  };
  $("#b_count").textContent = [recaps.length && `${recaps.length} recap${recaps.length === 1 ? "" : "s"}`,
    `${facts.length} entr${facts.length === 1 ? "y" : "ies"}`].filter(Boolean).join(" · ");

  if (recaps.length) heading(SCROLL, "Recaps", "Where the story stands. Only the newest one is read — by the narrator and by everyone offstage.");
  if (recaps.length && facts.length) recaps.push(["entries"]);
  [...recaps, ...facts].forEach(([e, i]) => {
    if (e === "entries") { heading(SPARK, "Entries", "Facts about people, places and things. Each comes in when the story names one of its keywords."); return; }
    const hay = `${e.comment} ${e.keys.join(" ")} ${e.content}`.toLowerCase();
    if (q && !hay.includes(q)) return;
    const age = entryAge(e);

    const el = document.createElement("details");
    el.className = "entry" + (e.enabled ? "" : " off") + (e.recap ? (i === newest ? " recap newest" : " recap older") : "");
    el.innerHTML =
      `<summary>` +
      `<span class="emark" aria-hidden="true">${e.recap ? SCROLL : SPARK}</span>` +
      `<input type="checkbox" class="pick" ${e.enabled ? "checked" : ""} data-i="${i}" data-f="enabled" aria-label="In use" title="In use">` +
      `<span class="etitle"><span class="ename">${esc(e.comment || e.keys[0] || "Untitled entry")}</span>` +
      `<span class="emeta">${e.recap ? `<span class="ebadge${i === newest ? " new" : ""}">${i === newest ? "✦ Newest" : "Older"}</span>`
        : e.constant ? `<span class="ebadge">Always on</span>`
        : e.keys.length ? e.keys.slice(0, 3).map((k) => `<span class="ekey">${esc(k)}</span>`).join("") + (e.keys.length > 3 ? `<span class="ekey more">+${e.keys.length - 3}</span>` : "")
        : `<span class="ekey none">no keywords</span>`}` +
      `<span class="ewhen" title="${esc(age.title)}">${esc(age.text)}</span></span></span>` +
      `<button class="ico" data-remove="${i}" title="Remove" aria-label="Remove entry">${ICON.del}</button>` +
      `</summary>` +
      `<div class="ebody">` +
      `<label>Name<input data-i="${i}" data-f="comment" value="${esc(e.comment)}"></label>` +
      `<label>Keywords<input data-i="${i}" data-f="keys" value="${esc(e.keys.join(", "))}" placeholder="comma, separated"></label>` +
      `<div class="row">` +
      `<label>Also requires<input data-i="${i}" data-f="secondary" value="${esc(e.secondary.join(", "))}" placeholder="optional"></label>` +
      `<label>Logic<select data-i="${i}" data-f="logic">` +
        LOGICS.map(([v, l]) => `<option value="${v}"${e.logic === v ? " selected" : ""}>${l}</option>`).join("") +
      `</select></label></div>` +
      `<label>Content<textarea rows="4" data-i="${i}" data-f="content">${esc(e.content)}</textarea></label>` +
      `<div class="row">` +
      `<label>Where<select data-i="${i}" data-f="position">` +
        POSITIONS.map(([v, l]) => `<option value="${v}"${e.position === v ? " selected" : ""}>${l}</option>`).join("") +
      `</select></label>` +
      `<label>Depth<input type="number" min="0" max="30" data-i="${i}" data-f="depth" value="${e.depth}"></label>` +
      `<label>Order<input type="number" data-i="${i}" data-f="order" value="${e.order}"></label>` +
      `</div>` +
      `<div class="row">` +
      `<label>Chance %<input type="number" min="0" max="100" data-i="${i}" data-f="probability" value="${e.probability}"></label>` +
      `<label>Scan depth<input type="number" min="1" max="30" data-i="${i}" data-f="scanDepth" value="${e.scanDepth ?? ""}" placeholder="default"></label>` +
      `</div>` +
      `<label class="check"><input type="checkbox" data-i="${i}" data-f="recap" ${e.recap ? "checked" : ""}> A recap — where the story stands, not a fact; only the newest one counts</label>` +
      `<label class="check"><input type="checkbox" data-i="${i}" data-f="constant" ${e.constant ? "checked" : ""}> Always on, no keyword needed</label>` +
      `<label class="check"><input type="checkbox" data-i="${i}" data-f="wholeWords" ${e.wholeWords ? "checked" : ""}> Match whole words only</label>` +
      `<label class="check"><input type="checkbox" data-i="${i}" data-f="caseSensitive" ${e.caseSensitive ? "checked" : ""}> Case sensitive</label>` +
      `</div>`;
    box.appendChild(el);
  });

  if (!box.children.length) {
    box.innerHTML = editingBook.entries.length ? `<p class="hint eempty">Nothing matches that.</p>`
      : `<div class="eempty"><span class="ebh-icon">${SPARK}</span><p>An empty book.</p><p class="hint">Add a recap for where the story stands, or an entry for someone or something in it.</p></div>`;
  }
}

$("#b_entries").addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.i === undefined) return;
  const entry = editingBook.entries[+el.dataset.i];
  const f = el.dataset.f;
  if (el.type === "checkbox") { entry[f] = el.checked; if (f === "recap" || (f === "enabled" && entry.recap)) renderEntries(); }
  else if (f === "keys" || f === "secondary") entry[f] = el.value.split(",").map((x) => x.trim()).filter(Boolean);
  else if (["depth", "order", "probability"].includes(f)) entry[f] = +el.value || 0;
  else if (f === "scanDepth") entry[f] = el.value === "" ? null : +el.value;
  else entry[f] = el.value;
});

$("#b_entries").addEventListener("click", async (e) => {
  const rm = e.target.closest("[data-remove]");
  if (!rm) return;
  e.preventDefault();
  if (!(await ask("Remove this entry?"))) return;
  editingBook.entries.splice(+rm.dataset.remove, 1);
  renderEntries();
});

$("#b_search").oninput = () => renderEntries();

$("#b_add").onclick = () => addEntry(false);
$("#b_addRecap").onclick = () => addEntry(true);

function addEntry(recap) {
  editingBook.entries.unshift({
    // The time, for when it was made, and a few letters, so two added in the same moment are still two.
    id: `new${Date.now()}${Math.random().toString(36).slice(2, 6)}`, keys: [], secondary: [], logic: "and_any", content: "", recap, added_at: Date.now(),
    // A recap is always in the prompt: it is where the story is, not something a keyword brings up.
    comment: recap ? "Recap" : "", constant: recap, enabled: true, order: 100, position: "after_char",
    depth: 4, probability: 100, caseSensitive: false, wholeWords: true, scanDepth: null,
    excludeRecursion: false, preventRecursion: false,
  });
  $("#b_search").value = "";
  renderEntries();
}

$("#b_close").onclick = () => $("#bookDialog").close();

$("#b_save").onclick = async () => {
  await api("/lorebooks/" + editingBook.id, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: $("#b_name").value, entries: editingBook.entries }),
  });
  $("#bookDialog").close();
  await refreshLore();
  toast("Lorebook saved.");
};

$("#newBookBtn").onclick = async () => {
  const name = await askFor("Name this lorebook");
  if (!name?.trim()) return;
  await api("/lorebooks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: name.trim(), entries: [] }),
  });
  await refreshLore();
};

$("#loreImport").onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  let n = 0;
  const unhonoured = new Set();
  for (const f of files) {
    try {
      const json = JSON.parse(await f.text());
      const r = await api("/lorebooks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: json.name ?? f.name.replace(/\.json$/i, ""), entries: json }),
      });
      for (const u of r?.unhonoured ?? []) unhonoured.add(u);
      n++;
    } catch {}
  }
  // Said, and the shelf drawn again. The hint this wrote to is gone from the page, and writing to it threw before
  // the shelf was redrawn: the books came in, and did not show until something else drew it. What a SillyTavern
  // book asks that Hearth keeps but does not do is said with it (D-0054).
  const said = (n ? `Brought in ${n} lorebook${n > 1 ? "s" : ""}.` : "Nothing readable in those files.") +
    (unhonoured.size ? ` Kept, but not acted on in Hearth: ${[...unhonoured].join("; ")}.` : "");
  const hint = $("#loreHint");
  if (hint) hint.textContent = said; else toast(said);
  refreshLore();
};

// ---- what is being sent -------------------------------------------------

async function openInspect() {
  if (!S.chatId) return;
  $("#inspectDialog").showModal();
  $("#i_stats").innerHTML = `<span class="istat">Working it out…</span>`;
  $("#i_sections").innerHTML = "";
  $("#i_lore").innerHTML = "";

  const r = await api(`/chats/${S.chatId}/inspect`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    /*
     * Who is about to speak, which this used to leave out.
     *
     * Without it the server falls back to "whoever has been quietest", so in a
     * group the inspector described a different character than the one you had
     * chosen — the Character section was somebody else's while your pick was
     * the one about to talk. And since a tie is broken at random, it could
     * even differ between two openings of the same panel.
     *
     * The whole point of this panel is showing what will actually be sent, so
     * it has to be asked the same question the send is.
     */
    body: JSON.stringify({
      mode: "reply",
      guide: guideText(),
      content: $("#input").value,
      speaker: S.speaker || "",
    }),
  });
  if (r.error) { $("#i_stats").innerHTML = `<span class="istat">${esc(r.error)}</span>`; return; }

  const stat = (label, value) => `<span class="istat"><em>${label}</em>${esc(String(value))}</span>`;
  $("#i_stats").innerHTML =
    // Whose prompt this is. A room of five means five different Character
    // sections, and a panel that shows one without saying which is a panel
    // that can quietly describe the wrong person.
    (r.speaker?.name ? stat("speaking", r.speaker.name) : "") +
    stat("provider", r.provider) + stat("model", r.model) +
    stat("turns", r.turns) + stat("characters", r.chars.toLocaleString()) +
    stat("about", `${r.estTokens.toLocaleString()} tokens`) +
    stat("temp", r.sampling.temperature) + stat("reply cap", r.sampling.maxTokens);

  $("#i_lore").innerHTML = r.lore.length
    ? `<div class="activehead">Lore firing</div>` + r.lore.map((a) =>
        `<span class="lorechip" title="${esc(a.keys.join(", ")) || "always on"}">` +
        `<em>${a.via === "constant" ? "always" : a.via}</em> ${esc(a.comment || a.keys[0] || "entry")}</span>`).join("")
    : `<div class="activehead dim">No lore firing</div>`;

  // What Story World reminded the narrator of from earlier, and why each one — to check, not take on trust.
  const mem = r.remembered;
  if (mem) {
    const row = (m) => `<li><div>${esc(m.line)}</div>${m.why?.length ? `<div class="memwhy">${esc(m.why.join(" · "))}</div>` : ""}</li>`;
    const looked = mem.looked ? `${mem.looked.events} event${mem.looked.events === 1 ? "" : "s"} in the Chronicle` +
      (mem.looked.inConversation ? `, ${mem.looked.inConversation} already in the conversation` : "") : "";
    $("#i_lore").insertAdjacentHTML("beforeend",
      `<div class="activehead${mem.events.length || mem.bonds.length ? "" : " dim"}">Remembered${looked ? ` <span class="memlooked">— ${esc(looked)}</span>` : ""}</div>` +
      (mem.events.length ? `<ul class="memlist">${mem.events.map(row).join("")}</ul>`
        : `<div class="memnone">Nothing from earlier touches this scene.</div>`) +
      (mem.bonds.length ? `<div class="memsub">Between the people here</div><ul class="memlist">${mem.bonds.map(row).join("")}</ul>` : ""));
  }

  // A SillyTavern preset's macros: evaluated before anything was sent, and what they could not do, by block.
  if (r.compat) {
    const KIND = { unknown: "not a macro", invalid: "used wrongly", unsupported: "not in Hearth", equivalent: "Hearth's own", malformed: "malformed" };
    $("#i_lore").insertAdjacentHTML("beforeend",
      `<div class="activehead${r.compat.length ? "" : " dim"}">Preset macros</div>` +
      (r.compat.length
        ? `<ul class="memlist">${r.compat.map((w) => `<li><div><span class="mono">${esc(w.macro)}</span> · ${esc(KIND[w.kind] || w.kind)}</div>` +
            `<div class="memwhy">${esc(w.block)}: ${esc(w.detail)}</div></li>`).join("")}</ul>`
        : `<div class="memnone">All evaluated as SillyTavern would.</div>`));
  }

  // Biggest contributors first — that is what you came to find out.
  const sorted = [...r.sections].sort((a, b) => b.chars - a.chars);
  $("#i_sections").innerHTML = sorted.map((sec) =>
    `<details class="entry"><summary>` +
    // Whose text it is, where that can vary: the framing and the instructions after the history.
    `<span class="etitle">${esc(sec.label)}${sec.from ? ` <em class="efrom">· ${esc(FROM_WHOM[sec.from] || sec.from)}</em>` : ""}</span>` +
    `<span class="ekeys">${sec.chars.toLocaleString()} chars &middot; ${Math.round(sec.chars / r.chars * 100)}%</span>` +
    `</summary><div class="ebody"><pre class="rawtext">${esc(sec.content)}</pre></div></details>`).join("");
}

const FROM_WHOM = { card: "the card's", preset: "the preset's", hearth: "Hearth's own" };

$("#i_close").onclick = () => $("#inspectDialog").close();

// ---- scene ---------------------------------------------------------------

let scenePersona = "";

async function openScene() {
  if (!chatMeta) return;
  const people = await api("/personas");

  // Duplicate names are common after a SillyTavern import, so show the face
  // and a line of description rather than a bare list of names.
  scenePersona = chatMeta.persona_id ?? "";
  const grid = $("#scenePersonas");
  const card = (p) => {
    const chosen = (p?.id ?? "") === scenePersona;
    return `<button class="pcard${chosen ? " on" : ""}" data-id="${p?.id ?? ""}">` +
      (p ? medallion(p.avatar, p.name) : `<span class="medallion blank">&mdash;</span>`) +
      `<span class="pmeta"><span class="t">${esc(p?.name ?? "Default")}</span>` +
      `<span class="s">${esc(p ? (p.description || "No description").replace(/\s+/g, " ").slice(0, 44)
        : "Whoever is active")}</span></span>` +
      (p?.is_active ? `<span class="pflag">active</span>` : "") + `</button>`;
  };
  grid.innerHTML = card(null) + (Array.isArray(people) ? people : []).map(card).join("");
  grid.onclick = (e) => {
    const b = e.target.closest("[data-id]");
    if (!b) return;
    scenePersona = b.dataset.id;
    grid.querySelectorAll(".pcard").forEach((x) => x.classList.toggle("on", x === b));
  };
  $("#s_persona_default").checked = false;

  const walls = $("#sceneWalls");
  const cell = (url, label) =>
    `<button class="${chatMeta.wallpaper === url ? "on" : ""}" data-url="${esc(url)}"` +
    (url ? ` style="background-image:url(&quot;${encodeURI(url)}&quot;)"` : ` data-none="1"`) +
    `>${label ?? ""}</button>`;
  walls.innerHTML = cell("", "<span>Default</span>") + wallpaperCache.map((u) => cell(u)).join("");

  walls.onclick = (e) => {
    const b = e.target.closest("[data-url]");
    if (!b) return;
    chatMeta.wallpaper = b.dataset.url;
    walls.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    applyChatWallpaper();
  };

  const ACCENTS = [
    ["", "Default"], ["#c8994f", "Gold"], ["#a8674f", "Rust"], ["#7fa46a", "Moss"],
    ["#6a8fb0", "Slate blue"], ["#a06fa0", "Heather"], ["#b0a06a", "Brass"],
    ["#8a8f96", "Ash"], ["#c06a72", "Wine"],
  ];
  const acc = $("#sceneAccents");
  acc.innerHTML = ACCENTS.map(([hex, name]) =>
    `<button class="accentdot${(chatMeta.accent || "") === hex ? " on" : ""}" data-accent="${hex}"` +
    ` title="${name}" aria-label="${name}"` +
    (hex ? ` style="--dot:${hex}"` : ` data-none="1"`) + `></button>`).join("");
  acc.onclick = (e) => {
    const b = e.target.closest("[data-accent]");
    if (!b) return;
    chatMeta.accent = b.dataset.accent;
    acc.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    applyChatRoom();
  };

  const amb = $("#sceneAmbience");
  const cells = [["", "Silence", "no sound at all"],
    ...Object.entries(AMBIENCE).map(([k, v]) => [k, v.label, v.hint])];
  amb.innerHTML = cells.map(([k, label, hint]) =>
    `<button class="ambcell${(chatMeta.ambience || "") === k ? " on" : ""}" data-amb="${k}">` +
    `<span class="ambname">${esc(label)}</span><span class="ambhint">${esc(hint)}</span></button>`).join("");
  amb.onclick = (e) => {
    const b = e.target.closest("[data-amb]");
    if (!b) return;
    chatMeta.ambience = b.dataset.amb;
    amb.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    // Straight from the press, which is the only moment a browser will let
    // anything start making a noise — and it doubles as a preview.
    ambience.play(chatMeta.ambience);
  };

  renderTale();
  renderNotesPick();
  window.hearthMusic?.paintPicker(chatMeta);
  $("#sceneDialog").showModal();
}

$("#sceneCancel").onclick = async () => {
  $("#sceneDialog").close();
  const fresh = await api("/chats/" + S.chatId);   // discard unsaved fiddling
  if (fresh.chat) { chatMeta = fresh.chat; applyChatWallpaper(); applyChatRoom(); }
};

$("#sceneSave").onclick = async () => {
  const persona_id = scenePersona;
  await api("/chats/" + S.chatId, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    // Everything the dialog lets you pick. Gilt and sound were left out, and
    // openChat() below reloads the chat from the server — so both reverted
    // the moment Save was pressed, and only the wallpaper ever stuck.
    body: JSON.stringify({
      wallpaper: chatMeta.wallpaper ?? "", persona_id,
      accent: chatMeta.accent ?? "", ambience: chatMeta.ambience ?? "",
    }),
  });
  chatMeta.persona_id = persona_id || null;

  if ($("#s_persona_default").checked && chatMeta.character_id) {
    await api(`/characters/${chatMeta.character_id}/default-persona`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ persona_id }),
    });
  }

  // The speaker name on your own messages may have changed.
  const people = await api("/personas");
  const me = (Array.isArray(people) ? people : []).find((p) => p.id === persona_id);
  if (me) { S.personaName = me.name; S.personaAvatar = me.avatar || ""; }
  await openChat(S.chatId);

  $("#sceneDialog").close();
  toast("Chat settings saved.");
};

// ---- chat files ---------------------------------------------------------

async function openFiles() {
  $("#filesDialog").showModal();
  $("#filesTitle").textContent = `Chats with ${chatMeta?.character_name ?? "this character"}`;
  await renderFiles();
}

async function renderFiles() {
  // The open chat's own character, wherever it lives — not the room's cast, which leaves it out at the table.
  const cast = await api(chatMeta?.character_id ? `/cast?character=${encodeURIComponent(chatMeta.character_id)}` : "/cast");
  const me = Array.isArray(cast) ? cast.find((c) => c.id === chatMeta?.character_id) : null;
  const list = $("#filesList");
  const chats = me?.chats ?? [];
  list.innerHTML = chats.length ? "" : `<p class="hint">No chats yet.</p>`;

  chats.forEach((c) => {
    const row = document.createElement("div");
    row.className = "item withface" + (c.id === S.chatId ? " active" : "");
    row.innerHTML =
      `<span class="meta"><span class="t">${c.parent_chat_id ? `<span class="branchmark">${ICON.branch}</span>` : ""}${esc(c.title || "Untitled")}</span>` +
      `<span class="s">${c.turns} message${c.turns === 1 ? "" : "s"} &middot; ${ago(c.updated_at)}</span></span>` +
      `<span class="rowtools">` +
      `<button data-open title="Switch to this chat" aria-label="Switch to this chat">` +
        `<svg viewBox="0 0 24 24"><path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5"/>` +
        `<path d="M10 8l4 4-4 4"/><path d="M14 12H3"/></svg></button>` +
      `<button data-rename title="Rename" aria-label="Rename">${ICON.edit}</button>` +
      `<button data-json title="Export as JSON — everything, and it imports back" aria-label="Export as JSON">${ICON.down}</button>` +
      `<button data-txt title="Export as text — readable, for sending to someone" aria-label="Export as text">` +
        `<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M9 12h7M9 16h5M9 8h3"/></svg></button>` +
      `<button data-del title="Delete" aria-label="Delete">${ICON.del}</button></span>`;

    row.onclick = async (e) => {
      if (e.target.closest("[data-json]")) {
        window.location.href = `/api/chats/${c.id}/export`;
        $("#filesHint").textContent = "Exported as JSON — it will import back.";
        return;
      }
      if (e.target.closest("[data-txt]")) {
        window.location.href = `/api/chats/${c.id}/export?format=txt`;
        $("#filesHint").textContent = "Exported as text — readable, but not importable.";
        return;
      }
      // Anywhere that is not one of the tools switches to the chat. The button
      // is still there for anyone looking for one, but a row that opens a
      // thing should open it when you press the row.
      if (!e.target.closest(".rowtools") || e.target.closest("[data-open]")) {
        if (c.id === S.chatId) { $("#filesDialog").close(); return; }
        $("#filesDialog").close();
        return openChat(c.id);
      }
      if (e.target.closest("[data-rename]")) {
        // Any chat in the list, not only the open one — hence the arguments.
        if (await renameChat(c.id, c.title ?? "")) await renderFiles();
        return;
      }
      if (e.target.closest("[data-del]")) {
        if (!(await ask(`Delete "${c.title || "this chat"}"?`))) return;
        const r = await api("/chats/" + c.id, { method: "DELETE" });
        if (c.id === S.chatId) { $("#filesDialog").close(); await showSplash(); }
        await renderFiles(); await refreshCast(); await refreshChats();
        return offerUndo(r, "chat");
      }
    };
    list.appendChild(row);
  });
}

$("#filesClose").onclick = () => $("#filesDialog").close();

$("#chatImport").onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file || !chatMeta) return;
  $("#filesHint").textContent = "Reading…";
  const fd = new FormData();
  fd.append("file", file);
  fd.append("character_id", chatMeta.character_id);
  const r = await fetch("/api/chats/import", { method: "POST", body: fd })
    .then((x) => x.json())
    .catch(() => ({ error: "Import failed." }));
  $("#filesHint").textContent = r.error ?? `Brought in ${r.imported} messages as "${r.title}".`;
  await renderFiles(); await refreshCast(); await refreshChats();
};

// ---- picking messages ---------------------------------------------------

let msgSelecting = false;

function setMsgSelect(on) {
  msgSelecting = on;
  $("#thread").classList.toggle("picking", on);
  $("#msgBar").hidden = !on;
  $("#composer").hidden = on || !S.chatId;
  if (!on) $("#thread").querySelectorAll(".msg.picked").forEach((m) => m.classList.remove("picked"));
  syncMsgBar();
}

const pickedMsgs = () => [...$("#thread").querySelectorAll(".msg.picked")];

function syncMsgBar() {
  const n = pickedMsgs().length;
  $("#msgBarCount").textContent = `${n} selected`;
  $("#msgBarDelete").disabled = !n;
}

$("#msgBarDone").onclick = () => setMsgSelect(false);
$("#msgBarAll").onclick = () => {
  const all = [...$("#thread").querySelectorAll(".msg")];
  const every = all.every((m) => m.classList.contains("picked"));
  all.forEach((m) => m.classList.toggle("picked", !every));
  syncMsgBar();
};
$("#msgBarDelete").onclick = async () => {
  const rows = pickedMsgs();
  const ids = rows.map((m) => m.dataset.id).filter(Boolean);
  if (!ids.length) return;
  if (!(await ask(`Delete ${ids.length} message${ids.length > 1 ? "s" : ""}? Messages are not kept in the bin.`))) return;
  await api("/messages/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  rows.forEach((m) => m.remove());
  setMsgSelect(false);
  toast(`${ids.length} message${ids.length > 1 ? "s" : ""} deleted.`);
};

// Selection takes over clicks in the thread while it is on.
$("#thread").addEventListener("click", (e) => {
  if (!msgSelecting) return;
  const msg = e.target.closest(".msg");
  if (!msg) return;
  e.preventDefault();
  e.stopPropagation();
  msg.classList.toggle("picked");
  syncMsgBar();
}, true);

// ---- swipe gestures -----------------------------------------------------

let touchX = null, touchY = null;
$("#thread").addEventListener("touchstart", (e) => {
  touchX = e.touches[0].clientX;
  touchY = e.touches[0].clientY;
}, { passive: true });

$("#thread").addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  const dy = e.changedTouches[0].clientY - touchY;
  touchX = null;
  if (Math.abs(dx) < 60 || Math.abs(dy) > 40) return; // ignore scrolls
  const msg = e.target.closest(".msg");
  if (!msg || msg.classList.contains("mine")) return;
  msg.querySelector(`[data-swipe="${dx < 0 ? 1 : -1}"]`)?.click();
});

/**
 * The same gesture for a keyboard. Phones get the swipe above; on a desktop
 * there was no way to reach alternates but the two small chevrons, which is a
 * lot of mouse for something you do every other turn.
 *
 * Arrows are only claimed when nothing is being typed into and no dialog is
 * open — otherwise this would eat cursor movement in the composer.
 */
document.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const el = document.activeElement;
  if (el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName))) return;
  if (document.querySelector("dialog[open]")) return;
  if ($("#thread").offsetParent === null) return;

  // The last reply is the only one with a fresh alternate to ask for, and the
  // only one the touch gesture would land on by default either.
  const last = [...$("#thread").querySelectorAll(".msg:not(.mine)")].pop();
  if (!last || !last.dataset.id) return;
  const btn = last.querySelector(`[data-swipe="${e.key === "ArrowRight" ? 1 : -1}"]`);
  if (!btn || btn.disabled) return;
  e.preventDefault();
  btn.click();
});

// ---- panel --------------------------------------------------------------

/*
 * The drawer, for programs that have one.
 *
 * A guest's copy has the whole thing removed — there is nothing behind it they
 * are allowed to see — and these helpers were still reaching for it. The one
 * that mattered was panelShowing(), called from the click listener that folds
 * the panel away: it read $("#drawer").classList on every click in the app, so
 * in guest mode every tap threw before it got anywhere. It looked like the
 * dice being broken, because the dice were what somebody happened to press.
 */
const openDrawer = () => {
  const d = $("#drawer");
  if (!d) return;
  d.classList.add("open");
  $("#scrim").hidden = false;
  refreshTogether();
  refreshChats();
  refreshCast();
  refreshPersonas();
  refreshPresets();
  refreshLore();
};
const closeDrawer = () => {
  $("#drawer")?.classList.remove("open");
  if ($("#scrim")) $("#scrim").hidden = true;
};
/**
 * Wide screens fold the panel away rather than sliding it off, so the two
 * breakpoints need one pair of words for the same idea.
 */
const wide = () => matchMedia("(min-width: 900px)").matches;
const panelShowing = () =>
  !!$("#drawer") &&
  (wide() ? !document.body.classList.contains("tucked") : $("#drawer").classList.contains("open"));
const retractPanel = () => {
  // A lit link means "this one is up", so once nothing is up nothing is lit.
  for (const x of document.querySelectorAll(".chainlink, .raillink")) x.classList.remove("on");
  if (!wide()) return closeDrawer();
  document.body.classList.add("tucked");
};
const showPanel = () => {
  if (!wide()) return openDrawer();
  document.body.classList.remove("tucked");
  refreshChats(); refreshCast(); refreshPersonas(); refreshPresets(); refreshLore();
  refreshTogether(); refreshKits();
};

$("#scrim").onclick = closeDrawer;

/**
 * Click back into the room and the panel folds itself away. You came out of
 * the chain to look something up; once you have looked at it, the thing you
 * want back is the story, and having to find a second control to dismiss what
 * one control opened is the sort of bookkeeping this redesign is meant to end.
 *
 * Capture, so the target is still attached: plenty of things in here re-render
 * their own list from the click handler, which would leave a detached node
 * with no ancestors to test by the time a bubbled listener ran.
 */
addEventListener("click", (e) => {
  if (!panelShowing()) return;
  if (e.target.closest("#drawer, .chain, .chainveil, #menuBtn, dialog, .palette, .popmenu")) return;
  retractPanel();
}, true);

// ---- the chain ----------------------------------------------------------
//
// The seven panels used to be a row of icons across the top of the drawer.
// They hang off the hamburger now instead: poke the three lines and the links
// unroll down the thumb side, poke one and it pulls that panel up.

const chainOpen = () => document.body.classList.contains("chained");
const closeChain = () => {
  document.body.classList.remove("chained");
  $("#menuBtn")?.setAttribute("aria-expanded", "false");
};
const openChain = () => {
  if (!$("#chain")) return;
  document.body.classList.add("chained");
  chainFits();
  $("#menuBtn")?.setAttribute("aria-expanded", "true");
};

$("#menuBtn").setAttribute("aria-haspopup", "true");
$("#menuBtn").setAttribute("aria-expanded", "false");
$("#menuBtn").onclick = (e) => {
  e.stopPropagation();
  chainOpen() ? closeChain() : openChain();
};
$("#chainVeil").onclick = closeChain;

/**
 * What the back gesture means, asked of the page.
 *
 * The Android shell used to answer back with webView.goBack(), which had
 * exactly one place to go: the loading screen it started from. Swiping back
 * out of a chat landed on a fire animating for ever with nothing behind it,
 * which looked precisely like the app hanging.
 *
 * Hearth is one page and keeps no history, so there is nothing to step back
 * through — but there is somewhere to go. Innermost thing first: close what is
 * open, then leave the chat for the shelf, and only when there is nothing left
 * to close does back mean leave. Returns whether it did anything, and the
 * shell only exits on false.
 *
 * Harmless in a browser, where nothing calls it.
 */
/** Which dialog is on top is which was opened last. See hearthBack. */
for (const how of ["showModal", "show"]) {
  const real = HTMLDialogElement.prototype[how];
  HTMLDialogElement.prototype[how] = function (...args) {
    this.openedAt = performance.now();
    return real.apply(this, args);
  };
}

/** When a dialog last closed, by any route. See hearthBack. */
let dialogShutAt = -Infinity;
document.addEventListener("close", (e) => { if (e.target instanceof HTMLDialogElement) dialogShutAt = performance.now(); }, true);
document.addEventListener("cancel", (e) => { if (e.target instanceof HTMLDialogElement) dialogShutAt = performance.now(); }, true);

window.hearthBack = () => {
  // A row's ⋯ menu is the innermost thing of all.
  if (document.querySelector(".popmenu")) { closePopMenu(); return true; }
  // The one on top is the one opened last, wherever it sits in the page.
  const dialog = [...document.querySelectorAll("dialog[open]")]
    .sort((a, b) => (a.openedAt ?? 0) - (b.openedAt ?? 0)).pop();
  if (dialog) {
    // Asked the way Escape asks, so an editor holding unsaved work gets to
    // say so instead of being shut on it.
    if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
    return true;
  }
  /*
   * The WebView can act on back by itself — a newer one cancels an open
   * dialog the way a browser's Escape does — and the shell asks this a moment
   * later. By then the dialog is gone and this would close the next thing out
   * as well: back out of a prompt block, and the whole Presets panel went with
   * it. One press closes one thing.
   */
  if (performance.now() - dialogShutAt < 500) return true;
  if (typeof chainOpen === "function" && chainOpen()) { closeChain(); return true; }
  if (typeof panelShowing === "function" && panelShowing()) { retractPanel(); return true; }
  // In a chat: the shelf, which is where backing out of one should land.
  if (S.chatId) { showSplash(); return true; }
  return false;
};

/**
 * One place decides which of the seven is up, because two things now point at
 * them: the chain you summon and the rail down the panel's inner edge. They
 * have to agree, and the way to make sure they agree is to have one of them.
 */
/*
 * The bow, measured rather than written down.
 *
 * It used to be four nth-child rules holding the seven values the drawing
 * asked for, which was fine until settings was taken apart and the chain went
 * to eleven — at which point four of them had a bow and seven hung straight.
 * A sine over however many links there are cannot fall out of step with the
 * list, and reads the same at seven as at eleven.
 */
function bowChain() {
  const links = [...document.querySelectorAll(".chainlink")];
  const n = links.length;
  links.forEach((b, i) => {
    const t = n < 2 ? 0 : Math.sin((Math.PI * i) / (n - 1));
    b.style.setProperty("--bow", `${(t * 18).toFixed(1)}px`);
    b.style.setProperty("--i", String(i));
  });
}
bowChain();

/** The foot only fades while there is something under it to fade. */
function chainFits() {
  const c = $("#chain");
  if (c) c.classList.toggle("fits", c.scrollHeight <= c.clientHeight + 1);
}
addEventListener("resize", chainFits);

function pickPanel(tab) {
  for (const x of document.querySelectorAll(".chainlink, .raillink"))
    x.classList.toggle("on", x.dataset.tab === tab);
  for (const p of document.querySelectorAll("[data-panel]"))
    p.hidden = p.dataset.panel !== tab;
  closeChain();
  showPanel();
  /*
   * And the panel's own contents, which the two ways in did not both know
   * about: showPanel refreshed the lists and openDrawer refreshed a different
   * set, so the classes and races were drawn on a wide screen and left empty
   * on a narrow one — which is to say, empty on a phone.
   *
   * Here instead, where the thing that knows which panel you are looking at
   * is the thing that fills it.
   */
  if (tab === "kinds") refreshKits();
  if (tab === "together") refreshTogether();
  // The Cast panel opens on the scene while there is one. Going to the library
  // is a decision; it lasts as long as the panel is open and no longer.
  if (tab === "cast") paintCastView();
  // Lives in Connection now: it is about reaching this Hearth, which is the
  // same question as the rest of that panel asked from the other side.
  if (tab === "connection") { paintSelfLinks(); paintModels(); }
}
for (const b of document.querySelectorAll(".chainlink, .raillink"))
  b.onclick = () => pickPanel(b.dataset.tab);

async function refreshChats() {
  const chats = await api("/chats");
  if (!Array.isArray(chats)) return;
  const list = $("#chatList");
  $("#recentChatsWrap").hidden = chats.length === 0;
  list.innerHTML = "";
  chats.forEach((c) => {
    const b = document.createElement("button");
    b.className = "item";
    b.innerHTML =
      medallion(c.avatar, c.character_name) +
      `<span class="meta">` +
      `<span class="t">${c.parent_chat_id ? `<span class="branchmark" title="A branch">${ICON.branch}</span>` : ""}${esc(c.character_name)}` +
      `<span class="when">${ago(c.updated_at)}</span></span>` +
      `<span class="preview">${preview(c)}</span>` +
      `<span class="s">${c.turns} message${c.turns === 1 ? "" : "s"}</span></span>` +
      `<span class="rowtools"><button data-del-chat title="Delete" aria-label="Delete chat">${ICON.del}</button></span>`;
    b.className = "item withface";
    b.onclick = (e) => {
      if (e.target.closest("[data-del-chat]")) {
        api("/chats/" + c.id, { method: "DELETE" })
          .then(async (r) => { await refreshChats(); await refreshCast(); offerUndo(r, "chat"); });
        return;
      }
      openChat(c.id);
    };
    list.appendChild(rowShell(c.id, b));
  });
}

let castCache = [];

async function refreshCast() {
  const cast = await api("/cast");
  if (!Array.isArray(cast)) return;
  castCache = cast;
  renderCast();
}

/** Matches on name, description, tags and the text of any chat in the fold. */
function castMatches(ch, q) {
  if (!q) return true;
  const hay = [
    ch.name,
    ch.description ?? "",
    ...(ch.chats ?? []).map((c) => `${c.title ?? ""} ${c.last_message ?? ""}`),
  ].join(" ").toLowerCase();
  return q.split(/\s+/).every((word) => hay.includes(word));
}

function renderCast() {
  const q = ($("#castSearch").value ?? "").trim().toLowerCase();
  const cast = castCache.filter((ch) => castMatches(ch, q));
  const list = $("#castList");
  list.innerHTML = cast.length
    ? ""
    : `<p class="hint">${castCache.length ? "Nobody matches that." : "Your cast is empty."}</p>`;
  cast.forEach((ch) => {
    const b = document.createElement("button");
    b.className = "item withface";
    b.innerHTML =
      medallion(ch.avatar, ch.name) +
      `<span class="meta"><span class="t">${esc(ch.name)}</span>` +
      `<span class="s">${ch.chats.length ? `${ch.chats.length} chat${ch.chats.length > 1 ? "s" : ""}` : "No chats yet"}</span></span>` +
      `<span class="rowtools">` +
      `<button data-new-chat title="Start a new chat" aria-label="New chat with ${esc(ch.name)}">${ICON.plus}</button>` +
      `<button data-edit-char title="Edit" aria-label="Edit ${esc(ch.name)}">${ICON.edit}</button>` +
      // Only at the table, and never for somebody who lives only here — there
      // is nowhere to send them that is not simply somewhere else.
      (document.body.dataset.mode === "tabletop"
        ? `<button data-untable title="Send back to the library"` +
          ` aria-label="Send ${esc(ch.name)} back to the library">${ICON.up}</button>`
        : "") +
      `<button data-export-char title="Export as a card" aria-label="Export ${esc(ch.name)}">${ICON.down}</button>` +
      `<button data-del-char title="Delete" aria-label="Delete ${esc(ch.name)}">${ICON.del}</button></span>`;
    b.onclick = async (e) => {
      if (e.target.closest("[data-new-chat]")) return startChat(ch.id);
      if (e.target.closest("[data-edit-char]")) return editChar(ch);
      if (e.target.closest("[data-export-char]")) {
        window.location.href = `/api/characters/${ch.id}/export`;
        return;
      }
      if (e.target.closest("[data-untable]")) {
        await api(`/characters/${ch.id}/world`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ at: false }),
        });
        await refreshCast();
        await refreshChats();
        toast(`${ch.name} has left the table.`);
        return;
      }
      if (e.target.closest("[data-del-char]")) {
        if (!(await ask(`Delete ${ch.name} and every chat with them?`))) return;
        const r = await api("/characters/" + ch.id, { method: "DELETE" });
        await refreshCast();
        await showSplash();
        return offerUndo(r, "character");
      }
      const sub = list.querySelector(`[data-chats="${ch.id}"]`);
      if (sub) sub.hidden = !sub.hidden;
    };
    list.appendChild(rowShell(ch.id, b));

    // Chats belonging to this character, folded away until asked for — but
    // opened automatically when a search has matched something inside them.
    const sub = document.createElement("div");
    sub.className = "sublist";
    sub.dataset.chats = ch.id;
    sub.hidden = !(q && ch.chats?.some((c) =>
      `${c.title ?? ""} ${c.last_message ?? ""}`.toLowerCase().includes(q)));
    // Sibling buttons, not nested — a button cannot contain another button.
    sub.innerHTML = ch.chats.length
      ? ch.chats.map((c) =>
          `<div class="subrow">` +
          `<button class="subitem" data-open="${c.id}">` +
          `<span class="subtext">` +
          `<span class="t">${c.parent_chat_id ? `<span class="branchmark" title="A branch">${ICON.branch}</span>` : ""}${esc(c.title || "Untitled")}</span>` +
          `<span class="subpreview">${preview(c, 70)}</span></span>` +
          `<span class="s">${c.member ? "in a group &middot; " : ""}${c.turns} &middot; ${ago(c.updated_at)}</span>` +
          `</button>` +
          `<button class="subdel" data-del-one="${c.id}" title="Delete this chat" aria-label="Delete chat">${ICON.del}</button>` +
          `</div>`).join("")
      : `<p class="hint">No chats yet. Use the plus to start one.</p>`;
    sub.onclick = async (e) => {
      const del = e.target.closest("[data-del-one]");
      if (del) {
        if (!(await ask("Delete this chat?"))) return;
        const r = await api("/chats/" + del.dataset.delOne, { method: "DELETE" });
        await refreshCast(); await refreshChats();
        offerUndo(r, "chat");
        const again = list.querySelector(`[data-chats="${ch.id}"]`);
        if (again) again.hidden = false;
        return;
      }
      const open = e.target.closest("[data-open]");
      if (open) openChat(open.dataset.open);
    };
    list.appendChild(sub);
  });
}

/**
 * The editor, opened on a character fetched whole.
 *
 * Never on the row from the cast list. That list carries what a list draws —
 * id, name, avatar, description — so opening the editor from it left
 * personality, the scene and the greeting showing as empty boxes. Which would
 * have been merely confusing, except that saving writes all five fields: the
 * blanks went straight back over the real ones. A character was quietly gutted
 * by somebody opening it to fix a typo, and kept working until they did.
 */
async function editChar(ch) {
  if (ch?.id) ch = await api(`/characters/${ch.id}`).catch(() => ch);

  S.editing = ch?.id ?? null;
  $("#charDialogTitle").textContent = ch ? "Edit character" : "New character";
  $("#c_name").value = ch?.name ?? "";
  $("#c_description").value = ch?.description ?? "";
  // Opening this on somebody else must not leave the last one's fields up.
  $("#c_description").dispatchEvent(new Event("hearth:reset"));
  $("#c_personality").value = ch?.personality ?? "";
  $("#c_scenario").value = ch?.scenario ?? "";
  $("#c_first").value = ch?.first_message ?? "";
  // The voice it speaks in on a call (public/call.js): offered only once there is a key to speak with.
  if (typeof window.hearthCharacterVoice === "function") window.hearthCharacterVoice(ch).catch?.(() => {});
  charFace.reset(ch?.avatar ?? "");
  // Their own Carefulness and Discretion across stories; and, from inside a story that sets its own, that it does.
  $("#c_carefulness").value = ch?.carefulness && ch.carefulness !== "ordinary" ? ch.carefulness : "";
  $("#c_candour").value = ch?.candour && ch.candour !== "follow" ? ch.candour : "";
  $("#c_settingsHere").hidden = true;
  if (ch?.id && S.chatId) api(`/chats/${S.chatId}/offstage/traits`).then((r) => {
    const p = r?.people?.find((x) => x.card?.id === ch.id);
    const cap = (v) => v[0].toUpperCase() + v.slice(1);
    const own = p ? [p.carefulness.story && `Carefulness ${cap(p.carefulness.story)}`, p.candour.story && `Discretion ${cap(p.candour.story)}`].filter(Boolean) : [];
    if (!own.length) return;
    $("#c_settingsHere").textContent = `The story open now sets its own for ${p.who} (${own.join(", ")}), and that holds there over these.`;
    $("#c_settingsHere").hidden = false;
  }).catch(() => {});
  // A book the card arrived with that never came in (cards imported one at a time used to leave it behind). Offered,
  // not added: lore changes what a story is told, and a campaign under way has been played without it.
  const waiting = ch?.card_book_waiting;
  $("#c_cardBook").hidden = !waiting;
  if (waiting) {
    $("#c_cardBookText").textContent =
      `This card carries a lorebook, "${waiting.name}" (${waiting.entries} ${waiting.entries === 1 ? "entry" : "entries"}), that was never brought in.`;
    $("#c_cardBookBtn").onclick = async () => {
      const r = await api(`/characters/${ch.id}/card-book`, { method: "POST" });
      if (r?.error) return toast(r.error);
      $("#c_cardBook").hidden = true;
      toast(`"${waiting.name}" is on the shelf, bound to ${ch.name}.`);
    };
  }
  peopleOfCard(ch);
  $("#charDialog").showModal();
}

/* Who this card is in which story. Hearth links them itself from each story's evidence (D-0019); this is only for
   putting it right by hand, and never needs doing. */
async function peopleOfCard(ch) {
  const box = $("#c_people");
  box.hidden = true;
  if (!ch?.id) return;
  const r = await api(`/characters/${ch.id}/people`);
  if (r?.error || (!r.linked.length && !r.candidates.length)) return;
  const label = (n) => `${esc(n.name)} <span class="metbrief">· ${esc(n.chat_title || "a story")}</span>`;
  box.innerHTML = `<summary>In stories</summary>` +
    (r.linked.length ? `<ul class="metlist">${r.linked.map((n) => `<li>${label(n)}
        <button type="button" class="linkish" data-unlink="${n.id}">Not them</button></li>`).join("")}</ul>` : "") +
    (r.candidates.length ? `<p class="hint">Someone in a story who is this card:
        <select id="c_peoplePick">${r.candidates.map((n) => `<option value="${n.id}">${esc(n.name)} · ${esc(n.chat_title || "a story")}</option>`).join("")}</select>
        <button type="button" class="linkish" id="c_peopleLink">Link</button></p>` : "");
  box.hidden = false;
  const put = async (id, character_id) => {
    const res = await api(`/npcs/${id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ character_id }) });
    if (res?.error) return toast(res.error);
    peopleOfCard(ch);
  };
  for (const b of box.querySelectorAll("[data-unlink]")) b.onclick = () => put(b.dataset.unlink, null);
  const link = $("#c_peopleLink");
  if (link) link.onclick = () => put($("#c_peoplePick").value, ch.id);
}
/* ---- what the game is about -------------------------------------------------
   Asked once, at the top of a new game, straight after the memory book. A
   tabletop chat that opens on "what are you in the mood for?" is asking a
   question most people cannot answer cold; at a real table somebody has done
   the reading and the first half hour is spent playing rather than deciding.

   Three are already written, and the fourth option opens a page where you
   write one. Declining is a real answer and is remembered as firmly as any
   other — the question is asked once. */

const LENGTH_NAMES = {
  "one-shot": "One evening",
  short: "A few sittings",
  long: "A long campaign",
  open: "Open-ended",
};
const LENGTH_LINES = {
  "one-shot": "Brisk. Stakes early, and nothing opened that cannot be closed tonight.",
  short: "One clear arc across a handful of sittings, with room for a subplot.",
  long: "More planted than resolved. People carry on offstage.",
  open: "No shape imposed — it follows whatever you turn out to be interested in.",
};

let campaignCache = [];
let building = null;          // the campaign being written, while the page is open

/** What a chat is already playing, if anything, in the storybook's shape. */
function campaignOf(chat) {
  try {
    const c = chat?.campaign ? JSON.parse(chat.campaign) : null;
    if (!c) return null;
    return { ...c, bestiary: [...(c.bestiary ?? [])], books: [...(c.books ?? [])] };
  } catch { return null; }
}

async function askAboutCampaign(chat) {
  try { campaignCache = await api("/campaigns"); } catch { campaignCache = []; }

  $("#campCards").innerHTML = campaignCache.map((c) => `
    <button type="button" class="campcard" data-camp="${esc(c.id)}">
      <span class="camptitle">${esc(c.title)}</span>
      <span class="camptags">
        <span class="camptag">${esc(LENGTH_NAMES[c.length] ?? c.length)}</span>
        ${c.bestiary.length ? `<span class="camptag">${c.bestiary.length} things out there</span>` : ""}
      </span>
      <span class="camphook">${esc(c.premise)}</span>
    </button>`).join("");

  for (const b of $("#campCards").children) {
    b.onclick = () => settleCampaign(chat.id, { id: b.dataset.camp });
  }

  $("#campPick").hidden = false;
  $("#campBuild").hidden = true;
  await fillCampaignBooks();
  const dlg = $("#campaignDialog");
  dlg.showModal();
  return new Promise((resolve) => dlg.addEventListener("close", resolve, { once: true }));
}

async function settleCampaign(chatId, body) {
  let settled;
  try {
    ({ campaign: settled } = await api(`/chats/${chatId}/campaign`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }));
  } catch (err) {
    fail(err?.message ?? "Could not set that up.");
    return;
  }
  $("#campaignDialog").close();
  // Kept on the open chat as well as on the server, so opening the storybook
  // again shows what is actually being played rather than a blank page.
  if (chatMeta?.id === chatId) {
    chatMeta.campaign_asked = 1;
    chatMeta.campaign = settled ? JSON.stringify(settled) : "";
  }
  if (settled?.title) toast(`${settled.title} it is.`);
  // A book the game named is now bound to the chat; the panel lists those.
  renderLoreList();
}

/** The page where you write one. */
async function openStorybook(chat, from) {
  building = from ?? {
    id: "", title: "", premise: "", theme: "", length: "short",
    opening: "", bestiary: [], books: [], notes: "",
  };
  $("#camp_title").value = building.title;
  $("#camp_premise").value = building.premise;
  $("#camp_theme").value = building.theme;
  $("#camp_opening").value = building.opening;
  $("#camp_notes").value = building.notes;

  $("#camp_length").innerHTML = Object.entries(LENGTH_NAMES).map(([k, name]) =>
    `<button type="button" data-len="${k}"${k === building.length ? ' class="on"' : ""}>${esc(name)}</button>`,
  ).join("");
  for (const b of $("#camp_length").children) {
    b.onclick = () => {
      building.length = b.dataset.len;
      for (const s of $("#camp_length").children) s.classList.toggle("on", s === b);
      $("#camp_lengthhint").textContent = LENGTH_LINES[building.length] ?? "";
    };
  }
  $("#camp_lengthhint").textContent = LENGTH_LINES[building.length] ?? "";

  drawBeasts();

  let books = [];
  try { books = await api("/lorebooks"); } catch { books = []; }
  $("#camp_books").innerHTML = books.length
    ? books.map((b) => `<label class="check"><input type="checkbox" value="${esc(b.id)}"` +
        `${building.books.includes(b.id) ? " checked" : ""}> ${esc(b.name)}</label>`).join("")
    : `<p class="hint">No books yet. Anything you make later can be linked from the chat menu.</p>`;

  $("#campPick").hidden = true;
  $("#campBuild").hidden = false;
  if (!$("#campaignDialog").open) $("#campaignDialog").showModal();
  $("#camp_title").focus();
}

function drawBeasts() {
  $("#camp_bestiary").innerHTML = building.bestiary.map((m, i) =>
    `<span class="chip">${esc(m)}<button type="button" data-drop="${i}" aria-label="Remove ${esc(m)}">&times;</button></span>`,
  ).join("");
  for (const b of $("#camp_bestiary").querySelectorAll("[data-drop]")) {
    b.onclick = () => { building.bestiary.splice(+b.dataset.drop, 1); drawBeasts(); };
  }
}

$("#camp_beast").onkeydown = (e) => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const v = e.target.value.trim();
  // Twelve is the server's ceiling; stopping here means the list you see is
  // the list that gets stored rather than one silently trimmed on the way.
  if (!v || building.bestiary.length >= 12) { e.target.value = ""; return; }
  building.bestiary.push(v);
  e.target.value = "";
  drawBeasts();
};

/**
 * Starting a game inside a world you have already written.
 *
 * Only offered when there is a book with something in it — an empty picker
 * beside an empty explanation is worse than no offer at all.
 */
async function fillCampaignBooks() {
  const wrap = $("#campFromBook"), sel = $("#campBook");
  if (!wrap || !sel) return;

  /*
   * Every book, not only the ones already at the table.
   *
   * The table is a separate room and things come over when you ask — but this
   * picker only listed what had already come over, and a new table has nothing
   * in it. So the one feature whose entire purpose is "start a game inside a
   * world you have already written" was offering a choice between the two or
   * three note-books the table had written for itself, and hiding altogether
   * when there were none. Which reads exactly like the feature being missing.
   *
   * Choosing a book here IS the asking, so anything from elsewhere is brought
   * over on the way through.
   */
  const [here, away] = await Promise.all([
    api("/lorebooks").catch(() => []),
    api("/lorebooks/elsewhere").catch(() => []),
  ]);
  const count = (b) => b.entry_count ?? b.entries?.length ?? 0;
  const usable = [
    ...(here ?? []).filter((b) => count(b) > 0).map((b) => ({ ...b, away: false })),
    ...(away ?? []).filter((b) => count(b) > 0).map((b) => ({ ...b, away: true })),
  ];

  wrap.hidden = usable.length === 0;
  sel.innerHTML = usable.map((b) =>
    `<option value="${esc(b.id)}" data-away="${b.away ? "1" : ""}">` +
    `${esc(b.name || "Untitled")}${b.away ? " — not at the table yet" : ""}</option>`).join("");
}

/**
 * Writing a game out of a book, on the page where you will read it.
 *
 * Reading a book and writing a brief takes a model half a minute, and the
 * first version of this spent that half minute on the chooser with one line of
 * hint text changing — which is indistinguishable from nothing happening, and
 * was reported as the feature not working.
 *
 * So it goes to the storybook immediately and fills the page in as the answer
 * arrives. You are where you were going to end up, you can see it being
 * written, and the result is there to read over and change before it becomes
 * the game rather than after.
 */
$("#campBookGo").onclick = async () => {
  const sel = $("#campBook");
  const id = sel?.value;
  if (!id) return;

  /*
   * A book from the other room comes over first, because the game about to be
   * written binds itself to it — a campaign bound to a book the table cannot
   * see is a campaign with no world in its context.
   */
  if (sel.selectedOptions?.[0]?.dataset.away) {
    await api(`/lorebooks/${id}/world`, {
      method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ at: "here" }),
    }).catch(() => null);
    refreshLore?.();
  }

  await openStorybook(chatMeta);
  const fields = ["#camp_title", "#camp_premise", "#camp_theme", "#camp_opening"];
  for (const f of fields) { $(f).value = ""; $(f).disabled = true; }
  $("#camp_title").placeholder = "Reading the book…";
  $("#camp_premise").placeholder = "Writing a game inside it. This takes half a minute.";

  const out = await api("/campaigns/from-book", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ book_id: id, length: "short" }),
  }).catch((err) => ({ error: err?.message ?? "Could not write from that book." }));

  for (const f of fields) $(f).disabled = false;
  $("#camp_title").placeholder = "A Debt in Greywater";
  $("#camp_premise").placeholder =
    "Where everyone is, what the trouble is, and what nobody is saying.";

  if (out?.error) return fail(out.error);
  // Same page, now with the answer on it — rather than a second page appearing
  // underneath you once you have stopped looking.
  await openStorybook(chatMeta, out.campaign);
};

$("#campOwn").onclick = () => openStorybook(chatMeta);

/*
 * A whole one, in one press.
 *
 * It fills every field rather than the empty ones, so pressing it twice gives
 * you a second campaign instead of a chimera of the first two — and everything
 * it writes is ordinary text in ordinary boxes, so the next thing to do with a
 * dream you half like is edit it.
 *
 * The books you ticked are yours and are left alone; they are about your
 * library rather than about the story.
 */
/*
 * A few words, written out.
 *
 * The seed is whatever is in the situation box — the one field somebody with
 * half an idea will actually have typed in — and the title comes along if
 * there is one. What comes back lands in the same ordinary boxes, so the
 * result is a draft rather than a decision.
 */
$("#campWrite").onclick = async () => {
  const seed = [$("#camp_title").value.trim(), $("#camp_premise").value.trim()]
    .filter(Boolean).join(". ");
  if (!seed) {
    fail("Write a few words in the situation first — anything at all.");
    $("#camp_premise").focus();
    return;
  }
  const btn = $("#campWrite");
  btn.disabled = true;
  const said = $("#campWriteHint").textContent;
  $("#campWriteHint").textContent = "Thinking about it…";
  try {
    const { campaign } = await api("/campaigns/write", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seed, length: building.length }),
    });
    // The books ticked and the monsters typed by hand are the player's own
    // work and are not overwritten by a draft of the prose.
    openStorybook(chatMeta, {
      ...campaign,
      books: building.books,
      bestiary: [...new Set([...building.bestiary, ...campaign.bestiary])].slice(0, 12),
    });
  } catch (err) {
    fail(err?.message ?? "Could not write that.");
  } finally {
    btn.disabled = false;
    $("#campWriteHint").textContent = said;
  }
};

$("#campRoll").onclick = async () => {
  let dreamt;
  try { dreamt = await api("/campaigns/dream"); } catch { fail("Could not think of one."); return; }
  openStorybook(chatMeta, { ...dreamt, books: building?.books ?? [] });
};
$("#campBack").onclick = () => { $("#campBuild").hidden = true; $("#campPick").hidden = false; };
$("#campNone").onclick = () => settleCampaign(chatMeta.id, {});
$("#campBegin").onclick = () => {
  building.title = $("#camp_title").value.trim();
  building.premise = $("#camp_premise").value.trim();
  building.theme = $("#camp_theme").value.trim();
  building.opening = $("#camp_opening").value.trim();
  building.notes = $("#camp_notes").value.trim();
  building.books = [...$("#camp_books").querySelectorAll("input:checked")].map((i) => i.value);
  settleCampaign(chatMeta.id, { campaign: building });
};

/* ---- bringing somebody to the table ----------------------------------------
   The table starts empty on purpose: walking through the door and finding your
   whole library standing there is not going anywhere. So they come over one at
   a time, and coming over is additive — a character you play with in a story
   is still there afterwards, in that story, with every chat intact. */

let elsewhereCache = [];
/** Which list the picker is showing: the cast, or your own personas. */
let bringKind = "cast";

async function openBring(kind = "cast") {
  bringKind = kind;
  $("#bringSearch").value = "";
  $("#bringDialog").querySelector("h2").textContent =
    kind === "personas" ? "Bring one of your personas over"
    : kind === "lorebooks" ? "Bring a book to the table"
    : "Bring someone to the table";
  const from = { personas: "/personas/elsewhere", lorebooks: "/lorebooks/elsewhere" };
  try {
    elsewhereCache = await api(from[kind] ?? "/cast/elsewhere");
  } catch { elsewhereCache = []; }
  renderBring();
  $("#bringDialog").showModal();
}

function renderBring() {
  const q = ($("#bringSearch").value ?? "").trim().toLowerCase();
  const rows = elsewhereCache.filter((ch) =>
    !q || `${ch.name} ${ch.description ?? ""}`.toLowerCase().includes(q));
  const list = $("#bringList");
  list.innerHTML = rows.length
    ? ""
    : `<p class="hint">${elsewhereCache.length
        ? "Nobody matches that."
        : "Everybody you have is already here."}</p>`;
  // Capped rather than paged: a library of seven hundred is a scroll nobody
  // finishes, and the search above is the real way through it.
  for (const ch of rows.slice(0, 60)) {
    const b = document.createElement("button");
    b.className = "item withface";
    b.innerHTML = medallion(ch.avatar, ch.name) +
      `<span class="meta"><span class="t">${esc(ch.name)}</span>` +
      `<span class="s">${esc((ch.description ?? "").slice(0, 70)) || "No description"}</span></span>`;
    b.onclick = async () => {
      const where = { personas: "personas", lorebooks: "lorebooks" }[bringKind] ?? "characters";
      await api(`/${where}/${ch.id}/world`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ at: true }),
      });
      elsewhereCache = elsewhereCache.filter((x) => x.id !== ch.id);
      renderBring();
      if (bringKind === "personas") await refreshPersonas();
      else if (bringKind === "lorebooks") await refreshLore();
      else { await refreshCast(); await refreshChats(); }
      toast(bringKind === "lorebooks"
        ? `${ch.name} is on the table's shelf.`
        : `${ch.name} has pulled up a chair.`);
    };
    list.appendChild(b);
  }
  if (rows.length > 60) {
    list.insertAdjacentHTML("beforeend",
      `<p class="hint">${rows.length - 60} more — narrow it with the search.</p>`);
  }
}

$("#bringOverBtn").onclick = () => openBring("cast");
$("#bringMeBtn").onclick = () => openBring("personas");
$("#bringBookBtn").onclick = () => openBring("lorebooks");
$("#bringSearch").oninput = () => renderBring();
$("#bringDone").onclick = () => $("#bringDialog").close();

$("#castSearch").oninput = () => renderCast();
$("#castSearch").onkeydown = (e) => {
  if (e.key === "Escape") { $("#castSearch").value = ""; renderCast(); }
};

$("#newCharBtn").onclick = () => editChar(null);
$("#homeBtn").onclick = showSplash;

/**
 * The answer to an upload, whatever shape it arrives in.
 *
 * These posts all did `.then(x => x.json())`. A 500 answers with the plain
 * text "Internal Server Error", so json() threw, the rejection went unhandled,
 * and the hint sat on "Reading 1 file…" for ever — which is what a failed
 * import looked like from the outside: nothing at all.
 */
async function uploadResult(res, fallback = "The import failed.") {
  const body = await res.text().catch(() => "");
  let parsed = null;
  try { parsed = JSON.parse(body); } catch {}
  if (parsed && typeof parsed === "object") {
    return res.ok ? parsed : { error: parsed.error ?? fallback };
  }
  return { error: body.trim() ? `${fallback} (${body.trim().slice(0, 140)})` : fallback };
}

$("#cardFile").onchange = async (e) => {
  const files = [...e.target.files];
  if (!files.length) return;
  $("#importHint").textContent = `Reading ${files.length} file${files.length > 1 ? "s" : ""}…`;
  const fd = new FormData();
  files.forEach((f) => fd.append("files", f));
  const r = await uploadResult(await fetch("/api/import/characters", { method: "POST", body: fd }));

  const bits = [];
  if (r.error) bits.push(r.error);
  if (r.imported?.length) bits.push(`Brought in ${r.imported.length}: ${r.imported.join(", ")}.`);
  if (r.failed?.length)
    bits.push(`Could not read ${r.failed.map((f) => `${f.name} (${f.reason})`).join("; ")}`);
  $("#importHint").textContent = bits.join(" ") || "Nothing was imported.";
  e.target.value = "";
  refreshCast();
  if (!S.chatId) showSplash();
};
$("#emptyAction").onclick = () => {
  openDrawer();
  document.querySelector('.chainlink[data-tab="cast"]').click();
};

$("#charForm").addEventListener("submit", async (e) => {
  if (e.submitter?.value !== "save") return;
  const p = {
    name: $("#c_name").value,
    description: $("#c_description").value,
    personality: $("#c_personality").value,
    scenario: $("#c_scenario").value,
    first_message: $("#c_first").value,
  };
  // Only when the picker is shown: hidden, it has no list to choose from, and sending its empty value would wipe one.
  if ($("#c_voiceRow") && !$("#c_voiceRow").hidden) p.voice = $("#c_voice").value;
  p.carefulness = $("#c_carefulness").value;
  p.candour = $("#c_candour").value;
  if (!p.name.trim()) return;
  const r = await api(S.editing ? "/characters/" + S.editing : "/characters", {
    method: S.editing ? "PUT" : "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(p),
  });
  // A new card is made first; its settings go on it then (creating takes the five fields only).
  if (!S.editing && r?.id && (p.carefulness || p.candour))
    await api("/characters/" + r.id, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: p.name, carefulness: p.carefulness, candour: p.candour }) });
  await charFace.commit(S.editing ?? r.id);
  refreshCast();
  if (S.chatId) S.charAvatar = "";
});


/**
 * The preset currently overriding the sampling fields, if any.
 *
 * While one is active it wins over the stored settings for every field in
 * PRESET_FIELDS — so a Sampling panel that loaded and saved the global
 * settings was showing numbers the model never saw and writing numbers it
 * would go on ignoring. When a preset is active this panel reads and writes
 * *it* instead, and says so.
 */
let samplingPreset = null;

function paintSampling() {
  const n = (v) => Number(v || 0).toLocaleString();
  $("#v_max_tokens").textContent = `${n($("#max_tokens").value)} tokens`;
  const ctx = Number($("#context_tokens").value || 0);
  $("#v_context_tokens").textContent = ctx >= 1000
    ? `${(ctx / 1000).toFixed(ctx % 1000 ? 1 : 0)}k tokens`
    : `${ctx} tokens`;
  // Moving this slider moves the line, and a preset loading moves it too. This
  // is the one place both of those come through, so the line is redrawn here
  // rather than wired to the slider — which would have missed the preset.
  markCutoff();
}

/**
 * What the table has already decided for you.
 *
 * Tabletop mode runs on a preset of its own (src/tablepreset.ts), so some of
 * this page is being ignored while it is on — and there was nothing on screen
 * saying which part. Somebody could set a temperature at the table, watch it
 * do nothing, and reasonably conclude the setting was broken.
 *
 * Only the two fields TABLE_PRESET actually sets are locked, because only they
 * are actually overridden. withPreset copies across the fields a preset
 * defines and leaves the rest alone, so the context window, top-p, the
 * penalties, streaming and thinking are all still yours at the table — greying
 * those out to make a tidier block would be telling people a settings page
 * does not work when it does.
 *
 * The preset picker is locked too, and for the harder reason: its list still
 * loads, its card still draws, and none of it reaches a single reply.
 */
function paintTableLock() {
  const on = document.body.dataset.mode === "tabletop" && !!$("#tabletop_preset")?.checked;

  // Exactly the keys TABLE_PRESET declares. If it ever declares another, this
  // list has to grow with it or the page starts lying in the other direction.
  for (const id of ["temperature", "max_tokens"]) {
    const input = $("#" + id);
    if (!input) continue;
    input.disabled = on;
    input.closest("label")?.classList.toggle("notinuse", on);
  }

  const pick = $("#presetPick");
  if (pick) {
    pick.disabled = on;
    pick.closest("label")?.classList.toggle("notinuse", on);
  }
  $("#presetCard")?.classList.toggle("notinuse", on);
  // Managing the library — importing, renaming, deleting — is worth doing at
  // any time, so the fold below stays live. It is what a preset *does* that is
  // suspended here, not the list of them.
  if ($("#tableOverride")) $("#tableOverride").hidden = !on;
}

function showSamplingSource() {
  const el = $("#samplingSource");
  if (!el) return;
  el.textContent = samplingPreset
    ? `These are “${samplingPreset.name}”’s values. It is active, so it overrides ` +
      `your saved settings — editing here changes the preset.`
    : "No preset is active, so these are the values every reply uses.";
}

["max_tokens", "context_tokens"].forEach((f) => {
  $("#" + f).addEventListener("input", paintSampling);
});

$("#saveSampling").onclick = async () => {
  if (samplingPreset) {
    const patch = {};
    PRESET_FIELDS.forEach((f) => { const v = fieldValue(f); if (v !== undefined) patch[f] = v; });
    await api(`/presets/${samplingPreset.id}/sampling`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    Object.assign(samplingPreset.sampling, patch);
    await refreshPresets();
    $("#samplingHint").textContent = `Saved into “${samplingPreset.name}”.`;
  } else {
    await saveSettings();
    $("#samplingHint").textContent = "Settings saved.";
  }
  setTimeout(() => ($("#samplingHint").textContent = ""), 2500);
};

// ---- bulk selection -----------------------------------------------------

/**
 * Turns a list into a picker. In select mode the whole row toggles, shift
 * extends a range from the last row you touched, and ctrl/cmd toggles one
 * without moving that anchor — the conventions people already know from
 * file managers.
 */
function makeSelectable(listId, prefix, endpoint, refresh, noun) {
  let on = false;
  let anchor = -1;
  /*
   * A resolver rather than an id, because the lorebooks are drawn twice — as
   * a shelf and as a list — and bulk delete bound to the list alone was a set
   * of buttons that quietly did nothing whenever the shelf was showing.
   */
  const list = () => (typeof listId === "function" ? listId() : $("#" + listId));
  const boxes = () => [...list().querySelectorAll(".pick")];
  const chosen = () => boxes().filter((c) => c.checked).map((c) => c.dataset.id);

  function sync() {
    const n = chosen().length;
    const total = boxes().length;
    $("#" + prefix + "Count").textContent = n ? `${n} of ${total}` : "";
    $("#" + prefix + "Count").hidden = !on;
    $("#" + prefix + "Delete").hidden = !on || !n;
    $("#" + prefix + "All").hidden = false;
    // Only the cast list can start a group, and only from two or more.
    const group = $("#" + prefix + "Group");
    if (group) group.hidden = !on || n < 2;
    // Whatever else can be done to a selection — switch on, export, move.
    for (const b of document.querySelectorAll(`[data-batch="${prefix}"]`)) b.hidden = !on || !n;
    $("#" + prefix + "All").classList.toggle("on", n > 0 && n === total);
  }

  function setMode(next) {
    on = next;
    anchor = -1;
    paint();
    $("#" + prefix + "Select").classList.toggle("on", on);
    if (!on) boxes().forEach((c) => (c.checked = false));
    sync();
  }

  /**
   * Puts the picking class on whichever container is currently on screen.
   *
   * Called again after a redraw and after a view switch, because the shelf and
   * the list are two elements and only one of them is showing — marking the
   * one that was showing when picking started is how the checkboxes ended up
   * on the wrong view.
   */
  function paint() {
    /*
     * Clear it off both of the lorebooks' two views before marking the one
     * that is showing. Written as `$("#" + listId)` at first, which builds a
     * selector out of a function when listId is one, and querySelector throws
     * on that — taking the whole of select-all down with it, silently.
     */
    for (const el of [$("#loreShelf"), $("#loreList")]) el?.classList.remove("selecting");
    list()?.classList.toggle("selecting", on);
  }

  $("#" + prefix + "Select").onclick = () => setMode(!on);

  /**
   * Select-all is always available, and turns picking on by itself.
   *
   * It used to be hidden until the mode was on, which made the three icons an
   * order you had to know: select, then all, then the bin. Anyone who reached
   * for "select all" first clicked a hidden button, selected nothing, and
   * never saw the bin appear — a bulk delete that looked simply broken.
   */
  $("#" + prefix + "All").onclick = () => {
    if (!on) setMode(true);
    const all = boxes();
    const every = all.length > 0 && all.every((c) => c.checked);
    all.forEach((c) => (c.checked = !every));
    sync();
  };

  /*
   * Capture, so a row's own click handler never fires while picking — and on
   * the document rather than on the container, since which container this is
   * can change under it. The `on` guard is first, so this costs nothing at all
   * the rest of the time.
   */
  document.addEventListener("click", (e) => {
    if (!on) return;
    const here = list();
    if (!here) return;
    // A spine is its own wrapper; a list row has one around it.
    const wrap = e.target.closest(".rowwrap, .spine");
    if (!wrap || !here.contains(wrap)) return;

    const all = boxes();
    const box = wrap.querySelector(".pick");
    const i = all.indexOf(box);

    /*
     * Whether the tap landed on the box itself, which changes everything.
     *
     * A checkbox is toggled by the browser *before* the click event is
     * dispatched, so by the time this runs `checked` already holds the new
     * value — and toggling it again by hand put it straight back. Tapping the
     * row worked, because there is no activation there to undo; tapping the
     * box did nothing at all. With a mouse you hit the row and never notice.
     * On a phone the box is the obvious thing to aim at, and selection looked
     * completely broken.
     *
     * preventDefault is likewise only for the row: on the box it would cancel
     * the toggle the browser has already made.
     */
    const onBox = e.target === box;
    const want = onBox ? box.checked : !box.checked;
    if (!onBox) e.preventDefault();
    e.stopPropagation();

    if (e.shiftKey && anchor >= 0) {
      const [lo, hi] = i < anchor ? [i, anchor] : [anchor, i];
      for (let k = lo; k <= hi; k++) all[k].checked = want;
    } else {
      box.checked = want;
      if (!(e.ctrlKey || e.metaKey)) anchor = i;
    }
    sync();
  }, true);

  $("#" + prefix + "Delete").onclick = async () => {
    const ids = chosen();
    if (!ids.length) return;
    if (!(await ask(`Delete ${ids.length} ${noun}${ids.length > 1 ? "s" : ""}? They go to the bin, in Data, and can be put back from there.`))) return;
    const r = await api(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    await refresh();
    setMode(false);
    offerUndo(r, noun, ids.length);
  };

  setMode(false);
  // So a redraw or a change of view can put the picking state back.
  return { repaint: () => { paint(); sync(); }, off: () => setMode(false), isOn: () => on };
}

/**
 * A search box over a results list, shared by the new-group dialog and the
 * room dialog. Plain text in, a matching row's medallion+name out — a select
 * with hundreds of characters in it is a list nobody can actually search.
 */
function wirePicker(searchEl, resultsEl, candidates, onPick) {
  const render = () => {
    const q = searchEl.value.trim().toLowerCase();
    const matches = (q ? candidates.filter((c) => c.name.toLowerCase().includes(q)) : candidates).slice(0, 40);
    resultsEl.hidden = !q && !candidates.length;
    resultsEl.innerHTML = matches.length
      ? matches.map((c) =>
          `<button type="button" class="pickrow" data-id="${c.id}">${medallion(c.avatar, c.name)}<span>${esc(c.name)}</span></button>`,
        ).join("")
      : `<p class="hint">No one matches.</p>`;
    resultsEl.hidden = !q;
  };
  searchEl.oninput = render;
  searchEl.onfocus = render;
  resultsEl.onclick = (e) => {
    const row = e.target.closest("[data-id]");
    if (!row) return;
    searchEl.value = "";
    resultsEl.hidden = true;
    onPick(row.dataset.id);
  };
  render();
}

// ---- starting a group chat -------------------------------------------------
// One dialog, two doors in: the always-visible icon opens it empty, picking
// several characters first and tapping the group icon opens it pre-filled.
// Either way you can still add or drop anyone before the chat is created.

let ngPicked = [];   // [{id, name, avatar}]

function renderNgMembers() {
  const el = $("#ng_members");
  el.innerHTML = "";
  ngPicked.forEach((p, i) => {
    const row = document.createElement("div");
    row.className = "blockrow";
    row.innerHTML =
      `<div class="brow">${medallion(p.avatar, p.name)}<span class="b-fixed">${esc(p.name)}</span>` +
      `<span class="btools"><button type="button" class="bico danger" data-drop aria-label="Remove ${esc(p.name)}">&minus;</button></span></div>`;
    row.querySelector("[data-drop]").onclick = () => { ngPicked.splice(i, 1); renderNgMembers(); };
    el.appendChild(row);
  });
  $("#ng_hint").textContent = ngPicked.length < 2
    ? "Add at least two characters." : `${ngPicked.length} in the scene.`;
  $("#ng_create").disabled = ngPicked.length < 2;

  const here = new Set(ngPicked.map((p) => p.id));
  wirePicker($("#ng_search"), $("#ng_results"), allCharacters.filter((c) => !here.has(c.id)), (id) => {
    const c = allCharacters.find((x) => x.id === id);
    if (c) ngPicked.push(c);
    renderNgMembers();
  });
}

let allCharacters = [];
async function openNewGroup(preselected = []) {
  const cast = await api("/characters");
  allCharacters = Array.isArray(cast) ? cast : [];
  ngPicked = allCharacters.filter((c) => preselected.includes(c.id));
  $("#ng_title").value = "";
  $("#ng_scenario").value = "";
  $("#ng_search").value = "";
  renderNgMembers();
  $("#newGroupDialog").showModal();
}

$("#newGroupBtn").onclick = () => openNewGroup([]);

$("#newGroupForm").addEventListener("submit", async (e) => {
  if (e.submitter?.value !== "create" || ngPicked.length < 2) return;
  const r = await api("/chats/group", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      character_ids: ngPicked.map((p) => p.id),
      title: $("#ng_title").value,
      scenario: $("#ng_scenario").value,
    }),
  });
  if (r?.error) return void toast(r.error);
  await refreshChats();
  await refreshCast();
  openChat(r.id);
});

$("#castGroup").onclick = async () => {
  const ids = [...$("#castList").querySelectorAll(".pick")].filter((x) => x.checked).map((x) => x.dataset.id);
  if (ids.length < 2) return;
  openNewGroup(ids);
};

makeSelectable("castList", "cast", "/characters/delete",
  async () => { await refreshCast(); await showSplash(); }, "character");
makeSelectable("personaList", "persona", "/personas/delete",
  () => refreshPersonas(), "persona");
makeSelectable("chatList", "chat", "/chats/delete",
  async () => { await refreshChats(); await refreshCast(); }, "chat");

// A SillyTavern import brings in dozens of each of these at once, so both get
// the same treatment the cast already had: a filter, and a way to remove more
// than one without a confirm apiece.
loreSelection = makeSelectable(
  () => (loreAsList ? $("#loreList") : $("#loreShelf")),
  "lore", "/lorebooks/delete", refreshLore, "lorebook",
);

/**
 * Import lives with the other list controls now, not as a button underneath a
 * list six hundred rows long. The file inputs stay hidden and these open them.
 */
for (const [button, input] of [
  ["#loreImportBtn", "#loreImport"],
  ["#presetImportBtn", "#presetImport"],
  ["#regexImportBtn", "#regexImport"],
]) {
  const b = $(button);
  if (b) b.onclick = () => $(input).click();
}
makeSelectable("presetList", "preset", "/presets/delete", refreshPresets, "preset");

/**
 * The Regex's library. A card says what a spell does and where it
 * lands: `shown` for the display, `sent` for the prompt, the depth window if it
 * has one — "from 6 back" is what makes a context cleanup a cleanup rather
 * than a way to delete the scene you are in — and who it belongs to. A
 * preset's own spells are marked as resting while another preset is in use,
 * because a switch that is on and a spell that is not running look identical
 * otherwise.
 */
let regexFilter = "all";
/** Set once the selection helper is wired, further down; a redraw before then has nothing to repaint. */
let regexSelection = null;

function scriptMatchesFilter(r) {
  if (regexFilter === "enabled") return r.enabled;
  if (regexFilter === "disabled") return !r.enabled;
  if (regexFilter === "preset") return !!r.presetId;
  if (regexFilter === "shared") return !r.presetId;
  return true;
}

function visibleScripts() {
  const q = ($("#regexSearch")?.value ?? "").trim().toLowerCase();
  return regexScripts.filter((r) => scriptMatchesFilter(r) && (!q ||
    [r.name, r.source, r.presetName, r.find].some((v) => String(v || "").toLowerCase().includes(q))));
}

/** The little labels on a card, in the order a person reads them. */
function spellChips(r) {
  const chips = [];
  if (r.display) chips.push(["shown", ""]);
  if (r.prompt) chips.push(["sent", ""]);
  const who = [r.placement?.includes(1) ? "you" : null, r.placement?.includes(2) ? "replies" : null].filter(Boolean);
  chips.push([who.length ? who.join(" + ") : "nothing Hearth runs", who.length ? "" : "warn"]);
  if (r.minDepth !== null && r.minDepth !== undefined) chips.push([`from ${r.minDepth} back`, ""]);
  if (r.maxDepth !== null && r.maxDepth !== undefined) chips.push([`to ${r.maxDepth} back`, ""]);
  chips.push([r.presetId ? (r.presetName || "a preset") : "shared", r.presetId ? "owner" : "owner shared"]);
  if (!r.active) chips.push(["resting", "rest"]);
  if (!compileScript(r.find)) chips.push(["won't compile", "warn"]);
  return chips.map(([t, c]) => `<i class="${c}" title="${esc(t)}">${esc(t)}</i>`).join("");
}

function renderRegexList() {
  const el = $("#regexList");
  if (!el) return;
  const shown = visibleScripts();
  const q = ($("#regexSearch")?.value ?? "").trim();
  el.innerHTML = regexScripts.length
    ? (shown.length ? "" : `<p class="listempty">${q ? `No spell matches “${esc(q)}”.` : "No spells in this view."}</p>`)
    : `<p class="hint">No spells yet. Import a regex file or a preset that carries some, or write one.</p>`;

  shown.forEach((r) => {
    const row = document.createElement("div");
    row.className = "item spellcard" + (r.enabled ? "" : " off") + (r.active ? "" : " resting");
    row.dataset.id = r.id;
    row.innerHTML =
      `<span class="grip" title="Drag to reorder" aria-label="Drag to reorder" role="button">${ICON.grip}</span>` +
      `<span class="meta" data-open role="button" tabindex="0">` +
        `<span class="t">${esc(r.name || "Untitled")}</span>` +
        `<span class="chips small">${spellChips(r)}</span>` +
        `<code class="s mono">${esc(String(r.find || "").slice(0, 160))}</code>` +
      `</span>` +
      `<label class="switch" title="On or off"><input type="checkbox" data-toggle aria-label="Enabled"><span></span></label>` +
      `<button type="button" class="ico" data-menu title="More" aria-label="More for ${esc(r.name)}">${ICON.more}</button>`;
    row.querySelector("[data-toggle]").checked = !!r.enabled;

    row.addEventListener("change", async (e) => {
      if (!e.target.closest("[data-toggle]")) return;
      await api(`/regex/${encodeURIComponent(r.id)}/toggle`, { method: "POST" });
      await refreshRegex();
      rescript();
    });
    row.onclick = (e) => {
      if (e.target.closest("[data-menu]")) { e.stopPropagation(); return spellMenu(e.target.closest("[data-menu]"), r); }
      if (e.target.closest("[data-open]")) return openSpell(r);
    };
    row.querySelector("[data-open]").onkeydown = (e) => { if (e.key === "Enter") openSpell(r); };
    el.appendChild(rowShell(r.id, row));
  });
  regexSelection?.repaint();
}

function spellMenu(anchor, r) {
  const i = regexScripts.findIndex((x) => x.id === r.id);
  popMenu(anchor, [
    { label: "Edit", icon: ICON.edit, run: () => openSpell(r) },
    { label: "Test", icon: ICON.flask, run: () => openSpell(r, "test") },
    { label: "Duplicate", icon: ICON.copy, run: async () => {
      await api(`/regex/${encodeURIComponent(r.id)}/duplicate`, { method: "POST" });
      await refreshRegex();
      toast(`Copied. The copy starts switched off.`);
    } },
    i > 0 && { label: "Run earlier", icon: ICON.up, run: () => moveScript(r.id, -1) },
    i < regexScripts.length - 1 && { label: "Run later", icon: ICON.downArrow, run: () => moveScript(r.id, 1) },
    { label: r.presetId ? "Move or share…" : "Give to a preset…", icon: ICON.move, run: () => assignScripts([r.id]) },
    { label: "Export for SillyTavern", icon: ICON.down, run: () => exportScripts([r.id]) },
    { label: "Delete", icon: ICON.del, danger: true, run: async () => {
      if (!(await ask(`Delete the spell "${r.name}"?`))) return;
      const gone = await api("/regex/" + encodeURIComponent(r.id), { method: "DELETE" });
      await refreshRegex();
      rescript();
      offerUndo(gone, "spell");
    } },
  ]);
}

/** Saves a whole new order. Scripts run in it, so it is the order that matters. */
async function saveScriptOrder(ids) {
  await api("/regex/reorder", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  await refreshRegex();
  rescript();
}

async function moveScript(id, by) {
  const ids = regexScripts.map((r) => r.id);
  const at = ids.indexOf(id);
  const to = Math.max(0, Math.min(ids.length - 1, at + by));
  if (at < 0 || to === at) return;
  ids.splice(to, 0, ids.splice(at, 1)[0]);
  await saveScriptOrder(ids);
}

/**
 * A drag inside a filtered view moves the spell among the ones on screen. The
 * ones hidden by the filter keep their own places in the full order — they
 * are simply skipped over, as they were on screen.
 */
function reorderVisible(from, to) {
  const vis = visibleScripts().map((r) => r.id);
  const all = regexScripts.map((r) => r.id);
  const slots = vis.map((id) => all.indexOf(id));
  vis.splice(to, 0, vis.splice(from, 1)[0]);
  slots.forEach((slot, k) => { all[slot] = vis[k]; });
  return saveScriptOrder(all);
}

function exportScripts(ids) {
  const q = ids?.length ? `?ids=${ids.map(encodeURIComponent).join(",")}` : "";
  window.location.href = `/api/regex/export${q}`;
}

/** Hand some spells to a preset, or make them shared. */
async function assignScripts(ids) {
  if (!ids.length) return;
  const choice = await choose(
    ids.length === 1 ? "Who does this spell belong to?" : `Who do these ${ids.length} spells belong to?`,
    [
      { value: "", label: "Shared", hint: "Runs whatever preset is active." },
      ...presetsCache.map((p) => ({ value: p.id, label: p.name, hint: p.is_active ? "Active now" : "Runs only while this preset is active" })),
    ],
  );
  if (choice === null) return;
  const r = await api("/regex/assign", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids, presetId: choice || null }),
  });
  if (r?.error) return toast(r.error);
  await refreshRegex();
  rescript();
}

/**
 * A changed spell should change the thread already on screen — redrawn where
 * it stands. Reopening the chat did that too, and also closed the drawer and
 * jumped to the newest message, so on a phone every switch flipped in this
 * panel threw you out of it.
 */
let rescriptTimer = null;
function rescript() {
  clearTimeout(rescriptTimer);
  rescriptTimer = setTimeout(rethread, 300);
}
async function rethread() {
  const id = S.chatId;
  // A reply still arriving owns its own message; the next change redraws it.
  if (!id || S.generating) return;
  const got = await api("/chats/" + id).catch(() => null);
  if (!got?.messages || S.chatId !== id || S.generating) return;
  const scroller = $("#scroll");
  const at = scroller?.scrollTop ?? 0;
  const t = $("#thread");
  t.innerHTML = "";
  got.messages.forEach((m, i) => t.appendChild(messageEl(m, got.messages.length - 1 - i)));
  markCutoff();
  if (scroller) scroller.scrollTop = at;
}

$("#regexSearch").oninput = renderRegexList;
$("#regexFilter").onclick = (e) => {
  const b = e.target.closest("[data-filter]");
  if (!b) return;
  regexFilter = b.dataset.filter;
  for (const x of $("#regexFilter").children) x.classList.toggle("on", x === b);
  renderRegexList();
};
regexSelection = makeSelectable("regexList", "regex", "/regex/delete", async () => { await refreshRegex(); rescript(); }, "spell");
const pickedScripts = () => [...$("#regexList").querySelectorAll(".pick:checked")].map((c) => c.dataset.id);
const batchEnable = async (enabled) => {
  const ids = pickedScripts();
  if (!ids.length) return;
  await api("/regex/enable", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids, enabled }),
  });
  await refreshRegex();
  regexSelection.off();
  rescript();
  toast(`${ids.length} spell${ids.length > 1 ? "s" : ""} switched ${enabled ? "on" : "off"}.`);
};
$("#regexOnBatch").onclick = () => batchEnable(true);
$("#regexOffBatch").onclick = () => batchEnable(false);
$("#regexExportBatch").onclick = () => exportScripts(pickedScripts());
$("#regexMoveBatch").onclick = async () => { await assignScripts(pickedScripts()); regexSelection.off(); };
$("#regexExportAll").onclick = () => exportScripts([]);
$("#regexNew").onclick = () => openSpell(null);
$("#regexChamber").onclick = () => openSpell(null, "test");
dragSort($("#regexList"), ".rowwrap", ".grip", (from, to) => reorderVisible(from, to));

$("#regexImport").onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  if (!files.length) return;
  let total = 0;
  for (const f of files) {
    try {
      const json = JSON.parse(await f.text());
      const r = await api("/regex/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ scripts: json, source: f.name.replace(/\.json$/i, "") }),
      });
      if (r.imported) total += r.imported;
    } catch {}
  }
  $("#regexHint").textContent = total
    ? `Imported ${total} spell${total === 1 ? "" : "s"}, shared. Give them to a preset from each one's menu.`
    : "No regex scripts in those files.";
  await refreshRegex();
  // A newly imported display script should change the thread already on screen.
  rescript();
};

$("#loreSearch").oninput = renderLoreList;
$("#loreView").onclick = () => setLoreView(!loreAsList);
// Remembered from last time, and applied before anything is drawn.
setLoreView(loreAsList);

// Opening a chat from anywhere should leave the splash behind.


/**
 * A checkbox cannot live inside a <button> — that is invalid HTML and browsers
 * either drop it or let the button eat its clicks. So the row is a wrapper
 * holding the checkbox and the button side by side.
 */
function rowShell(id, button) {
  const wrap = document.createElement("div");
  wrap.className = "rowwrap";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.className = "pick";
  box.dataset.id = id;
  box.setAttribute("aria-label", "Select");
  wrap.append(box, button);
  return wrap;
}

// ---- presets ------------------------------------------------------------

const PRESET_FIELDS = [
  "temperature", "max_tokens", "context_tokens",
  "top_p", "min_p", "repetition_penalty", "frequency_penalty", "presence_penalty",
  "stream", "reasoning_effort",
];

/** The last list the server sent, so the search box costs no request. */
let presetsCache = [];

const presetData = (p) => { try { return JSON.parse(p?.data || "{}") ?? {}; } catch { return {}; } };

async function refreshPresets() {
  const list = await api("/presets");
  if (!Array.isArray(list)) return;
  presetsCache = list;
  renderPresetList();
  renderBlocksPick();
  // A list that is not mid-edit follows the preset it shows; one with unsaved
  // changes stays exactly as it is until they are saved or thrown away.
  if (!blocksDirty) loadBlocks();
  if (presetView === "generation") paintKept();
  if (typeof keepWhich === "function") keepWhich();
}

/*
 * The four views. Library, Generation and Prompt blocks are panes of the
 * Presets panel; the Regex is the Regex panel, which carries the same strip
 * so the four read as one place whichever way you came in.
 */
let presetView = "library";

function showPresetView(view) {
  if (view === "grimoire") {
    if ($('[data-panel="regex"]').hidden) pickPanel("regex");
  } else {
    presetView = view;
    if ($('[data-panel="presets"]').hidden) pickPanel("presets");
    for (const pane of document.querySelectorAll("[data-pview-pane]")) pane.hidden = pane.dataset.pviewPane !== view;
    if (view === "generation") paintKept();
    if (view === "blocks") { renderBlocksPick(); if (!blocksDirty) loadBlocks(); }
    $('[data-panel="presets"]').scrollTop = 0;
  }
  // Reached from outside the drawer too, so bring the drawer with it.
  if (!panelShowing()) showPanel();
  paintPresetViews();
}

function paintPresetViews() {
  const regexUp = !$('[data-panel="regex"]').hidden;
  for (const b of document.querySelectorAll("[data-pview]")) {
    const here = regexUp ? b.dataset.pview === "grimoire" : b.dataset.pview === presetView;
    b.classList.toggle("on", here);
    b.setAttribute("aria-current", here ? "page" : "false");
    // Unsaved blocks are easy to walk away from; the strip says they are waiting.
    b.classList.toggle("dirty", b.dataset.pview === "blocks" && blocksDirty);
  }
}

for (const b of document.querySelectorAll("[data-pview]")) b.onclick = () => showPresetView(b.dataset.pview);
// The rail and the chain land on whichever view was showing last.
for (const b of document.querySelectorAll('.chainlink[data-tab="presets"], .raillink[data-tab="presets"], .chainlink[data-tab="regex"], .raillink[data-tab="regex"]')) {
  b.addEventListener("click", paintPresetViews);
}

/**
 * The dropdown at the top of the Library, and the card under it.
 *
 * Switching preset is the common act and takes one tap; the cards below are
 * for managing them, each with its own menu.
 */
function renderPresetPick() {
  const sel = $("#presetPick");
  if (!sel) return;
  const active = presetsCache.find((p) => p.is_active);
  sel.innerHTML =
    `<option value="">No preset — use your saved values</option>` +
    presetsCache.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
  sel.value = active ? active.id : "";

  const card = $("#presetCard");
  if (!card) return;
  if (!active) {
    card.innerHTML = `<p class="hint">Nothing is overriding your saved generation settings.</p>`;
    return;
  }
  const d = presetData(active);
  const blocks = Array.isArray(d.blocks) ? d.blocks : [];
  const on = blocks.filter((b) => b.enabled).length;
  const spells = regexScripts.filter((r) => r.presetId === active.id).length;
  const bit = (label, value) =>
    value === undefined || value === "" ? "" : `<span class="pstat"><em>${label}</em>${esc(String(value))}</span>`;
  card.innerHTML =
    `<div class="pname">${esc(active.name)}</div>` +
    `<div class="pstats">` +
      bit("temp", d.temperature) + bit("top-p", d.top_p) +
      bit("reply", d.max_tokens) + bit("context", d.context_tokens) +
      bit("stream", d.stream === undefined ? undefined : d.stream === "0" ? "off" : "on") +
      bit("thinking", d.reasoning_effort) +
      (blocks.length ? `<span class="pstat"><em>blocks</em>${on} of ${blocks.length} on</span>` : "") +
      (spells ? `<span class="pstat"><em>regex</em>${spells}</span>` : "") +
    `</div>` +
    `<div class="prow">` +
      `<button class="ghost" data-go="generation">Generation</button>` +
      `<button class="ghost" data-go="blocks">Prompt blocks</button>` +
      `<button class="ghost" data-go="grimoire">Regex</button>` +
    `</div>`;
  card.onclick = (e) => {
    const go = e.target.closest("[data-go]")?.dataset.go;
    if (!go) return;
    if (go === "blocks") return openBlocks(active);
    if (go === "grimoire") return showSpellsOf(active);
    showPresetView(go);
  };
}

$("#presetPick")?.addEventListener("change", async (e) => {
  await usePreset(e.target.value || null);
});

async function usePreset(id) {
  await api(id ? `/presets/${id}/activate` : "/presets/none", { method: "POST" });
  await refreshPresets();
  // Which preset is active decides what the generation fields show and save
  // to, and which preset's spells are awake.
  await loadSettings();
  await refreshRegex();
  rescript();
}

/** The Regex, narrowed to one preset's spells. */
function showSpellsOf(p) {
  showPresetView("grimoire");
  regexFilter = "preset";
  for (const x of $("#regexFilter").children) x.classList.toggle("on", x.dataset.filter === "preset");
  $("#regexSearch").value = p.name;
  renderRegexList();
}

const PRESET_SORT = {
  name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  recent: (a, b) => (b.created_at ?? 0) - (a.created_at ?? 0),
  blocks: (a, b) => (presetData(b).blocks?.length ?? 0) - (presetData(a).blocks?.length ?? 0),
};

/** Drawn from the cache, so typing in the search box costs no request. */
function renderPresetList() {
  const list = presetsCache;
  const el = $("#presetList");
  const q = ($("#presetSearch")?.value ?? "").trim().toLowerCase();
  const sort = PRESET_SORT[$("#presetSort")?.value] ?? PRESET_SORT.name;
  // The active one leads whatever the sort, as it always has.
  const shown = (q ? list.filter((p) => p.name.toLowerCase().includes(q)) : [...list])
    .sort((a, b) => (b.is_active - a.is_active) || sort(a, b));

  el.innerHTML = list.length
    ? (shown.length ? "" : `<p class="listempty">No preset matches “${esc(q)}”.</p>`)
    : `<p class="hint">No presets yet. Import one from SillyTavern, or save the current values as one.</p>`;

  shown.forEach((p) => {
    const d = presetData(p);
    const row = document.createElement("div");
    row.className = "item pcard" + (p.is_active ? " active" : "");
    const blocks = Array.isArray(d.blocks) ? d.blocks : [];
    const spells = regexScripts.filter((r) => r.presetId === p.id).length;
    const summary = [
      d.temperature !== undefined && d.temperature !== "" ? `temp ${d.temperature}` : null,
      d.max_tokens !== undefined && d.max_tokens !== "" ? `${d.max_tokens} out` : null,
      blocks.length ? `${blocks.filter((b) => b.enabled).length}/${blocks.length} blocks` : null,
      spells ? `${spells} regex script${spells > 1 ? "s" : ""}` : null,
      d.st ? "from SillyTavern" : null,
    ].filter(Boolean).join(" · ");
    row.innerHTML =
      `<span class="meta" data-use role="button" tabindex="0">` +
        `<span class="t">${esc(p.name)}</span>` +
        `<span class="s">${p.is_active ? `<b class="activebadge">Active</b> ` : ""}${esc(summary || "no values of its own")}</span>` +
      `</span>` +
      `<button type="button" class="ico" data-menu title="More" aria-label="More for ${esc(p.name)}">${ICON.more}</button>`;
    row.onclick = async (e) => {
      if (e.target.closest("[data-menu]")) { e.stopPropagation(); return presetMenu(e.target.closest("[data-menu]"), p); }
      if (e.target.closest("[data-use]") && !p.is_active) await usePreset(p.id);
    };
    el.appendChild(rowShell(p.id, row));
  });
  renderPresetPick();
}

function presetMenu(anchor, p) {
  const d = presetData(p);
  popMenu(anchor, [
    !p.is_active && { label: "Use this preset", icon: ICON.tick, run: () => usePreset(p.id) },
    { label: "Prompt blocks", icon: ICON.role, run: () => openBlocks(p) },
    { label: "Regex", icon: ICON.code, run: () => showSpellsOf(p) },
    { label: "Rename", icon: ICON.edit, run: async () => {
      const name = await askFor("Rename this preset", p.name);
      if (!name?.trim() || name.trim() === p.name) return;
      const r = await api(`/presets/${p.id}/rename`, {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.trim() }),
      });
      if (r?.error) return toast(r.error);
      await refreshPresets();
      await refreshRegex();
    } },
    { label: "Duplicate", icon: ICON.copy, run: async () => {
      const r = await api(`/presets/${p.id}/duplicate`, { method: "POST" });
      if (r?.error) return toast(r.error);
      await refreshPresets();
      await refreshRegex();
      toast(`Made “${r.name}”. It is not in use until you choose it.`);
    } },
    { label: "Load its values into the fields", icon: ICON.down, run: () => {
      PRESET_FIELDS.forEach((f) => { if (d[f] !== undefined) setField(f, d[f]); });
      paintSampling();
      showPresetView("generation");
      $("#samplingHint").textContent = `Loaded “${p.name}” into the fields. Save to keep them.`;
    } },
    { label: "Export for SillyTavern", icon: ICON.down, run: () => { window.location.href = `/api/presets/${p.id}/export`; } },
    { label: "Export as a Hearth file", icon: ICON.down, run: () => { window.location.href = `/api/presets/${p.id}/export?format=hearth`; } },
    { label: "Delete", icon: ICON.del, danger: true, run: async () => {
      if (!(await ask(`Delete the preset "${p.name}"?`))) return;
      const r = await api("/presets/" + p.id, { method: "DELETE" });
      await refreshPresets();
      await refreshRegex();
      offerUndo(r, "preset");
    } },
  ]);
}

$("#presetSearch").oninput = renderPresetList;
$("#presetSort").onchange = renderPresetList;

async function saveValuesAsPreset() {
  const name = await askFor("Name this preset");
  if (!name?.trim()) return;
  const data = {};
  PRESET_FIELDS.forEach((f) => { const v = fieldValue(f); if (v !== undefined) data[f] = v; });
  await api("/presets", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: name.trim(), data }),
  });
  await refreshPresets();
  toast(`Saved “${name.trim()}”.`);
}
$("#savePresetBtn").onclick = saveValuesAsPreset;
$("#presetNew").onclick = saveValuesAsPreset;

/**
 * The active preset's SillyTavern compatibility (requirements 1, 3, 4), for the Generation view: what its macros could
 * not do, what a Hearth copy lacks and the file that adds it, how its variables roll back, and everything it carried
 * that Hearth keeps but does not use.
 */
function compatWarnings(c) {
  const why = { unknown: "not a macro Hearth knows", invalid: "used wrongly", unsupported: "needs something Hearth has not got" };
  const lines = (c.warnings || []).map((w) => `<li><span class="mono">${esc(w.macro)}</span> in “${esc(w.block)}”: ${esc(why[w.kind] || w.kind)}${w.detail ? ` (${esc(w.detail)})` : ""}</li>`);
  for (const l of c.limits || []) lines.push(`<li>${esc(l)}</li>`);
  return lines.length ? `<ul class="hint">${lines.join("")}</ul>` : `<p class="hint">Every macro in it is one Hearth can do.</p>`;
}

async function paintKept() {
  const fold = $("#keptFold");
  const active = presetsCache.find((p) => p.is_active);
  if (!fold) return;
  const kind = active ? (active.st_kind || (presetData(active).st ? "original" : "none")) : "none";
  if (kind === "none") { fold.hidden = true; return; }
  fold.hidden = false;
  const c = await api(`/presets/${active.id}/compat`);
  if (!c || c.error) return;
  $("#compatKind").textContent = c.kind === "original"
    ? "Imported from SillyTavern's own file."
    : "A Hearth copy of a SillyTavern preset: recognised by its macros, and treated as the SillyTavern preset it is.";
  $("#compatWarn").innerHTML = compatWarnings(c);
  $("#compatCopy").hidden = c.kind !== "recognised";
  $("#compatHave").innerHTML = (c.recovered || []).map((x) => `<li>${esc(x)}</li>`).join("");
  $("#compatNeed").innerHTML = (c.needsOriginal || []).map((x) => `<li>${esc(x)}</li>`).join("");
  const kept = c.kind === "original" ? await api(`/presets/${active.id}/kept`) : [];
  $("#keptWrap").hidden = !Array.isArray(kept) || !kept.length;
  const show = (v) => {
    const t = typeof v === "string" ? v : JSON.stringify(v);
    return t.length > 120 ? t.slice(0, 117) + "…" : t;
  };
  if (Array.isArray(kept)) $("#keptList").innerHTML = kept.map((k) =>
    `<dt class="mono">${esc(k.key)}</dt><dd class="mono">${esc(show(k.value))}</dd>`).join("");
}

$("#compatFile").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  const active = presetsCache.find((p) => p.is_active);
  if (!f || !active) return;
  const fd = new FormData();
  fd.append("file", f);
  const r = await uploadResult(await fetch(`/api/presets/${active.id}/original`, { method: "POST", body: fd }));
  if (r.error) return toast(r.error);
  toast(`Attached. ${r.matched} prompts matched${r.onlyHere.length ? `; ${r.onlyHere.length} were added in Hearth and stay` : ""}${r.onlyThere.length ? `; ${r.onlyThere.length} in the file are not in this copy and stay out` : ""}.`);
  await refreshPresets();
  paintKept();
};

$("#presetImport").onchange = async (e) => {
  const files = [...e.target.files];
  if (!files.length) return;
  const fd = new FormData();
  files.forEach((f) => fd.append("files", f));
  const r = await uploadResult(await fetch("/api/import/presets", { method: "POST", body: fd }));
  e.target.value = "";
  $("#presetHint").textContent = r.imported
    ? `Brought in ${r.imported.length}: ${r.imported.join(", ")}. Any spells they carried are theirs, and wake when they are used.`
    : r.error;
  // What a SillyTavern preset's macros cannot do, said now rather than found later in the prompt viewer (requirement 4).
  const flagged = (r.checks || []).filter((c) => (c.warnings || []).length || (c.limits || []).length);
  const box = $("#presetCheck");
  box.hidden = !flagged.length;
  box.innerHTML = flagged.map((c) => `<p class="hint"><b>${esc(c.name)}</b>: SillyTavern compatibility</p>${compatWarnings(c)}`).join("") +
    (flagged.length ? `<p class="hint">This stays in Generation, under SillyTavern compatibility, while the preset is in use.</p>` : "");
  await refreshPresets();
  await refreshRegex();
  refreshLore();
};

// ---- prompt blocks -------------------------------------------------------
// An ordered list of named pieces a preset contributes to every prompt. It
// is edited as a draft: nothing is written until Save, and the draft survives
// leaving the view, so a half-finished reorder is not lost to a stray tap.

let editing = null;   // { id, name, data } of the preset whose blocks are showing
let blocks = [];
let blocksDirty = false;

const ROLE_DOT = { system: "sys", user: "usr", assistant: "asst" };

/**
 * Markers stand in for pieces Hearth assembles rather than text you typed, so
 * a preset is an ordering of the whole prompt. They have nothing to edit — only
 * a place in the list and a switch.
 */
/*
 * Character first, then the framing. The same order as DEFAULT_PARTS in
 * src/prompt.ts, and for the same reason — see the comment there. These two
 * lists have to agree: this one is what a new preset is built from and what
 * the blocks editor shows, and that one is what a chat with no preset sends.
 */
const MARKER_LABEL = {
  worldInfoBefore: "Lore · before",
  charDescription: "Character",
  main: "Framing",
  charPersonality: "Personality",
  scenario: "Scene",
  personaDescription: "Your persona",
  dialogueExamples: "Example dialogue",
  worldInfoAfter: "Lore · after",
  authorsNote: "Author's note",
  chatHistory: "The conversation",
  jailbreak: "Card instructions",
};
const DEFAULT_ORDER = Object.keys(MARKER_LABEL);
/**
 * Hearth's optional places (A11): not in the default list, so a preset without them sends each after the
 * conversation as always. Added from "Add a block", removable like any block of your own.
 */
const HEARTH_MARKER_LABEL = { hearthWorld: "Story World", hearthTable: "Who is playing", hearthScene: "The planned scene" };
const markerLabel = (m) => MARKER_LABEL[m] || HEARTH_MARKER_LABEL[m] || m;
const defaultBlocks = () =>
  DEFAULT_ORDER.map((marker) => ({ id: marker, name: marker, role: "system", content: "", enabled: true, marker }));

/** "main" and "jailbreak" carry text of their own; the rest are filled in by Hearth. */
const isPlaceholder = (b) => !!b.marker && b.marker !== "main" && b.marker !== "jailbreak";

/** Close enough to plan a prompt by. Real counts depend on the model's tokenizer. */
const roughTokens = (text) => Math.ceil(String(text || "").length / 4);

function setBlocksDirty(on) {
  blocksDirty = on;
  $("#blocksBar").hidden = !on;
  paintPresetViews();
}
addEventListener("beforeunload", (e) => { if (blocksDirty) { e.preventDefault(); e.returnValue = ""; } });

function renderBlocksPick() {
  const sel = $("#blocksPick");
  if (!sel) return;
  const want = editing?.id ?? presetsCache.find((p) => p.is_active)?.id ?? presetsCache[0]?.id ?? "";
  sel.innerHTML = presetsCache.map((p) =>
    `<option value="${esc(p.id)}">${esc(p.name)}${p.is_active ? " (active)" : ""}</option>`).join("");
  sel.value = want;
  sel.closest("label").hidden = !presetsCache.length;
}

/** Loads a preset's list into the draft: the one being edited, else the active one. */
function loadBlocks(id = editing?.id) {
  const p = presetsCache.find((x) => x.id === id) ?? presetsCache.find((x) => x.is_active) ?? presetsCache[0] ?? null;
  $("#blocksNone").hidden = !!p;
  $("#addBlockBtn").hidden = !p;
  $("#blocksResting").hidden = !p || !!p.is_active;
  if (!p) { editing = null; blocks = []; $("#blockList").innerHTML = ""; setBlocksDirty(false); return; }
  const data = presetData(p);
  editing = { id: p.id, name: p.name, data };
  // A preset with no list of its own is shown the default pipeline, so the
  // first thing you see is what it is actually sending rather than a blank.
  blocks = Array.isArray(data.blocks) && data.blocks.length
    ? data.blocks.map((b) => ({ ...b }))
    : defaultBlocks();
  if ($("#blocksPick")) $("#blocksPick").value = p.id;
  setBlocksDirty(false);
  renderBlocks();
}

/** From anywhere: the Prompt blocks view, showing this preset. */
async function openBlocks(p) {
  if (blocksDirty && editing?.id !== p.id &&
      !(await askDialog({ title: `Discard your unsaved changes to “${editing.name}”'s blocks?`, confirmLabel: "Discard" }))) {
    return showPresetView("blocks");
  }
  editing = { id: p.id };
  blocksDirty = false;
  showPresetView("blocks");
  loadBlocks(p.id);
}

$("#blocksPick").onchange = async (e) => {
  const id = e.target.value;
  if (blocksDirty && !(await askDialog({ title: `Discard your unsaved changes to “${editing.name}”'s blocks?`, confirmLabel: "Discard" }))) {
    e.target.value = editing.id;
    return;
  }
  loadBlocks(id);
};

/** SillyTavern's own settings for a block, if the preset came with any. */
function stPromptFor(id) {
  const list = editing?.data?.st?.prompts;
  return Array.isArray(list) ? list.find((x) => x && (x.identifier ?? x.name) === id) : null;
}

function renderBlocks() {
  const el = $("#blockList");
  el.innerHTML = "";
  if (!editing) return;
  if (!blocks.length) {
    el.innerHTML = `<p class="hint">No blocks yet. Add one to extend every prompt this preset is active for.</p>`;
    return;
  }
  blocks.forEach((b, i) => {
    const fixed = isPlaceholder(b);
    const row = document.createElement("div");
    row.className = "blockcard" + (b.enabled ? "" : " off") + (b.marker ? " marker" : "");
    const label = b.marker ? markerLabel(b.marker) : "";
    const title = b.marker && (b.name === b.marker || !b.name) ? label : b.name;
    const size = fixed
      ? `built in · ${label}`
      : `${b.role} · ${b.content.length.toLocaleString()} chars · ≈${roughTokens(b.content).toLocaleString()} tokens`;
    row.innerHTML =
      `<span class="grip" title="Drag to reorder" aria-label="Drag to reorder" role="button">${ICON.grip}</span>` +
      `<span class="bdot ${b.marker ? "mark" : ROLE_DOT[b.role] || "sys"}" aria-hidden="true"></span>` +
      `<span class="meta" data-open role="button" tabindex="0">` +
        `<span class="t"></span>` +
        `<span class="s">${esc(size)}</span>` +
      `</span>` +
      `<label class="switch" title="On or off"><input type="checkbox" class="b-on" aria-label="Enabled"><span></span></label>` +
      `<button type="button" class="ico" data-menu title="More" aria-label="More">${ICON.more}</button>`;
    // Assigned, never interpolated — a quote in a name would break out of it.
    row.querySelector(".t").textContent = title || `Block ${i + 1}`;
    row.querySelector(".b-on").checked = b.enabled;
    row.querySelector(".b-on").onchange = (e) => {
      b.enabled = e.target.checked;
      row.classList.toggle("off", !b.enabled);
      setBlocksDirty(true);
    };
    row.onclick = (e) => {
      if (e.target.closest("[data-menu]")) { e.stopPropagation(); return blockMenu(e.target.closest("[data-menu]"), i); }
      if (e.target.closest("[data-open]")) openBlock(i);
    };
    row.querySelector("[data-open]").onkeydown = (e) => { if (e.key === "Enter") openBlock(i); };
    el.appendChild(row);
  });
}

function moveBlock(from, to) {
  to = Math.max(0, Math.min(blocks.length - 1, to));
  if (from === to) return;
  blocks.splice(to, 0, blocks.splice(from, 1)[0]);
  setBlocksDirty(true);
  renderBlocks();
}

function blockMenu(anchor, i) {
  const b = blocks[i];
  popMenu(anchor, [
    { label: "Open", icon: ICON.edit, run: () => openBlock(i) },
    i > 0 && { label: "Move up", icon: ICON.up, run: () => moveBlock(i, i - 1) },
    i < blocks.length - 1 && { label: "Move down", icon: ICON.downArrow, run: () => moveBlock(i, i + 1) },
    i > 0 && { label: "Move to the top", icon: ICON.up, run: () => moveBlock(i, 0) },
    i < blocks.length - 1 && { label: "Move to the bottom", icon: ICON.downArrow, run: () => moveBlock(i, blocks.length - 1) },
    !b.marker && { label: "Duplicate", icon: ICON.copy, run: () => {
      blocks.splice(i + 1, 0, { ...b, id: crypto.randomUUID(), name: `${b.name} (copy)` });
      setBlocksDirty(true);
      renderBlocks();
    } },
    (!b.marker || HEARTH_MARKER_LABEL[b.marker]) && { label: "Remove", icon: ICON.del, danger: true, run: async () => {
      if (!(await ask(`Remove the block "${b.marker ? markerLabel(b.marker) : b.name}"? It is gone once you save.`))) return;
      blocks.splice(i, 1);
      setBlocksDirty(true);
      renderBlocks();
    } },
  ]);
}

dragSort($("#blockList"), ".blockcard", ".grip", (from, to) => moveBlock(from, to));

function addOwnBlock() {
  blocks.push({
    id: crypto.randomUUID(),
    name: `Block ${blocks.length + 1}`,
    role: "system",
    content: "",
    enabled: true,
  });
  setBlocksDirty(true);
  renderBlocks();
  openBlock(blocks.length - 1);
}

$("#addBlockBtn").onclick = (e) => {
  // Your own text, or one of Hearth's places not yet in the list. Placed before the conversation, where a place
  // means something; moved like any block.
  const free = Object.keys(HEARTH_MARKER_LABEL).filter((m) => !blocks.some((b) => b.marker === m));
  if (!free.length) return addOwnBlock();
  popMenu(e.currentTarget, [
    { label: "Your own text", icon: ICON.edit, run: addOwnBlock },
    ...free.map((m) => ({ label: `Place for ${HEARTH_MARKER_LABEL[m]}`, icon: ICON.grip, run: () => {
      const seam = blocks.findIndex((b) => b.marker === "chatHistory");
      blocks.splice(seam === -1 ? blocks.length : seam, 0, { id: m, name: m, role: "system", content: "", enabled: true, marker: m });
      setBlocksDirty(true);
      renderBlocks();
    } })),
  ]);
};

$("#blocksRevert").onclick = async () => {
  if (!(await askDialog({ title: "Throw away your changes to these blocks?", confirmLabel: "Discard" }))) return;
  loadBlocks(editing?.id);
};

$("#blocksSave").onclick = async () => {
  if (!editing) return;
  // An empty block would be dropped on the way in anyway; say so, and drop it
  // here, so what you see saved is what the server kept.
  const empty = blocks.filter((b) => !b.marker && !b.content.trim());
  if (empty.length && !(await askDialog({
    title: `${empty.length} block${empty.length > 1 ? "s have" : " has"} no text and will be left out. Save anyway?`,
    confirmLabel: "Save",
  }))) return;
  const keep = blocks.filter((b) => b.marker || b.content.trim());
  const r = await api("/presets/" + editing.id, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: editing.name, data: { ...editing.data, blocks: keep } }),
  });
  if (r?.error) return toast(r.error);
  setBlocksDirty(false);
  await refreshPresets();
  toast(keep.length ? `Saved ${keep.length} block${keep.length > 1 ? "s" : ""}.` : "Blocks cleared.");
};

/* One block, full screen. Edits a copy; Done writes it into the draft. */
let blockAt = -1;
let blockBefore = "";

function readBlockForm(b) {
  const out = { ...b, enabled: $("#bd_on").checked, role: $("#bd_role").value };
  if (!b.marker || !isPlaceholder(b)) out.name = $("#bd_name").value;
  if (!isPlaceholder(b)) out.content = $("#bd_text").value;
  return out;
}

function openBlock(i) {
  const b = blocks[i];
  if (!b) return;
  blockAt = i;
  const fixed = isPlaceholder(b);
  $("#bd_name").value = b.name;
  $("#bd_name").readOnly = fixed;
  $("#bd_role").value = b.role;
  $("#bd_on").checked = b.enabled;
  $("#bd_text").value = b.content;
  $("#bd_textRow").hidden = fixed;
  $("#bd_marker").hidden = !b.marker;
  $("#bd_marker").textContent = fixed
    ? HEARTH_MARKER_LABEL[b.marker]
      ? `${markerLabel(b.marker)}: Hearth puts it here instead of after the conversation. Switched off, or not in the list, it goes after the conversation as usual.`
      : `${markerLabel(b.marker)}: Hearth fills this in from the chat. It has no text of its own — only a place in the list and a switch.`
    : b.marker === "main"
      ? `${MARKER_LABEL.main}: SillyTavern's Main Prompt, with text you write. Left empty, Hearth's own framing is sent. ` +
        `A card with its own system prompt takes its place, unless this preset says otherwise.`
      : `${MARKER_LABEL.jailbreak}: SillyTavern's Post-History Instructions, with text you write, sent after the conversation. ` +
        `A card with its own post-history instructions takes its place, unless this preset says otherwise.`;
  const st = stPromptFor(b.id);
  const injected = st && Number(st.injection_position) === 1;
  $("#bd_inject").hidden = !injected;
  if (injected) {
    $("#bd_inject").textContent =
      `In SillyTavern this block is placed ${st.injection_depth ?? 4} messages from the end of the chat. ` +
      `Hearth places it by its position in this list; the depth is kept and goes back out on export.`;
  }
  paintBlockCount();
  blockBefore = JSON.stringify(readBlockForm(b));
  $("#blockDialog").showModal();
  if (!fixed) $("#bd_text").focus({ preventScroll: true });
}

function paintBlockCount() {
  const t = $("#bd_text").value;
  $("#bd_count").textContent = `${t.length.toLocaleString()} chars · ≈${roughTokens(t).toLocaleString()} tokens`;
}
$("#bd_text").addEventListener("input", paintBlockCount);

$("#bd_done").onclick = () => {
  const b = blocks[blockAt];
  if (b) {
    const next = readBlockForm(b);
    if (JSON.stringify(next) !== blockBefore) {
      blocks[blockAt] = next;
      setBlocksDirty(true);
      renderBlocks();
    }
  }
  $("#blockDialog").close();
};

async function leaveBlock() {
  const b = blocks[blockAt];
  if (b && JSON.stringify(readBlockForm(b)) !== blockBefore &&
      !(await askDialog({ title: "Discard the changes to this block?", confirmLabel: "Discard" }))) return;
  $("#blockDialog").close();
}
$("#bd_back").onclick = leaveBlock;
// Escape and the system back gesture arrive as a cancel; they get the same question.
$("#blockDialog").addEventListener("cancel", (e) => { e.preventDefault(); leaveBlock(); });

// ---- the spell editor ----------------------------------------------------
// One regex script, full screen, in parts: the spell itself, where it works,
// how it transforms, the conditions on it, the raw SillyTavern JSON, and a test
// chamber that runs it through the server's own engine. Edits a copy; nothing
// is written until Save.

/** Mirrors src/regex.ts: the fields SillyTavern writes, so anything else can be kept aside. */
const ST_SCRIPT_KEYS = new Set([
  "id", "scriptName", "findRegex", "replaceString", "trimStrings", "placement",
  "disabled", "markdownOnly", "promptOnly", "runOnEdit", "substituteRegex", "minDepth", "maxDepth", "systems",
]);

/** Mirrors toSillyTavern() in src/regex.ts. */
function scriptToST(s) {
  const both = s.display && s.prompt;
  return {
    ...(s.extra || {}),
    id: s.id ?? "",
    scriptName: s.name,
    findRegex: s.find,
    replaceString: s.replace,
    trimStrings: s.trim,
    placement: s.placement,
    disabled: !s.enabled,
    markdownOnly: both ? !s.rewrite : s.display,
    promptOnly: both ? !s.rewrite : s.prompt,
    runOnEdit: !!s.runOnEdit,
    substituteRegex: s.substitute ?? 0,
    minDepth: s.minDepth,
    maxDepth: s.maxDepth,
    ...(s.systems?.length ? { systems: s.systems } : {}),
  };
}

/**
 * Mirrors normaliseScript() in src/regex.ts for a SillyTavern-shaped object,
 * with the checks a hand-edited file needs: the server would quietly coerce a
 * wrong type, and a person who typed it wants to be told instead.
 */
function scriptFromST(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("A spell is one JSON object, in { }.");
  const problems = [];
  const want = (k, type) => {
    if (raw[k] === undefined || raw[k] === null) return;
    const ok = type === "array" ? Array.isArray(raw[k]) : typeof raw[k] === type;
    if (!ok) problems.push(`"${k}" should be ${type === "array" ? "a list" : `a ${type}`}.`);
  };
  want("scriptName", "string"); want("findRegex", "string"); want("replaceString", "string");
  want("trimStrings", "array"); want("placement", "array"); want("disabled", "boolean");
  want("markdownOnly", "boolean"); want("promptOnly", "boolean"); want("runOnEdit", "boolean");
  want("substituteRegex", "number"); want("minDepth", "number"); want("maxDepth", "number");
  if (Array.isArray(raw.placement) && raw.placement.some((p) => !Number.isInteger(p))) {
    problems.push(`"placement" should be a list of numbers: 1 your messages, 2 replies, 3 slash commands, 5 world info, 6 reasoning.`);
  }
  if (problems.length) throw new Error(problems.join(" "));
  const extra = {};
  for (const [k, v] of Object.entries(raw)) if (!ST_SCRIPT_KEYS.has(k)) extra[k] = v;
  const md = !!raw.markdownOnly;
  const po = !!raw.promptOnly;
  const depth = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(+v) ? null : Math.max(0, Math.floor(+v)));
  const sub = Number(raw.substituteRegex);
  const readersOnly = !md && !po && Array.isArray(raw.systems) && raw.systems.some((x) => ["steward", "offstage", "takes", "notes"].includes(x));
  return {
    id: raw.id ? String(raw.id) : null,
    name: String(raw.scriptName ?? ""),
    find: String(raw.findRegex ?? ""),
    replace: String(raw.replaceString ?? ""),
    trim: (raw.trimStrings ?? []).map(String),
    placement: (raw.placement ?? [2]).map(Number),
    enabled: !raw.disabled,
    display: md || (!po && !readersOnly),
    prompt: po || (!md && !readersOnly),
    minDepth: depth(raw.minDepth),
    maxDepth: depth(raw.maxDepth),
    substitute: sub === 1 || sub === 2 ? sub : 0,
    runOnEdit: !!raw.runOnEdit,
    rewrite: !md && !po && !readersOnly,
    systems: Array.isArray(raw.systems) ? raw.systems.filter((x) => ["steward", "offstage", "takes", "notes"].includes(x)) : [],
    extra,
  };
}

/** Mirrors compileError() in src/regex.ts. */
function scriptCompileError(find) {
  const raw = String(find ?? "").trim();
  if (!raw) return "The find pattern is empty.";
  const m = raw.match(/^\/([\s\S]*)\/([a-z]*)$/);
  if (m && /[^dgimsuy]/.test(m[2])) return `Unknown flag in "${m[2]}". JavaScript allows d, g, i, m, s, u and y.`;
  try {
    m ? new RegExp(m[1], m[2]) : new RegExp(raw);
    return null;
  } catch (e) {
    return e.message;
  }
}

let spell = null;        // the spell as the form holds it
let spellBefore = "";    // what it was when opened, for the unsaved-changes question
let spellPane = "spell";

const blankSpell = () => ({
  id: null, name: "New spell", find: "", replace: "", trim: [], placement: [2],
  enabled: true, display: true, prompt: false, minDepth: null, maxDepth: null,
  substitute: 0, runOnEdit: false, rewrite: false, extra: {}, presetId: null, systems: [],
});

function fillSpell(s) {
  $("#sp_name").value = s.name;
  $("#sp_find").value = s.find;
  $("#sp_replace").value = s.replace;
  $("#sp_trim").value = (s.trim || []).join("\n");
  $("#sp_display").checked = !!s.display;
  $("#sp_prompt").checked = !!s.prompt;
  for (const box of document.querySelectorAll("#spellDialog [data-system]")) box.checked = (s.systems || []).includes(box.dataset.system);
  // Open when it is in use, so what the spell does is never hidden behind a fold.
  $("#sp_systemsFold").open = !!(s.systems || []).length;
  for (const box of document.querySelectorAll("#spellDialog [data-place]")) {
    box.checked = (s.placement || []).includes(Number(box.dataset.place));
  }
  $("#sp_owner").innerHTML =
    `<option value="">Shared — runs with any preset</option>` +
    presetsCache.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}${p.is_active ? " (active)" : ""}</option>`).join("");
  $("#sp_owner").value = s.presetId ?? "";
  $("#sp_enabled").checked = !!s.enabled;
  $("#sp_substitute").value = String(s.substitute ?? 0);
  $("#sp_runOnEdit").checked = !!s.runOnEdit;
  $("#sp_rewriteNote").hidden = !s.rewrite;
  $("#sp_min").value = s.minDepth ?? "";
  $("#sp_max").value = s.maxDepth ?? "";
  paintSpellCompile();
  paintSpellOrder();
}

function readSpell() {
  const n = (v) => (v === "" || !Number.isFinite(+v) ? null : Math.max(0, Math.floor(+v)));
  const placement = [...document.querySelectorAll("#spellDialog [data-place]")]
    .filter((b) => b.checked).map((b) => Number(b.dataset.place));
  return {
    ...spell,
    name: $("#sp_name").value.trim(),
    find: $("#sp_find").value.trim(),
    replace: $("#sp_replace").value,
    trim: $("#sp_trim").value.split("\n").filter((t) => t !== ""),
    display: $("#sp_display").checked,
    prompt: $("#sp_prompt").checked,
    systems: [...document.querySelectorAll("#spellDialog [data-system]")].filter((b) => b.checked).map((b) => b.dataset.system),
    placement,
    presetId: $("#sp_owner").value || null,
    enabled: $("#sp_enabled").checked,
    substitute: Number($("#sp_substitute").value) || 0,
    runOnEdit: $("#sp_runOnEdit").checked,
    minDepth: n($("#sp_min").value),
    maxDepth: n($("#sp_max").value),
  };
}

/** The find box, checked as it is typed: what it compiles to, or why it will not. */
function paintSpellCompile() {
  const find = $("#sp_find").value.trim();
  const err = find ? scriptCompileError(find) : null;
  const el = $("#sp_compiled");
  el.classList.toggle("bad", !!err);
  const m = find.match(/^\/([\s\S]*)\/([a-z]*)$/);
  el.textContent = !find ? "Write a pattern, as /pattern/flags or bare."
    : err ? `Will not compile: ${err}`
    : m ? `Compiles. Flags: ${m[2] || "none"}${m[2].includes("g") ? "" : " — only the first match is replaced"}.`
    : "Compiles, with no flags — only the first match is replaced. Wrap it as /pattern/g for every match.";
  const flags = m ? m[2] : "";
  for (const b of document.querySelectorAll("#sp_flags [data-flag]")) b.classList.toggle("on", flags.includes(b.dataset.flag));
}

/** A flag button rewrites the /…/flags suffix, wrapping a bare pattern first. */
$("#sp_flags").onclick = (e) => {
  const b = e.target.closest("[data-flag]");
  if (!b) return;
  const find = $("#sp_find").value.trim();
  const m = find.match(/^\/([\s\S]*)\/([a-z]*)$/);
  const body = m ? m[1] : find;
  let flags = m ? m[2] : "";
  flags = flags.includes(b.dataset.flag) ? flags.replace(b.dataset.flag, "") : flags + b.dataset.flag;
  // Kept in JavaScript's own order, so the same pattern always reads the same.
  flags = [..."dgimsuy"].filter((f) => flags.includes(f)).join("");
  $("#sp_find").value = `/${body}/${flags}`;
  paintSpellCompile();
  testSoon();
};
$("#sp_find").addEventListener("input", paintSpellCompile);

function paintSpellOrder() {
  const at = spell?.id ? regexScripts.findIndex((r) => r.id === spell.id) : -1;
  $("#sp_order").textContent = at < 0
    ? "A new spell runs after every other one. Move it once it is saved."
    : `Runs ${at + 1} of ${regexScripts.length}.`;
  $("#sp_up").disabled = at <= 0;
  $("#sp_down").disabled = at < 0 || at >= regexScripts.length - 1;
}
// Order moves at once rather than on Save — it is the list's, not the spell's.
$("#sp_up").onclick = async () => { await moveScript(spell.id, -1); paintSpellOrder(); };
$("#sp_down").onclick = async () => { await moveScript(spell.id, 1); paintSpellOrder(); };

function showSpellPane(pane) {
  if (spellPane === "raw" && pane !== "raw") $("#sp_rawError").hidden = true;
  spellPane = pane;
  for (const b of document.querySelectorAll("#spellDialog [data-sp]")) b.classList.toggle("on", b.dataset.sp === pane);
  for (const p of document.querySelectorAll("#spellDialog [data-sp-pane]")) p.hidden = p.dataset.spPane !== pane;
  if (pane === "raw") paintRaw();
  if (pane === "test") runTest();
  $("#spellDialog .febody").scrollTop = 0;
}
$("#spellDialog .sptabs").onclick = (e) => {
  const b = e.target.closest("[data-sp]");
  if (b) showSpellPane(b.dataset.sp);
};

function openSpell(r, pane = "spell") {
  spell = r ? JSON.parse(JSON.stringify(r)) : blankSpell();
  // The display-only fields the list adds are not part of the spell.
  delete spell.active; delete spell.presetName; delete spell.position;
  fillSpell(spell);
  spellBefore = JSON.stringify(readSpell());
  $("#sp_error").hidden = true;
  $("#tc_char").value ||= S.charName || "";
  $("#tc_user").value ||= S.personaName || "";
  $("#tc_pipe").checked = !r && pane === "test";
  $("#spellDialog").showModal();
  showSpellPane(pane);
}

function paintRaw() {
  $("#sp_raw").value = JSON.stringify(scriptToST(readSpell()), null, 2);
  $("#sp_rawError").hidden = true;
}
$("#sp_rawReset").onclick = paintRaw;
$("#sp_rawApply").onclick = () => {
  const bad = (msg) => { $("#sp_rawError").textContent = msg; $("#sp_rawError").hidden = false; };
  let parsed;
  try { parsed = JSON.parse($("#sp_raw").value); } catch (e) { return bad(`Not valid JSON: ${e.message}`); }
  let next;
  try { next = scriptFromST(parsed); } catch (e) { return bad(e.message); }
  const err = scriptCompileError(next.find);
  // Applied even so: the form is where a pattern gets fixed, and it says why.
  spell = { ...spell, ...next, id: spell.id ?? next.id, presetId: readSpell().presetId };
  fillSpell(spell);
  $("#sp_rawError").hidden = true;
  toast(err ? `Applied. The pattern will not compile yet: ${err}` : "Applied to the form. Save to keep it.");
};

$("#sp_save").onclick = async () => {
  const s = readSpell();
  const fail = (msg) => { $("#sp_error").textContent = msg; $("#sp_error").hidden = false; $("#spellDialog .febody").scrollTop = 0; };
  if (!s.name) return fail("A spell needs a name.");
  const err = scriptCompileError(s.find);
  if (err) { showSpellPane("spell"); return fail(`The find pattern does not compile: ${err}`); }
  if (s.minDepth !== null && s.maxDepth !== null && s.minDepth > s.maxDepth) {
    showSpellPane("conditions");
    return fail("Minimum depth is deeper than maximum depth, so the spell could never run.");
  }
  if (!s.display && !s.prompt && !s.systems.length) return fail("Choose at least one of shown, sent or a Story World reader, or the spell does nothing.");
  const r = await api(s.id ? `/regex/${encodeURIComponent(s.id)}` : "/regex", {
    method: s.id ? "PUT" : "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(s),
  });
  if (!r || r.error) return fail(r?.error || "It did not save.");
  spellBefore = "";
  $("#spellDialog").close();
  await refreshRegex();
  rescript();
  toast(`Saved “${r.name}”.`);
};

async function leaveSpell() {
  if (spellBefore && JSON.stringify(readSpell()) !== spellBefore &&
      !(await askDialog({ title: "Discard the changes to this spell?", confirmLabel: "Discard" }))) return;
  $("#spellDialog").close();
}
$("#sp_back").onclick = leaveSpell;
$("#spellDialog").addEventListener("cancel", (e) => { e.preventDefault(); leaveSpell(); });

/* The test chamber. It asks the server, so what it shows is what the engine
   that runs on your chats does — not a second copy that could drift. */
let testTimer = null;
let testSeq = 0;
const testSoon = () => { clearTimeout(testTimer); testTimer = setTimeout(() => { if (spellPane === "test") runTest(); }, 250); };

/** Whether the spell in the editor belongs to a preset that is not in use. */
const resting = () => {
  const owner = $("#sp_owner").value;
  return !!owner && !presetsCache.find((p) => p.id === owner)?.is_active;
};

async function runTest() {
  const text = $("#tc_text").value;
  const seq = ++testSeq;
  const r = await api("/regex/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      script: readSpell(),
      text,
      where: $("#tc_where").value,
      role: $("#tc_role").value,
      depth: Number($("#tc_depth").value) || 0,
      pipeline: $("#tc_pipe").checked,
      names: { char: $("#tc_char").value, user: $("#tc_user").value },
    }),
  });
  if (seq !== testSeq || !r) return;   // a newer run has already been asked for
  const status = $("#tc_status");
  status.classList.toggle("bad", !!r.error);
  status.textContent = r.error
    ? `Will not compile: ${r.error}`
    : !text ? "Give it something to work on."
    : `${r.matches.length} match${r.matches.length === 1 ? "" : "es"}${r.matches.length >= 500 ? " (showing the first 500)" : ""}. ` +
      (r.applies ? "It would run on this message." : `It would not run on this message: ${r.reasons.join(" ")} The result below is what it does when it does run.`) +
      (resting() ? " Its preset is not the active one, so in your chats it is resting." : "");

  // Matches marked in the original, everything escaped first.
  let html = "";
  let at = 0;
  for (const [a, b] of r.matches) {
    html += esc(text.slice(at, a)) + `<mark>${esc(text.slice(a, b)) || "&#8203;"}</mark>`;
    at = b;
  }
  $("#tc_hits").innerHTML = html + esc(text.slice(at));
  $("#tc_out").textContent = r.output;
  $("#tc_pipeWrap").hidden = r.pipeline === null || r.pipeline === undefined;
  if (r.pipeline !== null && r.pipeline !== undefined) $("#tc_pipeOut").textContent = r.pipeline;
}
for (const id of ["tc_text", "tc_where", "tc_role", "tc_depth", "tc_pipe", "tc_char", "tc_user"]) {
  $("#" + id).addEventListener("input", testSoon);
  $("#" + id).addEventListener("change", testSoon);
}
// Changing the spell while the chamber is open re-runs it too.
$("#spellDialog .febody").addEventListener("input", (e) => { if (!e.target.closest('[data-sp-pane="test"]')) testSoon(); });

// ---- small shared pieces --------------------------------------------------

/**
 * A menu opened from a ⋯ on one row. Built on the panel menus' look; fixed to
 * the viewport so a panel that scrolls cannot clip it, and flipped above the
 * button when there is no room below.
 */
function popMenu(anchor, items) {
  closePopMenu();
  const m = document.createElement("div");
  m.className = "moremenu popmenu";
  m.setAttribute("role", "menu");
  for (const it of items) {
    if (!it) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "morerow" + (it.danger ? " danger" : "");
    b.setAttribute("role", "menuitem");
    b.innerHTML = (it.icon || "") + `<span>${esc(it.label)}</span>`;
    b.onclick = (e) => { e.stopPropagation(); closePopMenu(); it.run(); };
    m.append(b);
  }
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  const h = m.offsetHeight;
  const below = r.bottom + 4 + h <= innerHeight - 8;
  m.style.top = `${below ? r.bottom + 4 : Math.max(8, r.top - h - 4)}px`;
  m.style.right = `${Math.max(8, innerWidth - r.right)}px`;
  m.querySelector("button")?.focus({ preventScroll: true });
  popOpenedAt = performance.now();
  setTimeout(() => addEventListener("click", closePopMenu, { once: true }));
}
let popOpenedAt = 0;
function closePopMenu() {
  for (const m of document.querySelectorAll(".popmenu")) m.remove();
}
addEventListener("keydown", (e) => { if (e.key === "Escape") closePopMenu(); });
addEventListener("resize", closePopMenu);
/*
 * A scroll moves the button out from under its menu, so the menu goes. But
 * not one that was already under way: on a phone the list is often still
 * settling from a flick when the ⋯ is tapped, and that tail end of a scroll
 * was shutting the menu the instant it opened.
 */
document.addEventListener("scroll", () => {
  if (performance.now() - popOpenedAt > 400) closePopMenu();
}, true);

/** Pick one of several. Resolves to the chosen value, or null if cancelled. */
function choose(title, options) {
  const box = $("#chooseDialog");
  $("#chooseTitle").textContent = title;
  const list = $("#chooseList");
  list.innerHTML = "";
  return new Promise((resolve) => {
    const done = (v) => { box.removeEventListener("close", onClose); if (box.open) box.close(); resolve(v); };
    const onClose = () => done(null);
    for (const o of options) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chooserow";
      b.innerHTML = `<span class="t"></span><span class="s"></span>`;
      b.querySelector(".t").textContent = o.label;
      b.querySelector(".s").textContent = o.hint || "";
      b.onclick = () => done(o.value);
      list.append(b);
    }
    $("#chooseNo").onclick = () => done(null);
    box.addEventListener("close", onClose);
    box.showModal();
  });
}

/**
 * Drag to reorder, by a grip, with a finger or a mouse. The rows slide out of
 * the way as you go, the list scrolls when you hold near its edge, and
 * `onDrop(from, to)` is told the result — the list itself is redrawn by
 * whoever owns it, so a drag can never leave the screen and the data
 * disagreeing.
 */
function dragSort(list, itemSel, handleSel, onDrop) {
  if (!list) return;
  list.addEventListener("pointerdown", (e) => {
    const handle = e.target.closest(handleSel);
    if (!handle || !list.contains(handle) || e.button > 0) return;
    if (list.classList.contains("selecting")) return;
    const item = handle.closest(itemSel);
    const items = [...list.querySelectorAll(`:scope > ${itemSel}`)];
    const from = items.indexOf(item);
    if (from < 0 || items.length < 2) return;
    e.preventDefault();

    let scroller = list.parentElement;
    while (scroller && scroller !== document.body) {
      const o = getComputedStyle(scroller).overflowY;
      if ((o === "auto" || o === "scroll") && scroller.scrollHeight > scroller.clientHeight) break;
      scroller = scroller.parentElement;
    }
    if (scroller === document.body) scroller = null;
    const scrollAt = () => (scroller ? scroller.scrollTop : 0);

    const startScroll = scrollAt();
    const startY = e.clientY;
    const rects = items.map((el) => el.getBoundingClientRect());
    const step = items.length > 1 ? rects[1].top - rects[0].top : rects[0].height;
    let to = from;
    let lastY = e.clientY;
    let tick = null;
    item.classList.add("dragging");
    handle.setPointerCapture?.(e.pointerId);

    const paint = () => {
      const dy = lastY - startY + (scrollAt() - startScroll);
      item.style.transform = `translateY(${dy}px)`;
      const centre = rects[from].top + rects[from].height / 2 + dy;
      to = from;
      for (let i = 0; i < items.length; i++) {
        const c = rects[i].top + rects[i].height / 2;
        if (i < from && centre < c) { to = i; break; }
      }
      for (let i = items.length - 1; i > from; i--) {
        const c = rects[i].top + rects[i].height / 2;
        if (centre > c) { to = i; break; }
      }
      items.forEach((el, i) => {
        if (i === from) return;
        const shift = from < to && i > from && i <= to ? -step : from > to && i < from && i >= to ? step : 0;
        el.style.transform = shift ? `translateY(${shift}px)` : "";
      });
    };
    const edge = () => {
      if (!scroller) return;
      const box = scroller.getBoundingClientRect();
      const zone = 48;
      const by = lastY < box.top + zone ? -10 : lastY > box.bottom - zone ? 10 : 0;
      if (by) { scroller.scrollTop += by; paint(); }
    };
    const move = (ev) => { lastY = ev.clientY; paint(); };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      clearInterval(tick);
      items.forEach((el) => { el.style.transform = ""; });
      item.classList.remove("dragging");
      if (to !== from) onDrop(from, to);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
    tick = setInterval(edge, 16);
  });
}

// ---- SillyTavern backup -------------------------------------------------

/** Shared by the You tab and the Import section. */
async function importSettingsFile(input, hintId) {
  const file = input.files[0];
  if (!file) return;
  const hint = $("#" + hintId);
  hint.textContent = "Reading…";
  input.value = "";

  let r;
  try {
    const res = await fetch("/api/import/settings", {
      method: "POST",
      body: (() => { const fd = new FormData(); fd.append("file", file); return fd; })(),
    });
    // A non-JSON body means the route is missing or the server fell over.
    const raw = await res.text();
    try { r = JSON.parse(raw); }
    catch { throw new Error(`Server replied ${res.status}: ${raw.slice(0, 120)}`); }
  } catch (err) {
    hint.textContent = `Import failed. ${err.message ?? err}`;
    return;
  }

  if (r.error) { hint.textContent = r.error; return; }

  const bits = [];
  if (r.personas?.length) bits.push(`Brought in ${r.personas.length} personas.`);
  if (r.skipped?.length) bits.push(`${r.skipped.length} already existed.`);
  if (r.active) bits.push(`Active persona set to ${r.active}.`);
  if (r.preset) bits.push(`Saved your sampler as the preset "${r.preset}".`);
  if (r.note) bits.push(r.note);
  hint.textContent = bits.join(" ") || "Nothing was found in that file.";
  refreshPersonas();
  refreshPresets();
}


/** Only the parts of a SillyTavern folder we can actually use. */
const WANTED = [
  /(^|\/)settings\.json$/i,
  /\/characters\/[^/]+\.(png|json)$/i,
  /\/user avatars\/[^/]+\.(png|jpe?g|webp)$/i,
  /\/worlds\/[^/]+\.json$/i,
  /\/(openai settings|textgen settings|presets)\/[^/]+\.json$/i,
  /\/backgrounds\/[^/]+\.(png|jpe?g|webp)$/i,
  /\/chats\/.+\.jsonl$/i,
  /\.zip$/i,
];
const SKIP = /(^|\/)(thumbnails|_?uploads|backups|node_modules)\//i;

const relPath = (f) => f.webkitRelativePath || f.name;
const bytes = (n) =>
  n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.round(n / 1e3)} kB`;

async function runImport(files, prepared, label) {
  const bar = $("#backupProgress");
  const fill = $("#backupFill");
  const setBar = (pct, stage) => {
    fill.style.width = `${pct}%`;
    $("#backupPct").textContent = `${Math.round(pct)}%`;
    if (stage) $("#backupStage").textContent = stage;
  };

  if (!prepared && !files?.length) {
    $("#backupHint").textContent = "Nothing usable in that selection.";
    return;
  }

  bar.hidden = false;
  bar.classList.remove("failed");
  setBar(0, label ?? `Sending ${files.length} files (${bytes(files.reduce((n, f) => n + f.size, 0))})…`);
  $("#backupHint").textContent = "";

  try {
    const fd = prepared ?? new FormData();
    if (!prepared) {
      for (const f of files) {
        fd.append("files", f);
        fd.append("paths", relPath(f));
      }
    }
    const res = await fetch("/api/import/backup", { method: "POST", body: fd });
    if (!res.body) throw new Error(`Server replied ${res.status}.`);

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    let result = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n\n")) !== -1) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 2);
        if (!line.startsWith("data:")) continue;
        const evt = JSON.parse(line.slice(5));
        if (evt.error) throw new Error(evt.error);
        if (evt.finished) { result = evt; setBar(100, "Finished"); continue; }
        if (evt.total) setBar((evt.done / evt.total) * 100, evt.stage);
      }
    }

    if (!result) throw new Error("The import stopped early.");
    const parts = Object.entries(result.count).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`);
    $("#backupHint").textContent = parts.length
      ? `Brought in ${parts.join(", ")}.` +
        (result.notes?.length ? ` Skipped ${result.notes.length} unreadable files.` : "")
      : "Nothing recognisable was found.";

    // A Hearth backup brings its settings and look with it, and those are
    // only read as the page loads.
    if (result.reload) { setTimeout(() => location.reload(), 2500); return; }
    await Promise.all([refreshCast(), refreshPersonas(), refreshPresets(), refreshChats(), refreshWallpapers()]);
    await showSplash();
    setTimeout(() => (bar.hidden = true), 1800);
  } catch (err) {
    bar.classList.add("failed");
    $("#backupStage").textContent = "Import failed";
    $("#backupHint").textContent = err.message ?? String(err);
  }
}

// ---- folder browser -----------------------------------------------------

let fsTarget = null;

/** A backup the user has picked in the browser, rather than a folder. */
let fsZip = null;

async function fsGo(path) {
  const r = await api("/fs/list" + (path ? "?path=" + encodeURIComponent(path) : ""));
  if (r.error && !r.dirs) { $("#fsHint").textContent = r.error; return; }

  $("#fsPath").value = r.path;
  fsTarget = r.target;

  $("#fsCrumbs").innerHTML =
    `<button data-path="" class="crumb">home</button>` +
    r.crumbs.map((c) => `<button data-path="${esc(c.path)}" class="crumb">${esc(c.name)}</button>`).join("");

  const rows = [];
  if (r.parent) rows.push(`<button class="fsrow up" data-path="${esc(r.parent)}">${ICON.up} <span>..</span></button>`);
  rows.push(...r.dirs.map((d) =>
    `<button class="fsrow" data-path="${esc(d.path)}">${ICON.folder} <span>${esc(d.name)}</span></button>`));
  /**
   * Archives are offered alongside folders. On a phone you cannot browse into
   * SillyTavern's own storage, but its backup lands in Downloads like any
   * other file — so picking the zip has to be as ordinary as picking a folder.
   * It is read straight out of the archive; nothing is unpacked by hand first.
   */
  const mb = (n) => (n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : `${Math.round(n / 1048576)} MB`);
  rows.push(...(r.zips ?? []).map((z) =>
    `<button class="fsrow zip${z.path === fsZip ? " on" : ""}" data-zip="${esc(z.path)}">${ICON.down} ` +
    `<span>${esc(z.name)}</span><em>${mb(z.size)}</em></button>`));
  $("#fsList").innerHTML = rows.join("") || `<p class="hint">${esc(r.error ?? "Nothing in here.")}</p>`;

  const zipName = fsZip ? fsZip.split("/").pop() : null;
  $("#fsHint").textContent = zipName
    ? `Ready to import ${zipName}.`
    : r.hint || "Keep going until this says it has found a SillyTavern folder, or pick a backup.";
  $("#fsHint").style.color = (r.target || fsZip) ? "var(--lumiverse-primary)" : "";
  $("#fsUse").disabled = !r.target && !fsZip;
  $("#fsUse").textContent = zipName ? "Import this backup"
    : r.kind === "root" && r.users?.length > 1 ? `Import ${r.users[0]}` : "Import from here";
}

$("#fsCrumbs").onclick = (e) => {
  const b = e.target.closest("[data-path]");
  if (b) fsGo(b.dataset.path);
};
$("#fsList").onclick = (e) => {
  const z = e.target.closest("[data-zip]");
  if (z) {
    // Tap once to choose the archive, again to change your mind.
    fsZip = fsZip === z.dataset.zip ? null : z.dataset.zip;
    return fsGo($("#fsPath").value);
  }
  const b = e.target.closest("[data-path]");
  // Walking into a folder is choosing a folder, so forget any archive.
  if (b) { fsZip = null; fsGo(b.dataset.path); }
};
$("#fsPath").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); fsGo($("#fsPath").value); }
});

async function fsPlaces() {
  const r = await api("/fs/places");
  if (!r.places) return;
  const chip = (p, strong) =>
    `<button class="place${strong ? " strong" : ""}" data-path="${esc(p.path)}" title="${esc(p.path)}">${esc(p.name)}</button>`;
  $("#fsPlaces").innerHTML =
    r.found.map((p) => chip(p, true)).join("") + r.places.map((p) => chip(p, false)).join("");
}

$("#fsPlaces").onclick = (e) => {
  const b = e.target.closest("[data-path]");
  if (b) fsGo(b.dataset.path);
};

/**
 * Android hands an app its own sandbox and the media collections, and a
 * SillyTavern install is in neither — so browsing to one needs all-files
 * access, which is granted on a Settings screen rather than by a prompt. The
 * host exposes exactly two methods for this; on the desktop there is no host
 * and nothing to ask for. See MainActivity's HearthHost.
 */
const storageHost = () => (typeof HearthHost === "undefined" ? null : HearthHost);

function canReadFiles() {
  const host = storageHost();
  if (!host) return true;
  try { return host.hasAllFiles(); } catch { return true; }
}

$("#browseBtn").onclick = async () => {
  if (!canReadFiles()) {
    const go = await askDialog({
      title: "Hearth needs permission to read your files",
      text: "Android keeps apps out of each other's folders, so Hearth cannot see a " +
            "SillyTavern install until you allow it. This opens the settings screen; " +
            "turn on “Allow access to manage all files”, then come back.",
      confirmLabel: "Open settings",
    });
    if (go) { try { storageHost().requestAllFiles(); } catch {} }
    return;
  }
  $("#fsDialog").showModal();
  await fsPlaces();
  fsGo("");
};
$("#fsCancel").onclick = () => $("#fsDialog").close();

/**
 * Unpacks a backup with the host's own zip reader, then imports the folder.
 *
 * The server can stream an archive itself, and does on the desktop. On a phone
 * it cannot: a real SillyTavern backup is four gigabytes and ZIP64, and the
 * JavaScript reader ran the runtime out of heap about fifty files in. Android
 * has java.util.zip, which streams, understands ZIP64, and does none of it on
 * the JavaScript heap — so when there is a host, it does the unpacking and
 * hands back a folder the ordinary folder import already understands.
 */
async function importArchiveViaHost(host, path, name) {
  const stage = host.unpackZip(path);
  const bar = $("#backupProgress");
  bar.hidden = false;
  bar.classList.remove("failed");
  $("#backupFill").style.width = "0%";
  $("#backupPct").textContent = "";
  $("#backupStage").textContent = `Opening ${name}`;
  $("#backupHint").textContent = "";

  for (;;) {
    await new Promise((r) => setTimeout(r, 400));
    const state = String(host.unpackState() || "");
    if (state.startsWith("error")) {
      bar.classList.add("failed");
      $("#backupStage").textContent = `Could not open ${name}`;
      $("#backupHint").textContent = state.slice(6);
      return;
    }
    const m = state.match(/^\w+ (\d+)\/(\d+)$/);
    if (m) $("#backupStage").textContent =
      `Unpacking ${name} — ${Number(m[1]).toLocaleString()} of ${Number(m[2]).toLocaleString()} files read`;
    if (state.startsWith("done")) break;
  }

  const fd = new FormData();
  fd.append("localPath", stage);
  await runImport(null, fd, `Importing ${name}`);
  try { host.clearUnpacked(); } catch {}
}

$("#fsUse").onclick = () => {
  // An archive wins over the folder it is sitting in — you cannot have picked
  // it by accident, and the folder around it is usually just Downloads.
  const path = fsZip || fsTarget;
  const name = path.split("/").pop();
  const host = storageHost();
  $("#fsDialog").close();
  fsZip = null;

  if (/\.zip$/i.test(path) && host?.unpackZip) return importArchiveViaHost(host, path, name);

  const fd = new FormData();
  fd.append("localPath", path);
  runImport(null, fd, /\.zip$/i.test(path) ? `Opening ${name}` : `Reading ${path}`);
};

$("#looseImport").onchange = (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  runImport(files);
};

// ---- the bin ------------------------------------------------------------

const BIN_NOUN = {
  characters: "Character", chats: "Chat", personas: "Persona", presets: "Preset",
  lorebooks: "Lorebook", regex_scripts: "Spell", extensions: "Extension",
  apocrypha: "Story", tracks: "Track", sheets: "Character sheet",
};
const FILE_NOUN = { wallpaper: "Wallpaper", pack: "Avatar pack", charge: "Emblem" };
const binNoun = (r) => r.table === "kits" ? (r.kind === "race" ? "Race" : "Class")
  : r.table === "binned_files" ? FILE_NOUN[r.kind] || "File" : BIN_NOUN[r.table] || r.table;

/** Every list a put-back row can reappear in. Each is cheap, and missing one leaves a restored thing invisible. */
async function refreshAfterRestore() {
  await Promise.all([refreshCast(), refreshPersonas(), refreshPresets(), refreshChats(),
    refreshLore(), refreshRegex(), refreshKits(), refreshExtensions(), refreshApocrypha(), refreshSheet(), refreshTaleNav(),
    refreshWallpapers(),
    window.hearthMusic?.refresh?.()].map((p) => p?.catch?.(() => {})));
  try { rescript(); } catch {}
  await showSplash();
}

/*
 * Three ways out of the bin (R9): put it back as it was; for a class or race that came with Hearth, put back the
 * original instead; or delete it for good, which is the only one with no way back and asks first.
 */
async function refreshBin() {
  const rows = await api("/bin").catch(() => []);
  const el = $("#binList");
  $("#binPurge").hidden = !rows.length;
  el.innerHTML = rows.length ? "" : `<p class="hint">Nothing deleted recently.</p>`;
  rows.slice(0, 60).forEach((r) => {
    const row = document.createElement("div");
    row.className = "item";
    row.innerHTML =
      `<span class="meta"><span class="t">${esc(r.label || "Untitled")}</span>` +
      `<span class="s">${esc(binNoun(r))} &middot; ${ago(r.deleted_at)}</span></span>` +
      `<span class="rowtools">` +
      `<button type="button" class="linkish" data-restore>Restore</button>` +
      (r.resettable ? `<button type="button" class="linkish" data-reset>As it came</button>` : "") +
      `<button type="button" class="linkish danger" data-purge>Delete for good</button></span>`;
    row.querySelector("[data-restore]").onclick = async () => {
      await api("/undo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ table: r.table, ids: [r.id] }),
      });
      await refreshAfterRestore();
      refreshBin();
      toast("Put back.");
    };
    const reset = row.querySelector("[data-reset]");
    if (reset) reset.onclick = async () => {
      await api(`/kits/${encodeURIComponent(r.id)}/reset`, { method: "POST" });
      await refreshAfterRestore();
      refreshBin();
      toast(`${r.label} is back as it came with Hearth.`);
    };
    row.querySelector("[data-purge]").onclick = async () => {
      if (!(await askDialog({
        title: `Delete ${r.label || "this"} for good?`,
        text: "This cannot be undone.",
        confirmLabel: "Delete for good",
      }))) return;
      await api("/bin/purge", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ table: r.table, ids: [r.id] }),
      });
      refreshBin();
      toast("Deleted for good.");
    };
    el.appendChild(row);
  });
}

/**
 * Two prompts on purpose. This is the only button in Hearth with no undo, and
 * the bin is emptied too, so a mis-click has nowhere to recover from.
 */
$("#wipeBtn").onclick = async () => {
  if (!(await askDialog({
    title: "Delete every character, chat, persona, preset, lorebook and picture?",
    text: "This cannot be undone. Your API keys and appearance settings are kept.",
    confirmLabel: "Delete everything",
  }))) return;
  // Hearth's own box, not prompt(): on the phone a WebView cancels prompt() outright, so the wipe could never be
  // confirmed there.
  const typed = await askDialog({ title: 'Last check. Type "delete" to wipe everything.', confirmLabel: "Wipe", value: "" });
  if (String(typed ?? "").trim().toLowerCase() !== "delete") {
    $("#wipeHint").textContent = "Nothing was deleted.";
    return;
  }
  $("#wipeBtn").disabled = true;
  $("#wipeHint").textContent = "Deleting…";
  const r = await api("/wipe", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ confirm: "delete" }),
  });
  $("#wipeBtn").disabled = false;
  if (r?.error) { $("#wipeHint").textContent = r.error; return; }
  $("#wipeHint").textContent = "Everything is gone. Hearth is empty.";
  // Reload rather than refresh each panel: the open chat, the wallpaper and
  // every cached list are all pointing at rows that no longer exist.
  setTimeout(() => location.reload(), 700);
};

$("#binPurge").onclick = async () => {
  if (!(await askDialog({
    title: "Permanently destroy everything in the bin?",
    text: "This really cannot be undone.",
    confirmLabel: "Destroy",
  }))) return;
  const r = await api("/bin/purge", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ all: true }),
  });
  refreshBin();
  toast(`${r.purged} item${r.purged === 1 ? "" : "s"} destroyed.`);
};

/*
 * Without keys unless asked (R11), and the difference said where the choice is made: a backup with keys in it is a
 * file that can spend your money if it leaves your hands, and one without them needs the keys entered again on a
 * device that does not already have them.
 */
const EXPORT_HINT = {
  without: $("#exportHint")?.innerHTML ?? "",
  with: "<strong>With your API keys and this machine's host key.</strong> Anyone who has this file can use your " +
    "provider and voice accounts, and spend on them. Keep it somewhere only you can reach. Use it to move to a new " +
    "device with nothing to re-enter.",
};
$("#exportKeys")?.addEventListener("change", (e) => {
  $("#exportHint").innerHTML = e.target.checked ? EXPORT_HINT.with : EXPORT_HINT.without;
});
$("#exportBtn").onclick = () => {
  const keys = !!$("#exportKeys")?.checked;
  toast(keys ? "Building your backup, keys included…" : "Building your backup…");
  window.location.href = keys ? "/api/backup/export?credentials=1" : "/api/backup/export";
};

// ---- model picker -------------------------------------------------------

let allModels = [];
let currentModel = "";

const money = (n) =>
  n === null ? "—" : n === 0 ? "free" : n < 1 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`;

function setModel(id, info) {
  currentModel = id;
  modelFor[$("#provider").value] = id || "";
  $("#modelLabel").textContent = id || "Choose a model";
  const m = info ?? allModels.find((x) => x.id === id);
  $("#modelPrice").textContent =
    m && (m.in !== null || m.out !== null) ? `${money(m.in)} / ${money(m.out)}` : "";
  saveSettings();
}

/** Cost to fill this model's whole context window once, at prompt rates. */
function fillCost(m) {
  if (!m.context || m.in === null) return "";
  const c = (m.context / 1e6) * m.in;
  return `${(m.context / 1000).toFixed(0)}k ctx &middot; ${c < 0.01 ? "<$0.01" : "$" + c.toFixed(2)} to fill`;
}

function renderModels(filter = "") {
  const q = filter.trim().toLowerCase();
  const rows = allModels.filter((m) => !q || m.id.toLowerCase().includes(q) || m.name.toLowerCase().includes(q));
  const list = $("#modelList");
  list.innerHTML = rows.length ? "" : `<p class="hint">Nothing matches that.</p>`;
  rows.slice(0, 400).forEach((m) => {
    const b = document.createElement("button");
    b.className = "modelrow" + (m.id === currentModel ? " on" : "");
    const free = m.in === 0 && m.out === 0;
    b.innerHTML =
      `<span class="mid"><span class="mname">${esc(m.name)}</span>` +
      `<span class="msub">${esc(m.id)}</span></span>` +
      // A model on a server of your own costs nothing to ask: no price to show.
      (m.in === null && m.out === null && $("#provider").value === "custom" ? "" :
      `<span class="mprice${free ? " free" : ""}${m.approx ? " approx" : ""}">` +
      `${money(m.in)} in &middot; ${money(m.out)} out` +
      `<span class="fill">${fillCost(m)}</span></span>`);
    b.onclick = () => { setModel(m.id, m); $("#modelDialog").close(); renderModels(q); };
    list.appendChild(b);
  });
}

async function loadModels() {
  $("#modelHint").textContent = "Fetching the model list…";
  // The address as typed, not as last saved: a model list from the server you meant, the first time you ask.
  if ($("#provider").value === "custom") await saveSettings();
  const r = await api("/models?provider=" + encodeURIComponent($("#provider").value));
  if (r.error) {
    allModels = [];
    $("#modelHint").textContent = r.error;
    $("#modelList").innerHTML = "";
    return;
  }
  allModels = r.models;
  const priced = allModels.filter((m) => m.in !== null).length;
  // A server of your own has no prices to sort by: say what it has.
  if ($("#provider").value === "custom" && !priced) {
    $("#modelHint").textContent = `${allModels.length} model${allModels.length === 1 ? "" : "s"} on this server.`;
    return renderModels($("#modelSearch").value);
  }
  $("#modelHint").innerHTML =
    `${allModels.length} models, cheapest first. Prices are US dollars per million tokens` +
    (priced < allModels.length ? `; ${allModels.length - priced} have no published price.` : ".") +
    ` <span class="approx">Italic prices are local estimates, not quotes.</span>`;
  renderModels($("#modelSearch").value);
}

$("#modelBtn").onclick = async () => {
  $("#modelDialog").showModal();
  if (!allModels.length) await loadModels();
  else renderModels($("#modelSearch").value);
};
$("#modelSearch").oninput = () => renderModels($("#modelSearch").value);
$("#modelClose").onclick = () => $("#modelDialog").close();
$("#modelCustom").onclick = async () => {
  const id = await askFor("Model name", currentModel);
  if (id && id.trim()) { setModel(id.trim()); $("#modelDialog").close(); }
};

// ---- personas -----------------------------------------------------------

let editingPersona = null;

/** Every persona, as last fetched: whose face goes with a turn signed with their name. */
let personaCache = [];

/**
 * The open chat's own persona, if it has one, as the "you" of this chat: the name and face your unsigned turns are
 * drawn with. Without one, the library's active persona, as before.
 */
async function useChatPersona() {
  const id = chatMeta?.persona_id;
  if (!id) return;
  if (!personaCache.some((p) => p.id === id)) {
    const list = await api("/personas");
    if (Array.isArray(list)) personaCache = list;
  }
  const me = personaCache.find((p) => p.id === id);
  if (me) { S.personaName = me.name; S.personaAvatar = me.avatar || ""; }
}

async function refreshPersonas() {
  const list = await api("/personas");
  if (!Array.isArray(list)) return;
  personaCache = list;
  activePersonaId = null;
  const el = $("#personaList");
  el.innerHTML = list.length ? "" : `<p class="hint">No personas yet. Make one so characters know who you are.</p>`;
  list.forEach((p) => {
    if (p.is_active) {
      activePersonaId = p.id;
      // Inside a chat with a persona of its own, that one stays "you".
      if (!(S.chatId && chatMeta?.persona_id && list.some((x) => x.id === chatMeta.persona_id))) {
        S.personaName = p.name;
        S.personaAvatar = p.avatar || "";
      }
    }
    const b = document.createElement("button");
    b.className = "item withface" + (p.is_active ? " active" : "");
    b.innerHTML =
      medallion(p.avatar, p.name) +
      `<span class="meta"><span class="t">${esc(p.name)}</span>` +
      `<span class="s">${p.is_active ? "Active" : esc((p.description || "Tap to use").slice(0, 46))}</span></span>` +
      `<span class="rowtools">` +
      `<button data-edit-p title="Edit" aria-label="Edit ${esc(p.name)}">${ICON.edit}</button>` +
      `<button data-export-p title="Export" aria-label="Export ${esc(p.name)}">${ICON.down}</button>` +
      (document.body.dataset.mode === "tabletop"
        ? `<button data-untable-p title="Send back to your library"` +
          ` aria-label="Send ${esc(p.name)} back to your library">${ICON.up}</button>`
        : "") +
      `<button data-del-p title="Delete" aria-label="Delete ${esc(p.name)}">${ICON.del}</button></span>`;
    b.onclick = async (e) => {
      if (e.target.closest("[data-edit-p]")) return editPersona(p);
      if (e.target.closest("[data-untable-p]")) {
        await api(`/personas/${p.id}/world`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ at: false }),
        });
        await refreshPersonas();
        toast(`${p.name} has left the table.`);
        return;
      }
      if (e.target.closest("[data-export-p]")) {
        window.location.href = `/api/personas/${p.id}/export`;
        return;
      }
      if (e.target.closest("[data-del-p]")) {
        if (!(await ask(`Delete the persona "${p.name}"?`))) return;
        const r = await api("/personas/" + p.id, { method: "DELETE" });
        await refreshPersonas();
        return offerUndo(r, "persona");
      }
      await api(`/personas/${p.id}/activate`, { method: "POST" });
      refreshPersonas();
    };
    el.appendChild(rowShell(p.id, b));
  });
  // The sheet belongs to whoever is active, so it is repainted with them.
  await refreshSheet();
}

/**
 * Wires a dialog's picture well. A new record has no id yet, so the chosen file
 * is held and uploaded once the record exists.
 */
function faceWell(prefix, endpointFor) {
  const state = { file: null, url: "", cleared: false };

  const paint = () => {
    const el = $(`#${prefix}_facepreview`);
    const src = state.file ? URL.createObjectURL(state.file) : state.cleared ? "" : state.url;
    el.style.backgroundImage = src ? `url("${src}")` : "";
    el.classList.toggle("empty", !src);
    $(`#${prefix}_faceclear`).hidden = !src;
  };

  $(`#${prefix}_facebtn`).onclick = () => $(`#${prefix}_facefile`).click();
  $(`#${prefix}_facefile`).onchange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    state.file = f;
    state.cleared = false;
    paint();
    e.target.value = "";
  };
  /*
   * Drawing one lands in exactly the same place an uploaded picture does: a
   * File held until the record has an id. So nothing below this line, and
   * nothing on the server, has to know the difference.
   */
  $(`#${prefix}_facedraw`).onclick = async () => {
    const made = await window.HearthAvatarUI?.open(
      state.file || (state.cleared ? "" : state.url));
    if (!made) return;
    state.file = made;
    state.cleared = false;
    paint();
  };
  $(`#${prefix}_faceclear`).onclick = () => {
    state.file = null;
    state.cleared = true;
    paint();
  };

  return {
    reset(url) { state.file = null; state.url = url ?? ""; state.cleared = false; paint(); },
    /** Called after the record is saved, when an id is known. */
    async commit(id) {
      if (!state.file) return;
      const fd = new FormData();
      fd.append("file", state.file);
      await fetch(endpointFor(id), { method: "POST", body: fd });
      state.file = null;
    },
    get cleared() { return state.cleared && !state.file; },
  };
}

const personaFace = faceWell("p", (id) => `/api/personas/${id}/avatar`);
const charFace = faceWell("c", (id) => `/api/characters/${id}/avatar`);

function editPersona(p) {
  editingPersona = p?.id ?? null;
  $("#personaDialogTitle").textContent = p ? "Edit persona" : "New persona";
  $("#p_name").value = p?.name ?? "";
  $("#p_description").value = p?.description ?? "";
  $("#p_description").dispatchEvent(new Event("hearth:reset"));
  personaFace.reset(p?.avatar ?? "");
  $("#personaDialog").showModal();
}

$("#newPersonaBtn").onclick = () => editPersona(null);

$("#personaForm").addEventListener("submit", async (e) => {
  if (e.submitter?.value !== "save") return;
  const body = { name: $("#p_name").value, description: $("#p_description").value };
  if (!body.name.trim()) return;
  const r = await api(editingPersona ? "/personas/" + editingPersona : "/personas", {
    method: editingPersona ? "PUT" : "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  await personaFace.commit(editingPersona ?? r.id);
  refreshPersonas();
});

$("#personaImport").onchange = (e) => importSettingsFile(e.target, "personaImportHint");

$("#personaFiles").onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  if (!files.length) return;
  const fd = new FormData();
  files.forEach((f) => fd.append("files", f));
  const r = await fetch("/api/import/persona-files", { method: "POST", body: fd })
    .then((x) => x.json()).catch(() => ({ error: "Import failed." }));
  const said = r.imported ? `Brought in ${r.imported.length}: ${r.imported.join(", ")}.` : r.error;
  const hint = $("#personaFilesHint") ?? $("#personaImportHint");
  if (hint) hint.textContent = said ?? ""; else if (said) toast(said);
  refreshPersonas();
};

// ---- appearance ---------------------------------------------------------

const THEME_TOKENS = [
  ["--lumiverse-primary",        "Accent"],
  ["--lumiverse-bg",             "Background"],
  ["--lumiverse-bg-elevated",    "Panels"],
  ["--lumiverse-text",           "Text"],
  ["--lumiverse-text-muted",     "Muted text"],
  ["--lumiverse-text-dim",       "Dim text"],
  ["--lumiverse-prose-dialogue", "Dialogue"],
  ["--lumiverse-prose-italic",   "Narration"],
  ["--lumiverse-danger",         "Warnings"],
];

let themeVars = {};

function applyTheme() {
  const r = document.documentElement.style;
  for (const [k, v] of Object.entries(themeVars)) if (v) r.setProperty(k, v);
  // The header and composer's glass is the page's own background, not a fixed dark one, so a light palette's
  // text stays readable on it (I-D3).
  const bg = themeVars["--lumiverse-bg"];
  if (bg && /^#[0-9a-f]{6}$/i.test(bg)) {
    const { r: R, g: G, b: B } = hexRgb(bg);
    r.setProperty("--lcs-glass-bg", `rgba(${R},${G},${B},0.86)`);
    // Its deeper and hovered shades too, so wells and fields drawn in them follow a light palette.
    r.setProperty("--lumiverse-bg-deep", `color-mix(in srgb, ${bg} 90%, black)`);
    r.setProperty("--lumiverse-bg-hover", `color-mix(in srgb, ${bg} 88%, ${themeVars["--lumiverse-text"] || "gray"})`);
  } else for (const k of ["--lcs-glass-bg", "--lumiverse-bg-deep", "--lumiverse-bg-hover"]) r.removeProperty(k);
  // Borders follow the accent so it never looks half-changed.
  const a = themeVars["--lumiverse-primary"];
  if (a) {
    const { r: R, g: G, b: B } = hexRgb(a);
    r.setProperty("--lumiverse-border", `rgba(${R},${G},${B},0.16)`);
    r.setProperty("--lumiverse-border-hover", `rgba(${R},${G},${B},0.34)`);
    r.setProperty("--lumiverse-primary-muted", `rgba(${R},${G},${B},0.55)`);
  }
  // The plates are the theme's colour at the chosen solidity; a new colour needs them redone.
  if ($("#plate_opacity")) paintPlates();
}

const hexRgb = (h) => ({
  r: parseInt(h.slice(1, 3), 16),
  g: parseInt(h.slice(3, 5), 16),
  b: parseInt(h.slice(5, 7), 16),
});

const readVar = (k) =>
  themeVars[k] || getComputedStyle(document.documentElement).getPropertyValue(k).trim() || "#000000";

function buildSwatches() {
  const wrap = $("#swatches");
  wrap.innerHTML = "";
  for (const [token, label] of THEME_TOKENS) {
    const row = document.createElement("div");
    row.className = "swatch";
    row.innerHTML = `<span>${label}</span>`;
    const inp = document.createElement("input");
    inp.type = "color";
    inp.value = readVar(token);
    inp.oninput = () => {
      themeVars[token] = inp.value;
      applyTheme();
      saveLook();
    };
    row.appendChild(inp);
    wrap.appendChild(row);
  }
}

const LORE_SETTINGS = ["lore_scan_depth", "lore_budget", "auto_lore_every", "auto_lore_scope", "notes_provider", "notes_model",
                       "summary_at", "summary_size"];
const LOOK = ["overlay_opacity", "glow_opacity", "font_scale", "avatar_size", "radius", "banner_width", "measure", "fade_start", "plate_blur", "plate_opacity"];
const TOGGLES = ["bleed", "show_stats", "show_cutoff", "sound", "page_faces"];
/**
 * Behaviour switches. Saved with the look because they ride the same debounce,
 * loaded in loadSettings alongside TOGGLES.
 *
 * `scene_follows` was missing from this list and from the loading loop, so the
 * checkbox in Behaviour was wired to nothing at all: it never showed the
 * stored answer and ticking it never saved one. The feature behind it works —
 * the server has read `scene_follows` since it was written — and there was no
 * way to switch it on.
 *
 * `dice_enabled` was worse, because it was here and not in the loader. Boot
 * left the box unticked whatever was stored, and the first saveLook of the
 * session — which loadSettings used to trigger itself, through setWallpaper —
 * wrote that unticked box back over the setting. Every page load quietly
 * turned dice off again, and nothing said so.
 */
const PREFS = ["confirm_deletes", "dice_enabled", "scene_follows", "summary_suggest"];

/** Off unless stored on, except confirming deletes, which is on unless stored off. */
const PREF_DEFAULT_ON = new Set(["confirm_deletes", "summary_suggest"]);

/**
 * How much of this chat is being resent on every turn.
 *
 * The app's one convention for size: four characters to a token, the same
 * arithmetic the inspector reports with. Only the transcript, because the
 * transcript is the part that grows — the card and the lore are the same
 * size on the last turn as on the first.
 */
function chatTokens() {
  let chars = 0;
  for (const el of $("#thread").querySelectorAll(".msg")) chars += (el.dataset.raw ?? "").length;
  return Math.round(chars / 4);
}

/** Chats where the offer has been waved away, for this session. */
const carryHushed = new Set();

/**
 * The offer, or not.
 *
 * Deliberately quiet about its own arithmetic: "about 24k" rather than a
 * number to the token, because the point is "this is getting expensive" and a
 * precise figure invites an argument with it.
 */
function paintCarry() {
  const bar = $("#carryBar");
  if (!bar) return;
  const on = $("#summary_suggest")?.checked;
  const at = Number($("#summary_at")?.value) || 0;
  const n = S.chatId ? chatTokens() : 0;
  const many = $("#thread").querySelectorAll(".msg").length >= 6;
  const show = !!S.chatId && !!on && at > 0 && many && n >= at
    && !carryHushed.has(S.chatId) && !GUEST.on;
  bar.hidden = !show;
  if (!show) return;
  $("#carryWord").textContent =
    `This chat is about ${Math.round(n / 1000)}k tokens now, and all of it goes with every message.`;
}

$("#carryNo").onclick = () => {
  if (S.chatId) carryHushed.add(S.chatId);
  $("#carryBar").hidden = true;
};

$("#carryGo").onclick = () => carryOn($("#carryGo"));
$("#filesCarry").onclick = async () => {
  if (!(await confirmCarry())) return;
  await carryOn($("#filesCarry"));
  if ($("#filesDialog").open) $("#filesDialog").close();
};

/** Asked first from the permanent buttons: it writes a recap with the model, and moves you to a new chat. */
const confirmCarry = () => askDialog({ title: "Carry on in a new chat?",
  text: "This chat is summed up — one call to your model — and the recap goes in its memory book. A new chat starts from it, with the story's calendar and world; this one stays as it is.",
  confirmLabel: "Carry on" });

/**
 * Sum up the open chat and carry on in a new one. From the offer that appears when a chat grows long, and from
 * the buttons that are always there — the chat menu and Manage chat files — so it can be done whenever.
 */
async function carryOn(go) {
  if (!S.chatId) return;
  const from = S.chatId;
  go.disabled = true;
  const was = go.textContent;
  go.textContent = "Writing the recap…";
  const r = await api(`/chats/${from}/carry-on`, { method: "POST" }).catch((err) => ({
    error: err?.message ?? "Could not sum this chat up.",
  }));
  go.disabled = false;
  go.textContent = was;
  if (!r || r.error) return fail(r?.error ?? "Could not sum this chat up.");

  /*
   * The old chat is left alone, so this offer must not come back the moment
   * somebody looks at it again — they have answered it, and the answer was
   * "yes, and I have moved".
   */
  carryHushed.add(from);
  await refreshChats();
  await refreshLore();
  await openChat(r.id);
  toast("Carried on. The recap is in this chat's memory book.");
}

function applyLook() {
  const r = document.documentElement.style;
  r.setProperty("--overlay-opacity", $("#overlay_opacity").value);
  r.setProperty("--glow-opacity", $("#glow_opacity").value);
  r.setProperty("--lumiverse-font-scale", $("#font_scale").value);
  r.setProperty("--avatar-size", $("#avatar_size").value + "px");
  // --banner-w-user, not --banner-w: a phone bounds the width without throwing
  // the setting away. See :root and the narrow-screen rule in style.css.
  r.setProperty("--banner-w-user", $("#banner_width").value + "px");
  r.setProperty("--measure", $("#measure").value + "rem");
  r.setProperty("--fade-start", $("#fade_start").value + "%");
  r.setProperty("--plate-blur", $("#plate_blur").value + "px");
  // No blur means no glass layer at all, not a glass layer blurring by zero:
  // the layer is what some GPUs misplace, and this is the way to be rid of it.
  document.body.classList.toggle("noglass", Number($("#plate_blur").value) === 0);
  r.setProperty("--plate-opacity", $("#plate_opacity").value);
  paintPlates();
  const rad = $("#radius").value;
  r.setProperty("--lumiverse-radius", rad + "px");
  r.setProperty("--lumiverse-radius-sm", Math.round(rad * 0.6) + "px");
  $("#v_overlay").textContent = Math.round($("#overlay_opacity").value * 100) + "%";
  $("#v_glow").textContent = Math.round($("#glow_opacity").value * 100) + "%";
  $("#v_font").textContent = Math.round($("#font_scale").value * 100) + "%";
  $("#v_avatar").textContent = $("#avatar_size").value + "px";
  $("#v_radius").textContent = $("#radius").value + "px";
  $("#v_banner").textContent = $("#banner_width").value + "px";
  $("#v_measure").textContent = $("#measure").value + "rem";
  $("#v_fade").textContent = $("#fade_start").value + "%";
  $("#v_blur").textContent = $("#plate_blur").value + "px";
  $("#v_solid").textContent = Math.round($("#plate_opacity").value * 100) + "%";

  /*
   * Say when the system is overruling two of these.
   *
   * A device asking for reduced transparency gets solid messages and no blur,
   * enforced with `!important` in the stylesheet — which is right, it is a
   * stated preference and not ours to argue with. What was wrong was doing it
   * without a word: the blur and solidity sliders moved, saved, and changed
   * nothing on screen, which is indistinguishable from two broken controls and
   * was reported as exactly that.
   */
  const plain = matchMedia("(prefers-reduced-transparency: reduce)").matches;
  const note = $("#plainNote");
  if (note) note.hidden = !plain;
  for (const id of ["plate_blur", "plate_opacity"]) {
    const el = $("#" + id);
    if (el) el.closest("label")?.classList.toggle("notinuse", plain);
  }
}

// The preference can change while the app is open — a phone dropping into a
// battery saver, someone turning it on to see what it does.
matchMedia("(prefers-reduced-transparency: reduce)").addEventListener?.(
  "change", () => { try { applyLook(); } catch {} },
);

/**
 * The plates' colour at the chosen solidity, as plain rgba().
 *
 * The stylesheet used to work it out with color-mix() and a calc() inside it,
 * and some Android WebViews read that as invalid and drop the whole
 * declaration, so the solidity slider moved and nothing changed. The theme's
 * colour is resolved here instead, through a probe element so any way a theme
 * writes it (hex, rgb, color-mix) comes back as numbers.
 */
function plateBackground(alpha, colour = "--lumiverse-bg-elevated") {
  const probe = document.createElement("i");
  probe.style.cssText = `position:absolute;visibility:hidden;color:var(${colour})`;
  document.body.append(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  let rgb = c.match(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/)?.slice(1, 4).map(Number);
  if (!rgb) {
    const f = c.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
    rgb = f ? f.slice(1, 4).map((v) => Math.round(Number(v) * 255)) : [32, 24, 18];
  }
  // A floor of 15% keeps text off a bare bright wallpaper; the slider has the rest.
  const chosen = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 0.78));
  const a = Math.round((0.15 + 0.85 * chosen) * 1000) / 1000;
  return `rgba(${rgb.map((v) => Math.round(v)).join(", ")}, ${a})`;
}

/** Both kinds of plate, the character's and your own (a shade cooler), from the slider. */
function paintPlates() {
  const r = document.documentElement.style;
  const op = Number($("#plate_opacity")?.value);
  r.setProperty("--plate-bg", plateBackground(op));
  r.setProperty("--plate-bg-mine", plateBackground(op, "--lumiverse-bg"));
}

let lookTimer;
function saveLook() {
  clearTimeout(lookTimer);
  lookTimer = setTimeout(() => {
    const patch = { theme_vars: JSON.stringify(themeVars) };
    LOOK.forEach((f) => (patch[f] = $("#" + f).value));
    patch.wallpaper = document.body.dataset.wallpaper ?? "";
    patch.message_style = document.body.dataset.msgstyle ?? "banner";
    TOGGLES.forEach((t) => (patch[t] = $("#" + t).checked ? "1" : "0"));
    patch.custom_css = $("#custom_css").value;
    PREFS.forEach((t) => (patch[t] = $("#" + t).checked ? "1" : "0"));
    api("/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
  }, 400);
}

LOOK.forEach((f) => ($("#" + f).oninput = () => { applyLook(); saveLook(); }));

function paintLoreSettings() {
  $("#v_scan").textContent = `${$("#lore_scan_depth").value} messages`;
  $("#v_budget").textContent = `${Math.round($("#lore_budget").value / 1000)}k characters`;
  // Zero is the off switch rather than a separate checkbox that could disagree
  // with it, so it needs to say so in words.
  const every = Number($("#auto_lore_every").value) || 0;
  $("#v_autolore").textContent = every ? `${every} messages` : "never";
  $("#autoLoreScopeRow").hidden = !every;

  /*
   * The far left of the threshold slider is "never".
   *
   * Rather than a second switch beside the first one: somebody who wants this
   * off has the checkbox above, and somebody dragging the slider down to
   * nothing means the same thing and should not be left with a control that
   * silently does something else at zero.
   */
  const at = Number($("#summary_at").value) || 0;
  $("#v_summary_at").textContent = at ? `${Math.round(at / 1000)}k tokens` : "never";
  const size = Number($("#summary_size").value) || 0;
  $("#v_summary_size").textContent = `${size} tokens`;
  const rows = $("#summaryRows");
  if (rows) rows.hidden = !$("#summary_suggest")?.checked;
}
let loreTimer;
function saveLoreSettings() {
  clearTimeout(loreTimer);
  loreTimer = setTimeout(() => {
    const patch = {};
    LORE_SETTINGS.forEach((f) => (patch[f] = $("#" + f).value));
    api("/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
  }, 400);
}

/**
 * The owner's own CSS, dropped into a style element that sits last in the
 * cascade.
 *
 * Written to a <style> rather than injected as a rule at a time: the browser's
 * own parser is better than anything worth writing here, a syntax error costs
 * only the rule it is in, and it cannot escape the stylesheet into the page.
 */
/**
 * Whether the past can be changed, on screen as well as on the server.
 *
 * The server refuses either way — see editsLocked() — but a button that
 * exists and then fails is worse than one that is not there: at the table the
 * point is not to catch you, it is to not put the pencil in front of you at
 * two in the morning after a wolf ate your rogue.
 */
function applyEditLock() {
  const locked = document.body.dataset.mode === "tabletop" && !$("#tabletop_edits")?.checked;
  document.body.classList.toggle("nopencil", locked);
  // Leaving select mode open would be a way straight round it.
  if (locked && msgSelecting) setMsgSelect(false);
}

function applyCustomCss() {
  $("#customCss").textContent = $("#custom_css").value ?? "";
}

$("#custom_css").oninput = () => { applyCustomCss(); saveLook(); };

function applyToggles() {
  document.body.classList.toggle("bleed", $("#bleed").checked);
  document.body.classList.toggle("pagefaces", !!$("#page_faces")?.checked);
  const page = document.body.dataset.msgstyle === "page";
  $("#fadeRow").hidden = page || !$("#bleed").checked;
  document.body.classList.toggle("nostats", !$("#show_stats").checked);
  /*
   * In tabletop mode dice are always on, so a switch offering to turn them on
   * is a switch that does nothing — and one you would reasonably flick and
   * then wonder about. It is hidden there and says why.
   */
  const tabletop = document.body.dataset.mode === "tabletop";
  const diceRow = $("#dice_enabled")?.closest("label");
  if (diceRow) diceRow.hidden = tabletop;
  // And the reverse: a swipe allowance is meaningless in a story, where a
  // reply you did not like is a draft and there is no cost to another.
  if ($("#tableSwipeRow")) $("#tableSwipeRow").hidden = !tabletop;
  if ($("#tableSwipeHint")) $("#tableSwipeHint").hidden = !tabletop;
  if ($("#tableEditRow")) $("#tableEditRow").hidden = !tabletop;
  if ($("#tableEditHint")) $("#tableEditHint").hidden = !tabletop;
  if ($("#tablePresetRow")) $("#tablePresetRow").hidden = !tabletop;
  if ($("#tablePresetHint")) $("#tablePresetHint").hidden = !tabletop;
  // And the preset list says so, rather than letting somebody switch presets
  // in tabletop and wonder why nothing changed.
  if ($("#presetTableNote")) {
    $("#presetTableNote").hidden = !(tabletop && $("#tabletop_preset")?.checked);
  }
  paintTableLock();
  applyEditLock();
  if ($("#diceHint")) {
    $("#diceHint").textContent = tabletop
      ? "Dice are always on at the table — this is a tabletop."
      : "Teaches them the [[2d6]] notation. Off by default: it is one sentence in every " +
        "prompt, and a character who has just learnt to roll will find reasons to.";
  }
  markCutoff();
}

/**
 * Draws the line where the conversation stops being sent.
 *
 * Everything above it is still here and still yours; it is simply older than
 * the model's window and is not in the prompt. Worth being able to see, and
 * worth being able to turn off — it is a fact about the request, not about
 * the story.
 *
 * The arithmetic is buildMessages' arithmetic in prompt.ts, deliberately: walk
 * backwards adding four tokens of role envelope to each message's estimate,
 * and stop when the budget is gone. Keeping the two in step matters more than
 * being clever here — if they drift, the line points at the wrong message,
 * which is worse than not drawing it.
 */
function markCutoff() {
  const thread = $("#thread");
  thread.querySelector(".cutline")?.remove();
  if (!$("#show_cutoff")?.checked) return;

  const budget = Number($("#context_tokens")?.value) || 8000;
  const msgs = [...thread.querySelectorAll(".msg")];
  let used = 0;
  let first = -1;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const cost = Math.ceil((msgs[i].dataset.raw ?? "").length / 4) + 4;
    // Always keep one, or a single long turn would send nothing at all.
    if (used + cost > budget && first !== -1) break;
    used += cost;
    first = i;
  }
  // No line when the whole conversation fits: there is nothing being cut.
  if (first <= 0) return;

  const line = document.createElement("div");
  line.className = "cutline";
  line.innerHTML =
    `<svg viewBox="0 0 240 16" aria-hidden="true" focusable="false" preserveAspectRatio="none">` +
    `<use href="#cutline-rule"/></svg>` +
    `<span>everything above is out of context</span>` +
    `<svg viewBox="0 0 240 16" aria-hidden="true" focusable="false" preserveAspectRatio="none">` +
    `<use href="#cutline-rule"/></svg>`;
  msgs[first].before(line);
}

function setMsgStyle(style) {
  document.body.dataset.msgstyle = style;
  document.querySelectorAll("[data-style]").forEach((b) =>
    b.classList.toggle("on", b.dataset.style === style));
  // Hearthside and Banner both size their portrait from the one slider.
  $("#avatarRow").hidden = true;
  $("#bannerRow").hidden = style === "page";
  // Only offered where it does anything; the other two styles always show faces.
  if ($("#pagefaceRow")) $("#pagefaceRow").hidden = style !== "page";
  $("#fadeRow").hidden = style === "page" || !$("#bleed").checked;
  $("#bleed").closest("label").hidden = style === "page";
}

document.querySelectorAll("[data-style]").forEach((b) => {
  b.onclick = () => { setMsgStyle(b.dataset.style); saveLook(); };
});

/** A chat's own wallpaper wins while it is open; otherwise the global one. */
function applyChatWallpaper() {
  const url = chatMeta?.wallpaper || document.body.dataset.wallpaper || "";
  $("#wallpaper").style.backgroundImage = url ? `url("${encodeURI(url)}")` : "";
}

/**
 * `save: false` when this is loadSettings putting the stored wallpaper back,
 * rather than somebody choosing one.
 *
 * Otherwise opening the app writes the whole look back to the server before
 * anybody has touched anything — which is harmless right up until one of the
 * fields it writes has not been loaded yet, at which point boot saves a
 * default over a setting. That is exactly how `dice_enabled` was being turned
 * off on every page load.
 */
function setWallpaper(url, { save = true } = {}) {
  document.body.dataset.wallpaper = url ?? "";
  applyChatWallpaper();
  document.querySelectorAll(".wallgrid button").forEach((b) =>
    b.classList.toggle("on", b.dataset.url === url));
  if (save) saveLook();
}

let wallpaperCache = [];

async function refreshWallpapers() {
  const urls = await api("/wallpapers");
  wallpaperCache = Array.isArray(urls) ? urls : [];
  $("#wallCount").textContent = wallpaperCache.length || "";
  renderWallpapers();
}

/**
 * Wallpapers picked for a bulk delete, and whether the grid is in that mode.
 *
 * The grid is tiles rather than rows, so it cannot use makeSelectable — but it
 * behaves the same way from the outside: a toggle turns the whole grid into a
 * picker, and while it is on a tile is chosen rather than applied.
 */
const wallPicked = new Set();
let wallSelecting = false;

function syncWallBar() {
  const n = wallPicked.size;
  const total = $("#wallGrid").querySelectorAll(".wallcell").length;
  $("#wallSelect").classList.toggle("on", wallSelecting);
  // Always offered, and it turns picking on by itself — see makeSelectable.
  $("#wallAll").hidden = false;
  $("#wallSelCount").hidden = !wallSelecting;
  $("#wallSelCount").textContent = n ? `${n} of ${total}` : "";
  $("#wallDelete").hidden = !wallSelecting || !n;
  $("#wallAll").classList.toggle("on", n > 0 && n === total);
}

function setWallSelecting(on) {
  wallSelecting = on;
  if (!on) wallPicked.clear();
  renderWallpapers();
}

$("#wallSelect").onclick = () => setWallSelecting(!wallSelecting);

$("#wallAll").onclick = () => {
  wallSelecting = true;
  const shown = [...$("#wallGrid").querySelectorAll(".wallcell")].map((c) => c.dataset.url);
  const every = shown.every((u) => wallPicked.has(u));
  shown.forEach((u) => (every ? wallPicked.delete(u) : wallPicked.add(u)));
  renderWallpapers();
};

$("#wallDelete").onclick = async () => {
  const urls = [...wallPicked];
  if (!urls.length) return;
  if (!(await ask(`Delete ${urls.length} wallpaper${urls.length === 1 ? "" : "s"}?`, "They go to the bin."))) return;
  const r = await api("/wallpapers/delete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ urls }),
  });
  offerUndo(r, "wallpaper", r?.deleted || urls.length);
  if (urls.includes(document.body.dataset.wallpaper)) setWallpaper("");
  wallPicked.clear();
  wallSelecting = false;
  await refreshWallpapers();
};

function renderWallpapers() {
  const q = ($("#wallSearch")?.value ?? "").trim().toLowerCase();
  const urls = wallpaperCache.filter((u) => !q || u.toLowerCase().includes(q));
  // A wallpaper deleted or filtered away cannot stay picked, or the delete
  // would take something the grid is no longer showing.
  for (const u of [...wallPicked]) if (!wallpaperCache.includes(u)) wallPicked.delete(u);
  const grid = $("#wallGrid");
  grid.innerHTML = urls.length
    ? ""
    : `<p class="hint">${wallpaperCache.length ? "Nothing matches that." : "No images uploaded yet."}</p>`;
  urls.forEach((u) => {
    const b = document.createElement("button");
    b.dataset.url = u;
    b.style.backgroundImage = `url("${u}")`;
    b.className = document.body.dataset.wallpaper === u ? "on" : "";
    b.onclick = () => {
      if (!wallSelecting) return setWallpaper(u);
      if (wallPicked.has(u)) wallPicked.delete(u); else wallPicked.add(u);
      renderWallpapers();
    };
    const x = document.createElement("button");
    x.className = "wallx";
    x.title = "Delete this wallpaper";
    x.setAttribute("aria-label", "Delete wallpaper");
    x.innerHTML = ICON.del;
    x.onclick = async (e) => {
      e.stopPropagation();
      if (!(await ask("Delete this wallpaper?", "It goes to the bin."))) return;
      offerUndo(await api("/wallpaper", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: u }),
      }), "wallpaper");
      if (document.body.dataset.wallpaper === u) setWallpaper("");
      refreshWallpapers();
    };
    const cell = document.createElement("div");
    cell.className = "wallcell" + (wallPicked.has(u) ? " picked" : "");
    cell.dataset.url = u;
    // One delete button per tile is noise while picking several.
    cell.append(b, ...(wallSelecting ? [] : [x]));
    grid.appendChild(cell);
  });
  syncWallBar();
}

$("#wallFile").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const fd = new FormData();
  fd.append("file", file);
  const r = await uploadResult(await fetch("/api/wallpaper", { method: "POST", body: fd }));
  if (r.url) {
    await refreshWallpapers();
    setWallpaper(r.url);
  }
  e.target.value = "";
};

$("#wallClear").onclick = () => setWallpaper("");
$("#wallSearch").oninput = () => renderWallpapers();

$("#themeReset").onclick = () => {
  themeVars = {};
  document.documentElement.removeAttribute("style");
  applyLook();
  buildSwatches();
  saveLook();
  $("#themeHint").textContent = "Back to the default theme.";
};

$("#themeCopy").onclick = async () => {
  const css =
    ":root {\n" +
    Object.entries(themeVars).map(([k, v]) => `  ${k}: ${v};`).join("\n") +
    `\n  --overlay-opacity: ${$("#overlay_opacity").value};` +
    `\n  --glow-opacity: ${$("#glow_opacity").value};\n}`;
  $("#themeHint").textContent = (await copyText(css)) ? "Theme copied to the clipboard." : "Could not copy it here — nothing was copied.";
  setTimeout(() => ($("#themeHint").textContent = ""), 3000);
};


/**
 * The three tables, filled in from the server so the names and the numbers
 * cannot drift apart from the briefs the narrator is actually given.
 */
let DIFFS = null;
async function loadDifficulties() {
  const sel = $("#tabletop_difficulty");
  if (!sel) return;
  if (!DIFFS) {
    try { DIFFS = await api("/tabletop/difficulties"); } catch { DIFFS = []; }
  }
  const chosen = sel.value;
  sel.innerHTML = DIFFS.map((d) =>
    `<option value="${esc(d.id)}">${esc(d.name)}</option>`).join("");
  if (DIFFS.some((d) => d.id === chosen)) sel.value = chosen;
  showDifficultyHint();
}
function showDifficultyHint() {
  const sel = $("#tabletop_difficulty"), note = $("#difficultyHint");
  if (!sel || !note || !DIFFS) return;
  const d = DIFFS.find((x) => x.id === sel.value);
  note.textContent = d ? `${d.blurb} An ordinary task asks for ${d.dc}.` : "";
}
$("#tabletop_difficulty")?.addEventListener("change", showDifficultyHint);

/**
 * Handing a file to whoever is looking at this.
 *
 * A blob and an anchor, which works everywhere a browser is a browser. In the
 * Android shell a download may be refused outright, so the text is put on the
 * clipboard as well — an export you cannot save is still an export you can
 * paste somewhere.
 */
/**
 * A file the page made, saved. Handed to the server, then fetched from it by an ordinary address — the way every
 * other export is — rather than through a blob: link: on the phone a download is handed to the app, which fetches
 * it over HTTP and cannot fetch a blob:, so a story, a calendar, the classes and the face template each said it
 * would not save. `data` is text, or a Blob for something that is not (a picture).
 */
async function saveFile(name, data, type = "application/json") {
  let body;
  if (data instanceof Blob) {
    const bytes = new Uint8Array(await data.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    body = { name, type: data.type || type, base64: btoa(bin) };
  } else {
    body = { name, type, text: String(data ?? "") };
  }
  const r = await api("/download", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r?.url) { toast(r?.error || "That could not be saved."); return false; }
  window.location.href = r.url;
  return true;
}
window.saveFile = saveFile;
const download = (name, text) => saveFile(name, text);

// ---- classes and races ---------------------------------------------------

/**
 * Writing your own, and taking somebody else's.
 *
 * The six that shipped are rows like anything you write, so this list is one
 * list rather than "ours" above "yours" — the only thing marking a built-in is
 * a word, and that exists to warn before deleting one.
 */
async function refreshKits() {
  const wrap = $("#kitList");
  if (!wrap) return;
  const [classes, races] = await Promise.all([
    api("/kits?kind=class").catch(() => []),
    api("/kits?kind=race").catch(() => []),
  ]);
  CLASS_CACHE = Array.isArray(classes) ? classes : [];
  RACE_CACHE = Array.isArray(races) ? races : [];

  wrap.innerHTML = "";
  for (const [kind, rows, empty] of [
    ["class", CLASS_CACHE, "No classes yet."],
    ["race", RACE_CACHE, "No races yet. A game is perfectly playable without them."],
  ]) {
    const head = document.createElement("h3");
    head.textContent = kind === "class" ? "Classes" : "Races";
    wrap.append(head);
    if (!rows.length) {
      const p = document.createElement("p");
      p.className = "hint";
      p.textContent = empty;
      wrap.append(p);
      continue;
    }
    const grid = document.createElement("div");
    grid.className = "kindgrid";
    for (const k of rows) grid.append(kitCard(k));
    wrap.append(grid);
  }
}

/**
 * One card each, the same shape the chooser uses.
 *
 * A stack of list rows made this read as a settings list — a column of names
 * with the interesting part squeezed into small grey text underneath. These
 * are things somebody made, so they get the space to say what they are: the
 * name, the line about what it is for, and the mechanical fact underneath.
 */
function kitCard(k) {
  const card = document.createElement("div");
  card.className = "kindcard" + (k.builtin ? " came" : "");

  const facts = k.kind === "class"
    ? `d${k.hitDie} &middot; ${(k.primary ?? []).map((p) => p.toUpperCase()).join(" / ") || "—"}`
    : Object.entries(k.bonus ?? {})
        .map(([a, n]) => `${a.toUpperCase()} ${n > 0 ? "+" : ""}${n}`).join(" &middot; ")
      || "no bonuses";

  card.innerHTML =
    `<span class="kindname">${esc(k.name)}</span>` +
    `<span class="kindblurb">${esc(k.blurb || (k.kind === "race" ? "A people." : "A calling."))}</span>` +
    `<span class="kindbits">${facts}</span>`;

  const tools = document.createElement("div");
  tools.className = "kindtools";

  const edit = document.createElement("button");
  edit.className = "ico";
  edit.title = `Edit ${k.name}`;
  edit.setAttribute("aria-label", `Edit ${k.name}`);
  edit.innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>`;
  edit.onclick = () => editKit(k);

  const del = document.createElement("button");
  del.className = "ico danger";
  del.title = `Delete ${k.name}`;
  del.setAttribute("aria-label", `Delete ${k.name}`);
  del.innerHTML = `<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>`;
  del.onclick = async () => {
    const sure = await askDialog({
      title: `Delete ${k.name}?`,
      text: (k.builtin
        ? "This one came with Hearth. It goes to the bin, where it can be put back as it was or as it came; anyone " +
          "already playing it keeps the sheet they have."
        : "It goes to the bin. Anyone already playing it keeps the sheet they have."),
      confirmLabel: "Delete",
    });
    if (!sure) return;
    const r = await api(`/kits/${k.id}`, { method: "DELETE" });
    await refreshKits();
    offerUndo(r, k.kind === "race" ? "race" : "class");
  };

  tools.append(edit, del);
  card.append(tools);
  return card;
}

/**
 * The form, which is the same form for both — they are the same shape of
 * thing, and two forms would drift.
 */
async function editKit(k) {
  const isRace = k.kind === "race";
  const box = $("#kitDialog");
  $("#kitTitle").textContent = k.id
    ? `Edit ${k.name}`
    : (isRace ? "Write a race" : "Write a class");
  $("#kitBody").innerHTML =
    `<label>Name<input id="kit_name" maxlength="40" value="${esc(k.name ?? "")}"></label>` +
    `<label>What it is for<input id="kit_blurb" maxlength="160" value="${esc(k.blurb ?? "")}"` +
      ` placeholder="One line, the way the chooser will read it."></label>` +
    (isRace
      ? `<p class="hint">What it adds to each ability. Between −2 and +3; leave the rest at zero.</p>
         <div class="abilgrid">${["str", "dex", "con", "int", "wis", "cha"].map((a) =>
           `<label class="abil">${a.toUpperCase()}<input type="number" id="kit_b_${a}" min="-2" max="3"
             value="${Number(k.bonus?.[a] ?? 0)}"></label>`).join("")}</div>
         <label>What makes them themselves
           <textarea id="kit_traits" rows="3"
             placeholder="One a line. The narrator is told these — not the numbers, which are already on the sheet."
             >${esc((k.traits ?? []).join("\\n"))}</textarea></label>`
      : `<label>Hit die
           <select id="kit_hitdie">${[6, 8, 10, 12].map((d) =>
             `<option value="${d}"${Number(k.hitDie) === d ? " selected" : ""}>d${d}</option>`).join("")}</select></label>
         <p class="hint">The two abilities it leans on. These get the best scores when a character is rolled.</p>
         <div class="linkrow">
           ${[0, 1].map((i) => `<select id="kit_p${i}">${
             ["str", "dex", "con", "int", "wis", "cha"].map((a) =>
               `<option value="${a}"${(k.primary ?? [])[i] === a ? " selected" : ""}>${a.toUpperCase()}</option>`).join("")
           }</select>`).join("")}
         </div>
         <label>Trained in<textarea id="kit_skills" rows="2"
           placeholder="One a line, or separated by commas.">${esc((k.skills ?? []).join("\\n"))}</textarea></label>
         <label>What they start with<textarea id="kit_kit" rows="3"
           placeholder="One a line.">${esc((k.kit ?? []).join("\\n"))}</textarea></label>`);

  box.returnValue = "";
  box.showModal();
  const done = await new Promise((r) => box.addEventListener("close", () => r(box.returnValue), { once: true }));
  if (done !== "save") return;

  const body = {
    kind: k.kind,
    name: $("#kit_name").value,
    blurb: $("#kit_blurb").value,
  };
  if (isRace) {
    body.bonus = {};
    for (const a of ["str", "dex", "con", "int", "wis", "cha"]) {
      body.bonus[a] = Number($(`#kit_b_${a}`).value) || 0;
    }
    body.traits = $("#kit_traits").value;
  } else {
    body.hitDie = Number($("#kit_hitdie").value);
    body.primary = [$("#kit_p0").value, $("#kit_p1").value];
    body.skills = $("#kit_skills").value;
    body.kit = $("#kit_kit").value;
  }

  const out = k.id
    ? await api(`/kits/${k.id}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
    : await api("/kits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (out?.error) return fail(out.error);
  refreshKits();
}

$("#kitNewClass").onclick = () => editKit({ kind: "class", hitDie: 8, primary: ["str", "con"] });
$("#kitNewRace").onclick = () => editKit({ kind: "race", bonus: {} });

$("#kitExport").onclick = async () => {
  const all = await api("/kits/export").catch(() => null);
  if (!all || all.error) return fail("Could not read them.");
  download("hearth-classes-and-races.json", JSON.stringify(all, null, 2));
};

$("#kitFile").onchange = async (e) => {
  const files = [...(e.target.files ?? [])];
  e.target.value = "";
  let added = 0;
  const skipped = [];
  for (const f of files) {
    let parsed;
    try { parsed = JSON.parse(await f.text()); }
    catch { skipped.push(f.name); continue; }
    const out = await api("/kits/import", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(parsed),
    }).catch(() => null);
    if (out?.error) { skipped.push(f.name); continue; }
    added += out?.added ?? 0;
    skipped.push(...(out?.skipped ?? []));
  }
  await refreshKits();
  toast(added
    ? `Added ${added}.${skipped.length ? ` Skipped ${skipped.length}.` : ""}`
    : "Nothing in those could be read.");
};

// ---- playing together ----------------------------------------------------

/**
 * The host's side of a shared table.
 *
 * Open the chat you are in, hand somebody the link, and from then on this copy
 * of Hearth is the table: it holds the transcript, it makes the replies, and
 * it is the thing everyone else is looking at. The guest's view is the same
 * app with the drawer taken away; there is no second client to keep in step.
 */
const TG = { share: null, feed: null, answering: false, pending: false, door: null, host: null, chats: [] };

/**
 * The address to put in front of the link.
 *
 * Whatever the browser is showing is right for this house, and wrong for
 * anybody outside it. A tunnel or a VPN gives an address that is right
 * everywhere, and only the person who set it up knows what it is — so it is
 * asked for rather than guessed at, remembered, and used when it is there.
 */
const tgBase = () => {
  // What you typed wins. Then the tunnel, because its address works from
  // further away than a network one. Then the device's own address, which is
  // the only one a phone has.
  const mine = (localStorage.getItem("hearth.tableBase") || "").trim().replace(/\/+$/, "");
  if (mine) return mine;
  const tunnel = (TG.door?.url || "").replace(/\/+$/, "");
  if (tunnel) return tunnel;
  const net = TG.host?.on ? (TG.host.addresses ?? [])[0] : "";
  return net ? `http://${net}:${TG.host.port}` : "";
};

function tgLinkFor(share) {
  return (tgBase() || location.origin) + share.join;
}

/**
 * Being the owner of this Hearth from another device you own.
 *
 * In Connection, because the rest of that panel is the same question asked
 * outward — where Hearth goes to find a model — and this is the way back in.
 * Its own section rather than part of the custom endpoint above it, though:
 * that field takes the address of a model server and this one hands out a key
 * to the whole app, and two address fields with a label between them is how
 * somebody pastes the wrong one somewhere public.
 *
 * Distinct from inviting somebody, too. An invitation is a seat at one table;
 * this is the keys to the house. The key behind it used to live only on the
 * console — which the installed desktop build hides and a phone does not have
 * — so the feature existed and could not be reached.
 *
 * Painted from the server rather than assembled here, because which doors are
 * open and on which ports is something only the server knows.
 */
async function paintSelfLinks() {
  const box = $("#selfLinkBody");
  if (!box) return;                       // guest mode has no panels at all
  const info = await api("/host-link").catch(() => null);
  if (!info) { box.innerHTML = ""; return; }

  if (!info.links.length) {
    box.innerHTML =
      `<p class="hint">This device only answers itself, so there is nothing to open ` +
      `from elsewhere yet. Start Hearth with <code>HOST=0.0.0.0</code>, or turn on ` +
      `<em>Answer the network directly</em> in Together once a table is open.</p>`;
    return;
  }

  box.innerHTML =
    `<p class="hint">Open one of these once on the other device. It hands over a key ` +
    `and that device is yours from then on &mdash; the whole app, not a seat at a ` +
    `table. Treat it like a password: anyone who opens it becomes you here.</p>`;

  for (const link of info.links) {
    const row = document.createElement("div");
    row.className = "linkrow";
    const field = document.createElement("input");
    field.type = "text";
    field.readOnly = true;
    field.value = link.url;
    field.setAttribute("aria-label", `Link for ${link.where}`);
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "ico";
    copy.title = "Copy";
    copy.setAttribute("aria-label", `Copy the link for ${link.where}`);
    copy.innerHTML = `<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/>` +
      `<path d="M15 6.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1.5"/></svg>`;
    copy.onclick = async () => {
      if (await copyText(link.url)) toast("Copied.");
      else field.select();
    };
    row.append(field, copy);
    box.append(row);
  }
}

function renderTogether() {
  const shut = $("#tgShut"), live = $("#tgLive");
  // Absent in guest mode, where the whole drawer is taken away.
  if (!shut || !live) return;

  const on = !!TG.share;
  shut.hidden = on;
  live.hidden = !on;
  // A table closed, or none: the composer is free again.
  if (!on) hostTurnGate();

  /*
   * Pick the chat here rather than requiring you to be sitting in it.
   *
   * Opening a table is a thing you decide to do — usually before anybody has
   * opened anything — and "go and open the chat first, then come back" is a
   * hoop with nothing on the other side of it. Whatever you are in is
   * preselected, because that is the likely answer, not the only one.
   */
  const which = $("#tgWhich");
  const chats = TG.chats ?? [];
  if (which) {
    const keep = which.value || S.chatId || chats[0]?.id || "";
    which.innerHTML = chats.map((c) =>
      `<option value="${esc(c.id)}">${esc(c.title || c.character_name || "Untitled")}</option>`).join("");
    if (chats.some((c) => c.id === keep)) which.value = keep;
    which.hidden = chats.length === 0;
  }
  $("#tgNoChat").hidden = chats.length > 0;
  $("#tgOpen").disabled = chats.length === 0;
  if (!on) return;

  $("#tgLink").value = tgLinkFor(TG.share);
  $("#tgReach").textContent = tgBase()
    ? "Anyone with this link can sit down, so treat it like a door key."
    : "This address only works inside this house. For anyone further away, "
      + "give Hearth a public address below and copy the link again.";

  const list = $("#tgPlayers");
  const people = TG.share.players ?? [];
  $("#tgAlone").hidden = people.length > 0;

  /*
   * The rotation, from the host's side.
   *
   * The host is in it — first seat, under their persona's name — since the
   * narrator is the model and the host is a player like anybody else. They
   * keep the override: any seat can be handed the turn from here, their own
   * included.
   */
  // What they hear: the host's three switches, per table.
  const hear = TG.share.sharing ?? { music: false, ambience: true, voice: false };
  for (const [id, k] of [["#tgAmbience", "ambience"], ["#tgMusic", "music"], ["#tgVoice", "voice"]]) {
    const box = $(id);
    if (box) box.checked = !!hear[k];
  }
  const heard = $("#tgHearState");
  if (heard) {
    heard.textContent = hear.voice
      ? "Each guest plays what you share with their own controls. Voices are read on your ElevenLabs key when a guest presses ▶; a line two guests ask for is paid for once."
      : "Each guest plays what you share with their own controls. Nothing starts until they press something.";
  }

  const turn = TG.share.turn ?? { on: false, player: null };
  const seats = people;
  const box = $("#tgTurns");
  if (box) box.checked = !!turn.on;
  const state = $("#tgTurnState");
  if (state) {
    const who = seats.find((p) => p.id === turn.player);
    state.textContent = !turn.on
      ? "Off. Anyone can speak whenever they like."
      : seats.length < 2
        ? "On, but nobody else has sat down yet. It goes round once somebody does."
        : turn.player === "host"
          ? "On. It is your turn."
          : `On. It is ${who ? who.name : "nobody"}'s turn. You can still hand it to anyone, yourself included.`;
  }
  hostTurnGate();

  list.innerHTML = "";
  for (const p of people) {
    const row = document.createElement("div");
    const theirs = turn.on && p.id === turn.player;
    row.className = "item" + (theirs ? " active" : "");
    row.innerHTML = medallion("", p.name) +
      `<span class="meta"><span class="t">${esc(p.name)}</span>` +
      `<span class="s">${theirs ? "their turn" : p.seen_at ? `here ${ago(p.seen_at)}` : "just arrived"}</span></span>`;

    // Handing the turn to somebody in particular, for when the order and the
    // room have come apart — which they do, constantly, at a real table.
    if (turn.on && !theirs) {
      const hand = document.createElement("button");
      hand.className = "ico";
      hand.title = p.id === "host" ? "Take the turn yourself" : `Hand the turn to ${p.name}`;
      hand.setAttribute("aria-label", hand.title);
      hand.innerHTML = `<svg viewBox="0 0 24 24"><path d="M5 12h13M13 7l5 5-5 5"/></svg>`;
      hand.onclick = () => setTurns({ player: p.id });
      row.append(hand);
    }

    // The host's own seat is this machine; there is nobody to show the door.
    if (p.id === "host") { list.append(row); continue; }
    const kick = document.createElement("button");
    kick.className = "ico danger";
    kick.title = "Show them the door";
    kick.setAttribute("aria-label", `Remove ${p.name}`);
    kick.innerHTML = `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
    kick.onclick = async () => {
      await api(`/shares/${TG.share.id}/players/${p.id}`, { method: "DELETE" });
      refreshTogether();
    };
    row.append(kick);
    list.append(row);
  }
}

/**
 * Switching the rotation on, or handing the turn along.
 *
 * One route for both, because they are the same decision made twice: who goes
 * next. The server answers with the turn it settled on rather than the one we
 * asked for, so a hand-off to somebody who has just left corrects itself here
 * instead of leaving the panel telling a story the table is not in.
 */
/**
 * The host's composer, when it is not their go — the same closed door a
 * guest's has. Only the typing is held: sending an empty turn still lets the
 * narrator carry on, which is not taking a turn. The server holds the line
 * too; see POST /chats/:id/generate.
 */
function hostTurnGate() {
  if (GUEST.on) return;
  const input = $("#input");
  if (!input) return;
  const turn = TG.share?.turn ?? { on: false, player: null };
  const here = !!TG.share && TG.share.chat_id === S.chatId;
  const waiting = here && turn.on && !!turn.player && turn.player !== "host";
  const form = $("#composer");
  form?.classList.toggle("myturn", here && turn.on && turn.player === "host");
  form?.classList.toggle("waiting", waiting);
  if (waiting) {
    if (input.dataset.freePlaceholder === undefined) input.dataset.freePlaceholder = input.placeholder;
    const who = (TG.share.players ?? []).find((p) => p.id === turn.player);
    input.disabled = true;
    input.placeholder = `Waiting on ${who ? who.name : "somebody else"}… Send empty to let the story go on.`;
  } else if (input.dataset.freePlaceholder !== undefined) {
    input.disabled = false;
    input.placeholder = input.dataset.freePlaceholder;
    delete input.dataset.freePlaceholder;
  }
}

async function setTurns(patch) {
  if (!TG.share) return;
  const r = await api(`/shares/${TG.share.id}/turns`, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  }).catch(() => null);
  if (!r || r.error) return fail(r?.error ?? "Could not change whose turn it is.");
  TG.share.turn = r.turn;
  renderTogether();
}

$("#tgTurns").onchange = (e) => setTurns({ on: e.target.checked });

/** What the table hears (src/tablemedia.ts): one switch each, saved as it changes. */
async function setSharing(patch) {
  if (!TG.share) return;
  const r = await api(`/shares/${TG.share.id}/sharing`, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  }).catch(() => null);
  if (!r || r.error) { fail(r?.error ?? "Could not change what the table hears."); renderTogether(); return; }
  TG.share.sharing = r.sharing;
  renderTogether();
}
$("#tgAmbience").onchange = (e) => setSharing({ ambience: e.target.checked });
$("#tgMusic").onchange = (e) => setSharing({ music: e.target.checked });
$("#tgVoice").onchange = (e) => setSharing({ voice: e.target.checked });

/**
 * The door, from the panel.
 *
 * Opening it is a few seconds of waiting on somebody else's network, so the
 * button says so rather than looking broken while it thinks.
 */
/**
 * Answering the network directly.
 *
 * The tunnel is one way to be reachable and not the only one, and on a phone
 * it is not available at all — Android will not let an app run a binary it
 * shipped. But anyone who can already reach this device can reach the table,
 * so the second listener is enough: everyone on this Wi-Fi, and everyone on
 * the VPN if one is running, from anywhere.
 *
 * The address it offers is the device's own. Whichever of the two is on wins
 * for the link, tunnel first, because a tunnel address works from further
 * away than a Wi-Fi one does.
 */
function renderHosting() {
  const box = $("#tgHost"), note = $("#tgHostState");
  if (!box || !note) return;
  const h = TG.host;
  box.checked = !!h?.on;
  if (h?.trouble) {
    note.textContent = h.trouble;
    return;
  }
  if (!h?.on) {
    note.textContent = "Off. Nothing outside this device can reach it.";
    return;
  }
  const where = (h.addresses ?? []);
  note.textContent = where.length
    ? `On. Reachable at ${where.map((a) => `${a}:${h.port}`).join(" or ")} — anyone who can `
      + `reach this device on one of those can sit down.`
    : "On, but this device has no network address right now, so nobody can reach it yet.";
}

async function refreshHosting() {
  TG.host = await api("/hosting").catch(() => null);
  renderHosting();
  renderTogether();
}

$("#tgHost").onchange = async () => {
  const on = $("#tgHost").checked;
  $("#tgHostState").textContent = on ? "Opening…" : "Closing…";
  TG.host = await api("/hosting", {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ on }),
  }).catch(() => null);
  renderHosting();
  renderTogether();
};

function renderDoor() {
  const btn = $("#tgDoor"), note = $("#tgDoorState");
  if (!btn || !note) return;
  const d = TG.door;
  // On the phone: no tunnel to offer, so say what does work instead.
  btn.hidden = d?.possible === false;
  if (d?.possible === false) {
    note.textContent = "A phone cannot open a door to the internet itself. Turn on "
      + "“Answer the network directly” below: anyone on the same Wi-Fi can then join. "
      + "For anyone further away, put the same VPN on both devices — Tailscale is free — "
      + "and use this phone's VPN address.";
    return;
  }
  btn.textContent = d?.running ? "Close the door" : "Open the door";
  note.textContent = d?.running
    ? `Open at ${d.url}. Anyone with the link can sit down, so treat it like a door key.`
    : d?.trouble
      ? `${d.trouble} Install cloudflared, or put your own address in below.`
      : "Shut. The link above only works inside this house.";
}

async function refreshDoor() {
  TG.door = await api("/door").catch(() => null);
  renderDoor();
  renderTogether();
}

$("#tgDoor").onclick = async () => {
  const btn = $("#tgDoor");
  if (TG.door?.running) {
    TG.door = await api("/door", { method: "DELETE" }).catch(() => null);
  } else {
    btn.disabled = true;
    btn.textContent = "Opening…";
    $("#tgDoorState").textContent = "Asking Cloudflare for an address. This takes a few seconds.";
    TG.door = await api("/door", { method: "POST" }).catch(() => null);
    btn.disabled = false;
  }
  renderDoor();
  renderTogether();
};

/**
 * The host's side of an open table, on opening a chat: listen to it, and bring it along to this branch.
 *
 * In this order, and only after the tables are known. Following used to run only if the drawer had already
 * loaded them, so after a restart the table stayed behind on the old branch; and a refresh landing after the
 * move would put the old branch back on record, and the host's copy would then ignore every guest's turn as
 * belonging to some other chat.
 */
async function tgFollow(id) {
  await refreshTogether();
  // A table from another story stays where it is: following it here could only be refused (I-D8).
  if (S.chatId !== id || !TG.share || TG.share.chat_id === id || TG.share.follows === false) { hostTurnGate(); return; }
  const r = await api(`/shares/${TG.share.id}/chat`, {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: id }),
  }).catch(() => null);
  if (r?.ok && TG.share) { TG.share.chat_id = r.chat_id; renderTogether(); toast("The table came with you to this branch."); }
  hostTurnGate();
}

async function refreshTogether() {
  const [shares, chats] = await Promise.all([
    api(S.chatId ? `/shares?chat=${encodeURIComponent(S.chatId)}` : "/shares").catch(() => []),
    api("/chats").catch(() => []),
  ]);
  if (!Array.isArray(shares)) return;
  TG.chats = Array.isArray(chats) ? chats : [];
  // The table at this chat, else one of this story's (to follow along its branches), else any open one to show.
  TG.share = shares.find((s) => s.chat_id === S.chatId) ?? shares.find((s) => s.follows) ?? shares[0] ?? null;
  if (!TG.door) await refreshDoor();
  if (!TG.host) await refreshHosting();
  renderTogether();
  tgListen();
}

/**
 * Listen to the table, and answer for it.
 *
 * One socket while a table is open. Reconnected by the browser on its own if
 * it drops, which is the whole reason this is an EventSource rather than a
 * long fetch — a game that quietly stops updating after a Wi-Fi blip is worse
 * than one that never worked.
 */
function tgListen() {
  if (!TG.share) { TG.feed?.close(); TG.feed = null; return; }
  if (TG.feed && TG.feed.url.includes(TG.share.id)) return;
  TG.feed?.close();

  const feed = new EventSource(`/api/shares/${TG.share.id}/live`);
  TG.feed = feed;
  feed.onmessage = (e) => {
    let evt; try { evt = JSON.parse(e.data); } catch { return; }
    if (evt.event === "players") {
      if (TG.share) TG.share.players = evt.players ?? [];
      renderTogether();
      return;
    }
    if (evt.event === "turn") {
      if (TG.share) {
        TG.share.turn = evt.turn ?? { on: false, player: null };
        TG.share.players = evt.players ?? TG.share.players;
      }
      renderTogether();
      return;
    }
    if (evt.event === "rolled") {
      // Everyone at the table watches the same die land.
      if (evt.thrown) showDie(evt.thrown);
      return;
    }
    if (evt.event === "said") tgAnswer(evt);
  };
}

/**
 * Somebody at the table has taken a turn.
 *
 * Their message is already written down — this copy only has to show it and
 * then let the narrator answer.
 *
 * `reply` with nothing to say, and *not* `silent`, which is what this used to
 * do. The reasoning was sound and the effect was not: the turn is already in
 * the transcript, so there is nothing to send, and `silent` is the mode that
 * sends nothing. But `silent` does not mean "no message attached", it means
 * "the person whose persona this is has chosen not to speak" — and it says so
 * in the system prompt, by name.
 *
 * So every time a guest took a turn, the narrator was told the *host* had
 * stayed quiet, and wrote the scene accordingly. It came out as replies
 * beginning "Bing Us has said nothing. The Gamekeeper fills the silence." —
 * the host's persona named as silent while the guest's actual message, sitting
 * right there in the history, went unanswered. From the guest's side that is
 * indistinguishable from the app not registering that they had spoken at all,
 * which is exactly how it was reported.
 *
 * `reply` with an empty body writes no message down (see POST /generate, which
 * only stores one when there is content) and adds no framing of its own. It
 * just answers what is there.
 *
 * Guarded, because two people typing at once is two announcements, and two
 * generations on one chat is two narrators talking over each other.
 */
async function tgAnswer(evt) {
  if (S.chatId !== TG.share?.chat_id) { await refreshChats(); return; }
  /*
   * The guest's words, drawn in where the thread already stands. This reopened
   * the chat on every guest turn, which closed whatever panel the host had up,
   * redrew every message, and jumped the view — a table with three people
   * talking looked like it was glitching, because in a way it was.
   */
  await rethread().catch(() => {});
  stick();

  /*
   * Two people typing at once must not become two narrators talking over each
   * other — and must not become one turn silently going unanswered either,
   * which is what a plain guard does. A turn that lands mid-reply is
   * remembered, and answered once the current one is finished: by then it is
   * in the transcript, so the narrator sees both and can address both.
   */
  if (TG.answering || S.generating) { TG.pending = true; return; }
  TG.answering = true;
  try {
    await run("reply");
  } finally {
    TG.answering = false;
    if (TG.pending) { TG.pending = false; setTimeout(() => tgAnswer(evt), 250); }
  }
}

$("#tgOpen").onclick = async () => {
  /*
   * Say so rather than doing nothing.
   *
   * This used to return silently when no chat was open, and because the panel
   * only redrew when the drawer opened, the button could sit there looking
   * perfectly enabled while being inert. A control that is not available has
   * to look unavailable and, if pressed anyway, has to say why.
   */
  const chatId = $("#tgWhich")?.value || S.chatId;
  if (!chatId) return fail("There is no chat to open yet. Start one first.");
  const r = await api("/shares", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId }),
  });
  if (r?.error) return fail(r.error);
  await refreshTogether();
};

$("#tgClose").onclick = async () => {
  if (!TG.share) return;
  const sure = await askDialog({
    title: "Close the table?",
    text: "The link stops working and everybody at it loses their seat. The chat itself stays "
        + "exactly as it is — this only shuts the door.",
    confirmLabel: "Close it",
  });
  if (!sure) return;
  await api(`/shares/${TG.share.id}`, { method: "DELETE" });
  TG.feed?.close(); TG.feed = null; TG.share = null;
  renderTogether();
};

$("#tgCopy").onclick = async () => {
  if (!TG.share) return;
  try {
    if (!(await copyText(tgLinkFor(TG.share)))) throw new Error("not copied");
    $("#tgCopy").classList.add("done");
    setTimeout(() => $("#tgCopy").classList.remove("done"), 1400);
  } catch {
    // Clipboard permission is not a given in a WebView; select it instead so
    // the copy is one keystroke rather than impossible.
    $("#tgLink").select();
  }
};

$("#tgBase").oninput = () => {
  try { localStorage.setItem("hearth.tableBase", $("#tgBase").value.trim()); } catch {}
  renderTogether();
};
try { $("#tgBase").value = tgBase(); } catch {}

// ---- settings -----------------------------------------------------------

const FIELDS = [
  "provider", "custom_base", "custom_format",
  "temperature", "max_tokens", "context_tokens",
  "top_p", "min_p", "repetition_penalty", "frequency_penalty", "presence_penalty",
  "stream", "reasoning_effort",
];

let providerMeta = {};
let keys = {};
/**
 * The model last used with each provider. One shared "model" meant switching
 * from NanoGPT to Google AI Studio carried NanoGPT's model name across, which
 * Google has never heard of; now each provider comes back with its own.
 */
let modelFor = {};
/** Set by the phone's server when it had to rebuild a damaged database. */
let recoveryNotice = "";

async function loadSettings() {
  const s = await api("/settings");
  taleBlind = s.apocrypha_blind === "1";
  recoveryNotice = s.recovery_notice || "";
  showTrackers = s.show_trackers === "1";
  providerMeta = s.providers;
  const sel = $("#provider");
  sel.innerHTML = "";
  for (const [id, meta] of Object.entries(providerMeta))
    sel.insertAdjacentHTML("beforeend", `<option value="${id}">${meta.label}</option>`);

  FIELDS.forEach((f) => setField(f, s[f]));
  // An active preset overrides the sampling fields, so show its values rather
  // than the stored ones the model is not using.
  samplingPreset = s.preset ?? null;
  if (samplingPreset) {
    PRESET_FIELDS.forEach((f) => {
      const v = samplingPreset.sampling[f];
      // "" on reasoning_effort is a real choice — let the model decide — so an
      // empty string is only skipped for the numeric fields.
      if (v !== undefined && (v !== "" || f === "reasoning_effort")) setField(f, v);
    });
  }
  showSamplingSource();
  paintSampling();
  for (const id of Object.keys(providerMeta)) keys[id] = s["key_" + id] ?? "";
  for (const id of Object.keys(providerMeta)) modelFor[id] = s["model_" + id] ?? "";
  // A library from before this remembers one model, the current provider's.
  if (s.model && !modelFor[s.provider]) modelFor[s.provider] = s.model;
  if (!chatMeta?.persona_id) S.personaName = s.persona_name || "You";
  setModelLabel(s.model);

  applyMode(s.mode);
  paintModeCard();
  LOOK.forEach((f) => ($("#" + f).value = s[f]));
  // The notes' provider: the storyteller's unless one is chosen (A11).
  $("#notes_provider").innerHTML = `<option value="">The same as the story</option>` +
    Object.entries(s.providers ?? {}).map(([id, m]) => `<option value="${esc(id)}">${esc(m.label)}</option>`).join("");
  LORE_SETTINGS.forEach((f) => {
    $("#" + f).value = s[f] ?? "";
    $("#" + f).oninput = () => { paintLoreSettings(); saveLoreSettings(); paintCarry(); };
  });
  paintLoreSettings();
  setMsgStyle(s.message_style || "banner");
  TOGGLES.forEach((t) => {
    $("#" + t).checked = s[t] === "1";
    $("#" + t).onchange = () => { applyToggles(); saveLook(); };
  });
  $("#custom_css").value = s.custom_css ?? "";
  applyCustomCss();
  applyToggles();
  $("#tabletop_preset").checked = s.tabletop_preset !== "0";
  $("#tabletop_preset").onchange = () => {
    api("/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tabletop_preset: $("#tabletop_preset").checked ? "1" : "0" }),
    });
    applyToggles();
  };
  $("#tabletop_edits").checked = s.tabletop_edits === "1";
  $("#tabletop_edits").onchange = () => {
    api("/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tabletop_edits: $("#tabletop_edits").checked ? "1" : "0" }),
    });
    applyEditLock();
  };
  // Again, now the boxes hold their stored answers: applyToggles ran before
  // this and read them unticked, which would have locked a table that had
  // asked to keep the pencil and hidden the note about the table's preset.
  applyToggles();
  tableSwipes = Math.max(0, Math.min(10, Number(s.tabletop_swipes ?? 3) || 0));
  $("#tabletop_swipes").value = String(tableSwipes);
  $("#tabletop_swipes").onchange = () => {
    tableSwipes = Number($("#tabletop_swipes").value) || 0;
    api("/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tabletop_swipes: String(tableSwipes) }),
    });
    // Every reply on screen is now allowed a different number of takes.
    for (const bar of document.querySelectorAll(".swipes")) capSwipes(bar);
  };
  // Every switch in PREFS, loaded the same way, so adding one to that list is
  // all it takes. Doing this by hand is how two of the three ended up wired to
  // nothing while the third worked perfectly.
  PREFS.forEach((t) => {
    const el = $("#" + t);
    if (!el) return;
    el.checked = PREF_DEFAULT_ON.has(t) ? s[t] !== "0" : s[t] === "1";
    el.onchange = () => {
      if (t === "confirm_deletes") askBeforeDelete = el.checked;
      applyToggles();
      saveLook();
      // The sliders under the switch, and the offer the switch is about.
      paintLoreSettings();
      paintCarry();
    };
  });
  askBeforeDelete = $("#confirm_deletes").checked;
  /*
   * Again, now the switches are in.
   *
   * The sliders under "offer to sum up and carry on" are drawn by
   * paintLoreSettings, which ran further up — before the loop above had put
   * the switch into the state it was stored in. So on every load it read an
   * unticked box and hid two controls that were meant to be showing, and
   * nothing looked at them again until somebody happened to move a different
   * slider.
   */
  paintLoreSettings();
  try { themeVars = JSON.parse(s.theme_vars || "{}"); } catch { themeVars = {}; }
  applyLook();
  applyTheme();
  buildSwatches();
  setWallpaper(s.wallpaper || "", { save: false });
  refreshWallpapers();
  showProvider();
}

function setModelLabel(id) {
  currentModel = id || "";
  $("#modelLabel").textContent = currentModel || "Choose a model";
  $("#modelPrice").textContent = "";
}

/**
 * Somewhere on this machine, offered as a fill-in rather than as a provider.
 *
 * These differ from each other only by port number, which is exactly the kind
 * of thing nobody should have to go and look up.
 */
const LOCAL_PICKS = [
  ["KoboldCpp", "http://localhost:5001/v1"],
  ["Ollama", "http://localhost:11434/v1"],
  ["LM Studio", "http://localhost:1234/v1"],
  ["llama.cpp", "http://localhost:8080/v1"],
  ["text-generation-webui", "http://127.0.0.1:5000/v1"],
];

function paintLocalPicks() {
  const row = $("#localPicks");
  if (!row || row.children.length) return;
  for (const [label, base] of LOCAL_PICKS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ghost small";
    b.textContent = label;
    b.onclick = () => {
      $("#custom_base").value = base;
      $("#custom_format").value = "openai";
      allModels = [];
      saveSettings();
    };
    row.append(b);
  }
}

function showProvider() {
  const id = $("#provider").value;
  const meta = providerMeta[id];
  const custom = id === "custom";
  $("#customRow").hidden = !custom;
  if (custom) paintLocalPicks();

  $("#api_key").value = keys[id] ?? "";
  $("#api_key").placeholder = custom ? "Only if it wants one" : `Your ${meta.label} key`;
  $("#keyHint").innerHTML = custom
    // A local server almost never has a key, and saying so saves somebody
    // inventing one to get past a field they think is required.
    ? `Leave the key empty for anything running on this device or your home network. ` +
      `The address should end where the paths begin &mdash; usually <code>/v1</code>. ` +
      (S.onPhone ? `On this phone, <code>localhost</code> is the phone itself: right for a model served here (Termux's llama-server is ` +
        `<code>http://127.0.0.1:8080/v1</code>); for one on your computer, use its address, like <code>http://192.168.1.20:1234/v1</code>.` : "")
    : `Keys are stored separately per provider. Get one at ` +
      `<a href="${meta.keyUrl}" target="_blank" rel="noopener">${meta.keyUrl.replace(/^https:\/\//, "")}</a>`;
}
$("#provider").onchange = () => {
  showProvider();
  $("#testHint").textContent = "";
  allModels = [];              // each provider has its own catalogue
  $("#modelHint").textContent = "";
  // The model this provider was last used with — never the one from the provider before it.
  setModelLabel(modelFor[$("#provider").value] || "");
  saveSettings();
};
$("#api_key").oninput = () => { keys[$("#provider").value] = $("#api_key").value; };
// A different address is a different catalogue, the same as a different provider.
$("#custom_base").oninput = () => { allModels = []; $("#modelHint").textContent = ""; };
$("#custom_format").onchange = () => { allModels = []; saveSettings(); };

/**
 * Reading and writing a settings field without caring what kind of control it
 * is. `stream` is a checkbox and everything else is a box or a select, and one
 * `.value` for all of them silently stored "on"/"" instead of "1"/"0".
 */
function fieldValue(f) {
  const el = $("#" + f);
  if (!el) return undefined;
  return el.type === "checkbox" ? (el.checked ? "1" : "0") : el.value;
}

function setField(f, v) {
  const el = $("#" + f);
  if (!el) return;
  if (el.type === "checkbox") el.checked = v !== "0" && v !== "" && v !== undefined;
  else el.value = v ?? "";
}

function collect() {
  const patch = {};
  FIELDS.forEach((f) => { const v = fieldValue(f); if (v !== undefined) patch[f] = v; });
  for (const [id, v] of Object.entries(keys)) patch["key_" + id] = v;
  for (const [id, v] of Object.entries(modelFor)) patch["model_" + id] = v;
  patch.model = currentModel;
  return patch;
}

async function saveSettings() {
  const patch = collect();
  await api("/settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!chatMeta?.persona_id) S.personaName = patch.persona_name || "You";
}

$("#saveSettings").onclick = async () => {
  await saveSettings();
  $("#saveHint").textContent = "Settings saved.";
  setTimeout(() => ($("#saveHint").textContent = ""), 2500);
};

$("#testBtn").onclick = async () => {
  $("#testHint").textContent = "Testing…";
  await saveSettings();
  const r = await api("/test", { method: "POST" });
  $("#testHint").textContent = r.message;
  $("#testHint").style.color = r.ok ? "var(--lumiverse-primary)" : "var(--lumiverse-danger)";
};

// ---- composer -----------------------------------------------------------

const input = $("#input");
input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 176) + "px";
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && window.innerWidth >= 900) {
    e.preventDefault();
    send();
  }
});
$("#composer").addEventListener("submit", (e) => { e.preventDefault(); send(); });

/** Each step stands alone: one failing panel must not blank the others. */

// ---- being a guest -------------------------------------------------------

/**
 * The other side of the link.
 *
 * A guest is running the same app off the same server, and almost none of it
 * applies to them: there is no cast to browse, no settings to change, no keys,
 * no other chats. The ordinary boot would fire a dozen requests at the gate,
 * collect a dozen refusals, and leave them looking at a broken program.
 *
 * So a guest gets their own boot: the room, the composer, the die, the
 * initiative, and the drawer taken away entirely. Nothing is hidden that they
 * could un-hide, because nothing is loaded — the gate would refuse it anyway,
 * and a UI that depends on the server saying no is a UI that leaks the day
 * somebody says yes by accident.
 *
 * How we know: we ask. The cookie is HttpOnly on purpose, so the page cannot
 * read its own seat; instead it tries the one route only a guest can reach. A
 * 200 means guest, anything else means host. The host is not a guest — the
 * gate refuses them this route too — so this cannot answer wrongly.
 */
const GUEST = { on: false, state: null, feed: null, heard: 0 };

async function guestBoot(state) {
  GUEST.on = true;
  GUEST.state = state;
  document.body.classList.add("guest");
  document.body.dataset.mode = state.chat?.mode === "tabletop" ? "tabletop" : "story";
  // The narrator, so their replies are signed. A guest has no cast to look
  // anyone up in, so this is the only place the name can come from.
  S.charName = state.chat?.character_name ?? "";
  S.charAvatar = state.chat?.character_avatar ?? "";

  // The drawer and everything that reaches into it. Removed rather than
  // hidden: none of it has anything to talk to.
  for (const sel of ["#drawer", "#chain", "#chainVeil", "#menuBtn", "#scrim", "#chatMenuBtn", "#homeBtn"]) {
    document.querySelector(sel)?.remove();
  }
  $("#partyBtn").hidden = false;
  $("#splash")?.remove();
  $("#composer").hidden = false;
  $("#thread").hidden = false;

  guestPaint();
  guestMedia(state.media);
  guestListen();

  // Somebody who has been here before, or been at another table, gets
  // themselves back without being asked anything.
  if (await guestRestore()) return;

  // A name, so the transcript is not four people all called "A player".
  const saved = recall("hearth.myName").trim();
  if (saved) await guestName(saved);
  else if (/^A player/.test(state.you?.name ?? "")) guestAskName();
}

function guestTitle() {
  const bar = $(".bar h1");
  if (bar) bar.textContent = GUEST.state?.chat?.title || "The table";
  guestSeats();
  guestTurn();
}

/**
 * Who is at the table, along the top.
 *
 * The host's group-chat strip lives in this same element and is a different
 * thing entirely — faces you tap to hand the next line to. A guest cannot do
 * that and has no cast to draw faces from, so this draws names, under its own
 * class, and leaves `.castbar`'s rules alone.
 */
function guestSeats() {
  const sub = $("#castBar");
  if (!sub) return;
  const people = GUEST.state?.players ?? [];
  const turn = GUEST.state?.turn ?? { on: false, player: null };
  sub.classList.add("seats");
  sub.hidden = people.length === 0;
  sub.innerHTML = "";

  /*
   * The names scroll; the button next to them does not.
   *
   * At a table of nine on a phone the strip runs off the edge, and the two
   * things that must never be off the edge are the pill that says whose go it
   * is and the button that moves it along. So the seats get a scroller of
   * their own inside the bar rather than the bar being the scroller. Scoped to
   * `.seats`, which only a guest's strip ever carries — the host's room strip
   * is the same element and is not ours to relayout.
   */
  const row = document.createElement("div");
  row.className = "seatrow";
  sub.append(row);

  let here = null;
  for (const p of people) {
    const pill = document.createElement("span");
    const theirs = turn.on && p.id === turn.player;
    pill.className = "seat"
      + (p.id === GUEST.state?.you?.id ? " you" : "")
      + (theirs ? " turn" : "");
    pill.textContent = p.name;
    row.append(pill);
    if (theirs) here = pill;
  }

  // And bring it into view, for the same reason: a glow nobody can see is
  // not an indicator.
  if (here) here.scrollIntoView({ block: "nearest", inline: "nearest" });

  /*
   * Handing the turn on without using it.
   *
   * Shown to everybody rather than only to whoever holds the turn, because the
   * person who has wandered off to make tea is exactly the one who cannot
   * press it, and a rotation that can stall on one absent player is a
   * rotation nobody will switch on twice.
   */
  if (turn.on && people.length > 1) {
    const pass = document.createElement("button");
    pass.type = "button";
    pass.className = "seatpass";
    const mine = turn.player === GUEST.state?.you?.id;
    pass.textContent = mine ? "Pass" : "Nudge it on";
    pass.title = mine
      ? "Hand your turn to the next person"
      : "Move the turn along for somebody who has stepped away";
    pass.onclick = async () => {
      pass.disabled = true;
      const r = await api("/table/pass", { method: "POST" }).catch(() => null);
      pass.disabled = false;
      if (r?.error) fail(r.error);
    };
    sub.append(pass);
  }
}

/**
 * The composer, when it is not your go.
 *
 * A closed door rather than a refusal after the fact: typing a paragraph and
 * then being told it was not your turn is the worst of both. The server
 * refuses it too — see POST /table/say — because this half is a courtesy and
 * that half is the rule.
 */
function guestTurn() {
  const turn = GUEST.state?.turn ?? { on: false, player: null };
  const input = $("#input");
  const send = $("#sendBtn");
  const form = $("#composer");
  if (!input) return;

  const people = GUEST.state?.players ?? [];
  const mine = !turn.on || !turn.player || turn.player === GUEST.state?.you?.id;
  const who = people.find((p) => p.id === turn.player);

  form?.classList.toggle("myturn", !!turn.on && mine);
  form?.classList.toggle("waiting", !!turn.on && !mine);
  input.disabled = !mine;
  if (send) send.disabled = !mine;
  input.placeholder = mine
    ? (turn.on ? "Your turn." : GUEST_PLACEHOLDER)
    : `Waiting on ${who ? who.name : "somebody else"}…`;
}

/** What the box says when nothing is stopping you, kept so it can be put back. */
const GUEST_PLACEHOLDER = $("#input")?.placeholder || "Say something";

function guestPaint() {
  // Story World, in a line, from the table's own state. Defined in storyworld.js.
  if (typeof paintGuestWorldLine === "function") paintGuestWorldLine();
  const thread = $("#thread");
  thread.innerHTML = "";
  for (const m of GUEST.state.messages ?? []) thread.append(messageEl(m));
  guestTitle();
  guestSheetPanel();
  renderTrack(GUEST.state.fight ?? null);
  stick(true);
}

/** One socket, reconnected by the browser if the line drops. */
/**
 * Coming back after the phone has been away.
 *
 * A live feed is not enough on a phone. iOS suspends the tab the moment the
 * screen locks or you switch apps, and an EventSource that was suspended does
 * not always come back — so the table carries on without you and your copy
 * sits there showing the last thing it heard. Which is exactly what it looks
 * like from the outside: nothing happens until you reload.
 *
 * So: reconnect when the socket errors, reconnect when the tab is shown again
 * and the socket is not open, and re-read the whole table either way. The
 * re-read is the important half — a reconnected socket only brings what
 * happens next, and what you actually missed is everything that happened while
 * the phone was in a pocket.
 */
/**
 * Whether the line has gone quiet for longer than it can honestly be quiet.
 *
 * The server pings every fifteen seconds, so silence past forty is not a table
 * where nobody is talking — it is a socket that is not going to deliver
 * anything again. This is the only reliable test there is: `readyState` is the
 * browser's opinion and on iOS it is routinely wrong, still reading OPEN long
 * after the connection has been reaped.
 */
const HEARD_STALE = 40_000;
const guestStale = () => Date.now() - (GUEST.heard ?? 0) > HEARD_STALE;

function guestWake() {
  if (!GUEST.on) return;
  /*
   * Stale counts as dead.
   *
   * This used to reconnect only when the browser admitted the socket was
   * CLOSED, which misses the failure that actually strands people: iOS hands
   * back a connection that claims to be open and never delivers again. Coming
   * back to the tab then re-read the table once — so you saw what you had
   * missed — and left you on the same dead line, to be stranded again by the
   * very next reply.
   */
  const dead = !GUEST.feed || GUEST.feed.readyState === EventSource.CLOSED || guestStale();
  if (dead) guestListen();
  guestSync();
}
// On the document, which is where visibilitychange is specified to fire. It
// does bubble to the window, but relying on that is relying on a detail this
// does not need to depend on.
//
// And on every change, not only on becoming visible. Reconnecting a socket
// that is already alive costs nothing — guestWake only acts on a dead one —
// whereas trusting the browser's account of whether it is visible costs the
// whole feature on the one platform most likely to be wrong about it.
document.addEventListener("visibilitychange", guestWake);
addEventListener("focus", guestWake);
addEventListener("online", guestWake);
addEventListener("pageshow", guestWake);

/**
 * And a watchdog, because the events above are not enough on a phone.
 *
 * All four of them fire when something happens *to the tab* — it was hidden
 * and came back, the window took focus, the network returned. None of them
 * fire in the case that actually strands somebody: the tab is open, in front
 * of them, and the connection underneath it has quietly died. iOS does this
 * routinely, and the readyState left behind can still read OPEN, so there is
 * nothing to notice by inspection. From the guest's side the table simply
 * stops: no error, no reconnect, just a scene that never moves again until
 * they pull down to refresh — reported, exactly, as "unless he refreshes every
 * round his isn't being updated".
 *
 * So: the server sends a ping every fifteen seconds, and if forty go by with
 * nothing at all — not a reply, not a roll, not a ping — the line is treated
 * as dead however healthy it claims to be. Reconnect, and re-read the whole
 * table, because a fresh socket only carries what happens next and what was
 * missed is everything that happened while it was gone.
 */
setInterval(() => {
  // A hidden tab is left alone: its timers are throttled or frozen anyway, and
  // coming back fires visibilitychange, which does all of this.
  if (!GUEST.on || document.hidden || !guestStale()) return;
  GUEST.heard = Date.now();   // don't stampede while the reconnect is in flight
  guestListen();
  guestSync();
}, 10_000);

function guestListen() {
  GUEST.feed?.close();
  const feed = new EventSource("/api/table/live");
  GUEST.feed = feed;
  GUEST.heard = Date.now();
  feed.onerror = () => {
    // The browser retries an EventSource on its own, but not always, and not
    // from a suspended tab. One reconnect of our own, once it has given up.
    if (feed.readyState === EventSource.CLOSED && GUEST.feed === feed) {
      setTimeout(() => { if (GUEST.feed === feed) guestListen(); }, 2000);
    }
  };

  // The narrator's reply arrives as the same frames the host sees, so it
  // types itself out here exactly as it does there.
  let streaming = null;
  feed.onmessage = (e) => {
    // Anything at all counts as the line being alive, including the server's
    // own heartbeat. The watchdog below reads this and nothing else.
    GUEST.heard = Date.now();
    let evt; try { evt = JSON.parse(e.data); } catch { return; }
    if (evt.event === "ping") return;

    if (evt.event === "hello") {
      GUEST.state = evt;
      S.charName = evt.chat?.character_name ?? S.charName;
      S.charAvatar = evt.chat?.character_avatar ?? S.charAvatar;
      guestPaint();
      return;
    }
    if (evt.event === "players") {
      GUEST.state.players = evt.players ?? [];
      guestTitle();
      guestSheetPanel();
      return;
    }
    if (evt.event === "turn") {
      GUEST.state.turn = evt.turn ?? { on: false, player: null };
      GUEST.state.players = evt.players ?? GUEST.state.players;
      guestTitle();
      return;
    }
    if (evt.event === "closed") { guestClosed(); return; }
    if (evt.event === "media") {
      GUEST.state.media = evt.media;
      guestMedia(evt.media);
      return;
    }
    if (evt.event === "world") {
      GUEST.state.world = evt.world;
      if (typeof paintGuestWorldLine === "function") paintGuestWorldLine(evt.world);
      return;
    }
    if (evt.event === "said") {
      GUEST.state.messages.push(evt.message);
      $("#thread").append(messageEl(evt.message));
      stick(true);
      return;
    }
    if (evt.event === "rolled") { if (evt.thrown) showDie(evt.thrown); return; }
    // The host moved the table to another branch: everything on screen is
    // the old one's, so all of it is fetched again.
    if (evt.event === "moved") { guestSync(); return; }

    if (evt.event !== "frame") return;
    /*
     * The host's turn, saved the moment they sent it. It used to reach this
     * screen only with the finished reply, so for the whole of a reply the
     * narrator was visibly answering something nobody here could read. Drawn
     * now, ahead of whatever of the reply has already arrived.
     */
    if (evt.userMessageId) {
      const id = evt.userMessageId;
      api("/table/state").then((state) => {
        if (!state || state.error || !GUEST.state) return;
        const have = new Set((GUEST.state.messages ?? []).map((m) => m.id));
        for (const m of state.messages ?? []) {
          if (have.has(m.id) || m.id !== id) continue;
          GUEST.state.messages.push(m);
          const el = messageEl(m);
          if (streaming?.isConnected) streaming.before(el); else $("#thread").append(el);
        }
        stick(true);
      }).catch(() => {});
      return;
    }
    // A generation frame: delta, then done.
    if (typeof evt.delta === "string") {
      if (!streaming) {
        streaming = messageEl({ id: "", role: "assistant", name: evt.name ?? "", content: "" });
        $("#thread").append(streaming);
      }
      streaming.dataset.raw = (streaming.dataset.raw ?? "") + evt.delta;
      const body = streaming.querySelector(".body");
      // Same reason as the host path: this rewrites the whole body per delta.
      if (body) { body.classList.add("writing"); body.innerHTML = renderBody(streaming.dataset.raw, 2, 0); }
      stick(true);
    }
    /*
     * A reply that failed or was stopped ends without "done", and the turn
     * that asked for it — the host's, saved before the narrator started — had
     * no other way onto this screen: it sat missing until some later reply
     * happened to finish. Any ending fetches the thread again; whatever half
     * a reply was drawn here goes with it, as it went on the host's screen.
     */
    if (!evt.done && (evt.error || evt.stopped)) {
      streaming?.remove();
      streaming = null;
      guestSync();
      return;
    }
    if (evt.done) {
      streaming?.querySelector(".body")?.classList.remove("writing");
      streaming = null;
      // The settled reply, with the brackets already resolved, rather than
      // whatever the model happened to type.
      guestSync();
      if (Array.isArray(evt.thrown) && evt.thrown.length) showDie(evt.thrown[evt.thrown.length - 1]);
    }
  };
}

/**
 * A guest's character, and the party they are in.
 *
 * The same classes, the same roller, the same sheet the host's own character
 * uses — somebody at your table is a player, not a spectator with a name. It
 * hangs off their seat rather than a persona, so sitting down at a table does
 * not add rows to the host's library and getting up takes it away again.
 */
/**
 * The passport, kept where the browser will let us and offered where it will
 * not.
 *
 * Saved to this address's storage so that coming back to the same table is
 * silent, and shown in full so that coming back to a *different* address —
 * which is what a new tunnel is — is one paste rather than a lost character.
 */
const PASS_KEY = "hearth.passport";

async function guestPassport() {
  const r = await api("/table/passport").catch(() => null);
  if (!r?.passport) return;
  try { localStorage.setItem(PASS_KEY, r.passport); } catch {}
  const box = $("#tablePass");
  if (box) box.value = r.passport;
}

async function guestUsePassport(text) {
  const r = await api("/table/passport", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ passport: String(text ?? "").trim() }),
  }).catch(() => null);
  if (!r || r.error) { if (r?.error) fail(r.error); return false; }
  try { localStorage.setItem(PASS_KEY, String(text).trim()); } catch {}
  await guestSync();
  return true;
}

/**
 * Arriving somewhere you have been before.
 *
 * Only when this seat has nothing on it yet: a passport must never overwrite a
 * character somebody has already made here, which is what makes it safe to try
 * this without asking.
 */
async function guestRestore() {
  const me = (GUEST.state.players ?? []).find((p) => p.id === GUEST.state.you?.id);
  if (me?.sheet) return false;
  let saved = "";
  try { saved = localStorage.getItem(PASS_KEY) || ""; } catch {}
  if (!saved) return false;
  return await guestUsePassport(saved);
}

$("#tablePassCopy").onclick = async () => {
  const v = $("#tablePass")?.value;
  if (!v) return;
  try {
    if (!(await copyText(v))) throw new Error("not copied");
    $("#tablePassCopy").classList.add("done");
    setTimeout(() => $("#tablePassCopy").classList.remove("done"), 1400);
  } catch { $("#tablePass").select(); }
};

$("#tablePassGo").onclick = async () => {
  const v = $("#tablePassIn")?.value?.trim();
  if (!v) return;
  if (await guestUsePassport(v)) $("#tablePassIn").value = "";
};

async function guestSheetPanel() {
  const me = (GUEST.state.players ?? []).find((p) => p.id === GUEST.state.you?.id);
  const wrap = $("#tableParty");
  if (!wrap) return;
  wrap.innerHTML = "";

  for (const p of GUEST.state.players ?? []) {
    const mine = p.id === GUEST.state.you?.id;
    const row = document.createElement("div");
    row.className = "item" + (mine ? " active" : "");
    const what = p.sheet
      ? `${klassName(p.sheet.klass)} &middot; level ${p.sheet.level ?? 1} &middot; ${p.sheet.hp}/${p.sheet.maxHp} hp`
      : "no character yet";
    row.innerHTML = medallion("", p.name) +
      `<span class="meta"><span class="t">${esc(p.name)}${mine ? " (you)" : ""}</span>` +
      `<span class="s">${what}</span></span>`;
    wrap.append(row);
  }

  const sheet = $("#tableSheet");
  if (sheet) sheet.innerHTML = me?.sheet ? sheetCard(me.sheet) : `<p class="hint">You have not made one yet. Everything still works without one; a sheet is what lets the narrator roll against you rather than guess.</p>`;
  if (me?.sheet) wireGuestSheet(me.sheet);
  const make = $("#tableMake");
  if (make) { make.hidden = false; make.textContent = me?.sheet ? "Roll a new character" : "Make your character"; }
  guestPassport();
}

/**
 * A guest's sheet, made to work.
 *
 * `sheetCard` draws the host's card: six ability rings, the two hit-point
 * buttons, a die, and a way to the full sheet. The host wires all of that in
 * `wireSheet`, which a guest never reaches — so every control on a guest's
 * character was drawn and connected to nothing. Six rings, both hit-point
 * buttons, and two more besides: pressed, they did not fail, they did nothing,
 * which is the version of this that nobody reports because it looks like a
 * feature that has not been written yet.
 *
 * It cannot reuse `wireRolls`, and the reason is the whole architecture: that
 * one posts to `/sheets/:id/check`, which is a host route and rightly not on
 * the guest allow-list. A guest rolls on the table's own dice and says the
 * result as a turn, which is what every other thing a guest does looks like.
 */
function wireGuestSheet(sheet) {
  for (const b of document.querySelectorAll("#tableSheet [data-roll-ability]")) {
    b.onclick = () => guestCheck(sheet, b.dataset.rollAbility);
  }

  for (const b of document.querySelectorAll("#tableSheet [data-hp]")) {
    b.onclick = async () => {
      const next = Math.max(0, Math.min(sheet.maxHp, sheet.hp + Number(b.dataset.hp)));
      if (next === sheet.hp) return;
      sheet.hp = next;
      // Drawn before it is saved, like the host's, so a tap feels immediate.
      document.querySelectorAll("#hpNow, #fsHpNow").forEach((el) => (el.textContent = next));
      document.querySelectorAll(".pips .pip").forEach((p, i) => p.classList.toggle("lit", i < next));
      const r = await api("/table/sheet", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ sheet }),
      }).catch(() => null);
      if (r?.error) fail(r.error);
    };
  }

  const open = $("#csOpen");
  if (open) open.onclick = () => {
    openFullSheet(sheet);
    // The dialog draws its own copy of the rings, which need the same wiring.
    for (const b of document.querySelectorAll("#fsBody [data-roll-ability]")) {
      b.onclick = () => guestCheck(sheet, b.dataset.rollAbility);
    }
  };

  const die = $("#csRoll");
  if (die) die.onclick = () => $("#diceBtn").click();

  /*
   * Rolling a new character is "Roll a new character", the button directly
   * under this card. Two of them, worded differently, in the same dialog is
   * one too many — and the other one is the one that works for a guest.
   */
  const again = $("#csReroll");
  if (again) again.hidden = true;
}

/**
 * An ability check, from a guest's seat.
 *
 * The modifier is worked out here rather than asked for, because the route
 * that does that arithmetic on the host's side is a host route. The wording is
 * matched to `describeCheck` in src/tabletop.ts on purpose: it is the same
 * sentence the narrator sees when the host rolls, so a check from a guest and
 * a check from the host read identically in the transcript.
 *
 * The die is not shown from here. `/table/roll` announces it to the whole
 * room and this copy is in that room, so it arrives on the feed like anybody
 * else's — showing it locally as well would land it twice.
 */
async function guestCheck(sheet, ability) {
  const score = sheet?.abilities?.[ability];
  if (typeof score !== "number") return;
  const m = mod(score);
  const r = await api("/table/roll", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ notation: `1d20${m ? sgn(m) : ""}` }),
  }).catch(() => null);
  if (!r || r.error) return void fail(r?.error ?? "Could not roll that.");

  $("#tableDialog")?.close();
  $("#sheetDialog")?.close();
  await guestSay(`[[${ABIL_NAME[ability]} check: ${r.die} ${sgn(m)} = ${r.total}]]`);
}

/**
 * Rolling one up, in the same place it will then be read.
 *
 * The chooser is drawn where the sheet goes rather than in a dialog of its
 * own, so picking a class replaces the question with the answer.
 */
async function guestMakeCharacter() {
  const where = $("#tableSheet");
  where.innerHTML = await classChooser();
  $("#tableMake").hidden = true;
  where.querySelectorAll(".classcard").forEach((b) => {
    b.onclick = async () => {
      const how = $("#sheetArray")?.checked ? "array" : "roll";
      where.innerHTML = `<p class="hint">Rolling…</p>`;
      const r = await api("/table/roll-sheet", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ klass: b.dataset.klass, race: $("#sheetRace")?.value ?? "", how }),
      }).catch(() => null);
      $("#tableMake").hidden = false;
      if (r?.error) { fail(r.error); return guestSheetPanel(); }
      await guestSync();
    };
  });
}

$("#tableMake").onclick = () => { if (GUEST.on) guestMakeCharacter(); };
$("#tableDone").onclick = () => $("#tableDialog").close();
$("#partyBtn").onclick = () => { guestSheetPanel(); $("#tableDialog").showModal(); };

async function guestSync() {
  const state = await api("/table/state").catch(() => null);
  if (!state || state.error) return;
  GUEST.state = state;
  S.charName = state.chat?.character_name ?? S.charName;
  S.charAvatar = state.chat?.character_avatar ?? S.charAvatar;
  guestPaint();
  guestMedia(state.media);
}

/**
 * What this table hears, as far as the host shares it: music and ambience go to the ♪ (music.js), each played with
 * this guest's own controls; voice puts ▶ on the story's replies, read on the host's key through the table's routes.
 */
function guestMedia(media) {
  window.hearthMusic?.guest(media ?? null);
  document.body.classList.toggle("voiceshared", !!media?.voice);
}

function guestClosed() {
  GUEST.feed?.close();
  $("#composer").hidden = true;
  const note = document.createElement("div");
  note.className = "empty";
  note.innerHTML = `<h3>The table has closed.</h3>` +
    `<p>Whoever was hosting has shut the door. Ask them for a fresh link if you were ` +
    `not finished — the chat is still theirs, and still there.</p>`;
  $("#thread").append(note);
  stick(true);
}

async function guestName(name) {
  const r = await api("/table/me", {
    method: "PUT", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name }),
  }).catch(() => null);
  if (r?.you) {
    GUEST.state.you = r.you;
    try { localStorage.setItem("hearth.myName", r.you.name); } catch {}
    /*
     * Draw it here rather than waiting to be told.
     *
     * The server announces the new name to the table and this copy is at that
     * table, so in principle the feed brings it back. In practice the socket
     * is often still opening when somebody types their name into the very
     * first dialog they are shown, and the announcement goes out to nobody —
     * leaving the person who has just given their name as the one player at
     * the table still labelled "A player".
     */
    const me = (GUEST.state.players ?? []).find((p) => p.id === r.you.id);
    if (me) me.name = r.you.name;
    guestTitle();
  }
}

async function guestAskName() {
  const name = await askDialog({
    title: "What should the table call you?",
    text: "It goes on your turns, so everybody can tell who did what.",
    confirmLabel: "Sit down",
    value: "",
  });
  if (name) await guestName(String(name).trim());
}

/** A guest's turn goes to the table, and comes back the way everything does. */
async function guestSay(text) {
  const r = await api("/table/say", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ content: text }),
  }).catch(() => null);
  if (!r?.error) return;
  fail(r.error);
  /*
   * Give the words back.
   *
   * A refusal is nearly always "it is not your turn yet", which is a wait
   * rather than a mistake — losing what somebody wrote because the rotation
   * moved while they were typing would teach them not to type until spoken to.
   */
  const input = $("#input");
  if (input && !input.value.trim()) {
    input.value = text;
    input.dispatchEvent(new Event("input"));
  }
}

async function guestRoll(notation) {
  const r = await api("/table/roll", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ notation }),
  }).catch(() => null);
  if (r?.error) return fail(r.error);
}

async function boot() {
  const steps = [
    ["difficulties", loadDifficulties], ["settings", loadSettings],
    ["presets", refreshPresets], ["personas", refreshPersonas],
    // Before the chats, so the first thread drawn already has its scripts.
    ["regex", refreshRegex], ["extensions", loadExtensions], ["extension list", refreshExtensions],
    ["chats", refreshChats], ["cast", refreshCast], ["splash", showSplash],
    ["bin", refreshBin], ["lore", refreshLore],
  ];
  for (const [label, fn] of steps) {
    try { await fn(); }
    catch (err) { console.error(`Hearth: ${label} failed to load`, err); }
  }
  openTheHearth();
  tellOfRecovery();
}

/**
 * Says, once, that the library was rebuilt from a damaged file.
 *
 * Only the phone's server ever sets this. Losing the newest few messages
 * without a word would look like the app quietly eating them; being told
 * lets someone go and check, and know where the original went.
 */
async function tellOfRecovery() {
  if (!recoveryNotice) return;
  const text = recoveryNotice;
  recoveryNotice = "";
  await askDialog({ title: "Your library was repaired", text, confirmLabel: "OK" });
  try {
    await api("/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ recovery_notice: "" }),
    });
  } catch {}
}

/**
 * Draws back the loading screen.
 *
 * Held for as long as the fire needs to climb, so the app never appears
 * halfway through it being lit — but measured from when the page began, not
 * from when loading finished, so a slow start is covered by the wait rather
 * than added to it. On a phone, where the server has to wake up first, this is
 * usually already past by the time everything has loaded and the curtain goes
 * straight back.
 */
function openTheHearth() {
  const el = $("#boot");
  if (!el) return;

  /*
   * On the phone the fire has already been burning on the way in: the activity
   * shows its own copy out of the APK while Node wakes up, and hands over with
   * #lit. The class is put on in the markup, before the first paint — deciding
   * it here would be far too late, since everything below has to load first and
   * the fire would climb again in the meantime.
   *
   * So there is nothing left to wait for: it is already at full height, and
   * only has to draw back.
   */
  const lit = location.hash === "#lit";
  const RISE = lit ? 260 : (window.HearthFire?.RISE_MS ?? 2600);
  const wait = Math.max(0, RISE - performance.now());
  setTimeout(async () => {
    // The wisp drops into the hearth, it lights, and the ring opens out to show the app. Gone rather
    // than hidden afterwards: it sits over the whole app, and a decoration has no business staying in the tree.
    if (window.HearthFire) await window.HearthFire.part();
    el.remove();
  }, wait);
}

/*
 * Which program is this?
 *
 * Asked of the server rather than guessed from the URL, because the seat lives
 * in an HttpOnly cookie that the page deliberately cannot read. Only a guest
 * can reach /table/state — the host is refused it too — so a 200 here is
 * proof, not a hint.
 */
(async () => {
  let seat = null;
  let door = false;
  try {
    const res = await fetch("/api/table/state");
    if (res.ok) seat = await res.json();
    // A refusal that came through the guest door: somebody at a table, whose
    // seat is not there any more. See the gate in index.ts.
    else door = !!(await res.json().catch(() => ({}))).door;
  } catch {}
  if (seat && !seat.error) {
    try { await guestBoot(seat); }
    catch (err) { console.error("Hearth: could not sit down", err); }
    openTheHearth();
    return;
  }
  if (door) { guestNoSeat(); openTheHearth(); return; }
  boot();
})();

/**
 * You came to a table and your seat is gone.
 *
 * Not the host's app: none of it would work, because every route behind it is
 * refused, and the library it draws would be empty — an empty shelf and a
 * spinning icon, which reads as "this program is broken" rather than as "ask
 * for the link again".
 *
 * Reaching this is ordinary rather than exceptional. The seat is a cookie, and
 * cookies go: a private tab closed on iOS, history cleared, ninety days, a new
 * phone. What is needed is one sentence and whose fault it isn't.
 */
function guestNoSeat() {
  document.body.classList.add("guest");
  for (const sel of ["#drawer", "#chain", "#chainVeil", "#menuBtn", "#scrim",
                     "#chatMenuBtn", "#homeBtn", "#composer", "#splash", "#castBar"]) {
    document.querySelector(sel)?.remove();
  }
  const bar = $(".bar h1");
  if (bar) bar.textContent = "Hearth";
  const thread = $("#thread");
  if (!thread) return;
  thread.hidden = false;
  thread.innerHTML = "";
  /*
   * Whoever this is, they reached a Hearth whose owner opened its door — for
   * their own computer (desk mode) or for a table. The owner's case first:
   * the phone is showing a code for exactly this, and the right one makes
   * this browser theirs for good. A guest whose seat has gone is the second
   * case, and gets the same plain sentence it always did, below.
   */
  const mine = document.createElement("div");
  mine.className = "empty pairbox";
  mine.innerHTML = `<h3>Is this your Hearth?</h3>` +
    `<p>Enter the code your phone is showing, under Connection → ` +
    `<em>Use this library from your computer</em>.</p>` +
    `<form id="pairForm"><input id="pairCode" inputmode="numeric" autocomplete="one-time-code" ` +
    `maxlength="7" placeholder="123 456" aria-label="Code from your phone">` +
    `<button class="solid" type="submit">Open my library</button></form>` +
    `<p class="hint" id="pairHint"></p>`;
  thread.append(mine);

  const note = document.createElement("div");
  note.className = "empty seatnote";
  note.innerHTML = `<h3>Here for a seat at someone's table?</h3>` +
    `<p>The browser has forgotten which chair was yours — which happens on its own ` +
    `if the tab was private, or if it has been a while. Nothing has been lost at ` +
    `their end. Ask whoever invited you for the link again, and open it once more.</p>`;
  thread.append(note);

  $("#pairCode").focus();
  $("#pairForm").onsubmit = async (e) => {
    e.preventDefault();
    const r = await fetch("/pair", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: $("#pairCode").value }),
    }).then((x) => x.json()).catch(() => ({ error: "Could not reach the phone." }));
    if (r.ok) { location.replace("/"); return; }
    $("#pairHint").textContent = r.error ?? "That did not work.";
  };
}

/* ---- everything, from one box -----------------------------------------------
   A deep app with its depth behind a gear icon is an app most people only ever
   use the top of. Presets as reorderable blocks, regex, extensions, branching,
   lorebook binding, a tabletop: all of it real, most of it unfindable unless
   you already knew it was there.

   This is the way through to all of it without knowing where any of it lives.
   Ctrl+K, type, enter. Characters, chats, books, presets, every panel, the
   handful of things you actually do, and — the one nothing else in this space
   does properly — the text of every message you have ever sent or been sent. */

const PAL_LIMIT = 9;
let palRows = [];
let palAt = 0;
let palSeq = 0;

/**
 * Subsequence matching, the way every command palette works.
 *
 * "swp" finds "Swipes at the table" because the letters appear in order, and a
 * run of them together scores higher than the same letters scattered. Nobody
 * types a whole word into one of these; they type the shape of it.
 */
function fuzzy(needle, hay) {
  if (!needle) return 0;
  const n = needle.toLowerCase(), h = String(hay ?? "").toLowerCase();
  // A straight substring is always the better answer, and a hit at the start
  // of a word is what somebody meant when they typed three letters.
  const direct = h.indexOf(n);
  if (direct === 0) return 1000;
  if (direct > 0) return 800 - Math.min(direct, 200) + (/\W/.test(h[direct - 1]) ? 100 : 0);

  let i = 0, score = 0, run = 0;
  for (const ch of h) {
    if (ch === n[i]) { i++; run++; score += 10 + run * 6; }
    else run = 0;
    if (i === n.length) return score;
  }
  return 0;
}

/** Everything the palette can offer, gathered fresh each time it opens. */
function palSources() {
  const rows = [];
  const add = (kind, label, sub, run, icon) => rows.push({ kind, label, sub, run, icon });

  for (const ch of castCache) {
    add("Character", ch.name,
      ch.chats?.length ? `${ch.chats.length} chat${ch.chats.length > 1 ? "s" : ""}` : "no chats yet",
      () => (ch.chats?.[0] ? openChat(ch.chats[0].id) : startChat(ch.id)),
      medallion(ch.avatar, ch.name));
    for (const c of (ch.chats ?? []).slice(0, 6)) {
      add("Chat", c.title || "Untitled", `${ch.name} · ${c.turns} turns`,
        () => openChat(c.id), medallion(ch.avatar, ch.name));
    }
  }
  for (const b of books) {
    add("Lorebook", b.name, `${b.entries.length} entries`, () => openBook(b));
  }
  for (const p of presetsCache) {
    add("Preset", p.name, p.is_active ? "active" : "switch to this",
      async () => { await api(`/presets/${p.id}/activate`, { method: "POST" }); refreshPresets(); });
  }
  for (const [tab, name] of [
    ["cast", "Cast"], ["you", "You and your personas"], ["lore", "Lorebooks"],
    ["presets", "Presets and sampling"], ["regex", "Regex scripts"],
    ["look", "Look and theme"], ["kinds", "Classes and races"], ["table", "The table"],
    ["connection", "Connection, keys and model"], ["behavior", "Behavior"],
    ["data", "Import and export"], ["extensions", "Extensions"],
  ]) {
    add("Go to", name, "panel", () => {
      openDrawer?.();
      document.querySelector(`.chainlink[data-tab="${tab}"]`)?.click();
    });
  }
  add("Do", "New chat with…", "pick a character", () => {
    openDrawer?.();
    document.querySelector('.chainlink[data-tab="cast"]')?.click();
  });
  add("Do", "Roll dice", "the composer's die", () => $("#diceBtn")?.click());
  add("Do", document.body.dataset.mode === "tabletop" ? "Leave tabletop mode" : "Enter tabletop mode",
    "the door", () => setMode(document.body.dataset.mode === "tabletop" ? "story" : "tabletop"));
  add("Do", "The story tree", "where this chat forked", () => showTree?.());
  return rows;
}

function palDraw() {
  const list = $("#palList");
  $("#palCount").textContent = palRows.length ? `${palRows.length} found` : "";
  if (!palRows.length) {
    list.innerHTML = `<p class="palempty">Nothing matches that.</p>`;
    return;
  }
  list.innerHTML = palRows.map((r, i) => `
    <button class="palrow${i === palAt ? " at" : ""}" data-i="${i}" role="option"
            aria-selected="${i === palAt}">
      <span class="palicon">${r.icon ?? ""}</span>
      <span class="paltext">
        <span class="pallabel">${esc(r.label)}</span>
        ${r.sub ? `<span class="palsub">${esc(r.sub)}</span>` : ""}
      </span>
      <span class="palkind">${esc(r.kind)}</span>
    </button>`).join("");
  for (const b of list.children) {
    if (!b.dataset) continue;
    b.onmousemove = () => { if (palAt !== +b.dataset.i) { palAt = +b.dataset.i; palDraw(); } };
    b.onclick = () => palRun(+b.dataset.i);
  }
  list.children[palAt]?.scrollIntoView({ block: "nearest" });
}

async function palSearch(q) {
  const mine = ++palSeq;
  /*
   * An empty box offers what you would actually want next, not the alphabet.
   *
   * Ranking nothing against nothing sorted the whole library by name and
   * filled the list with everybody whose name begins with A, which is a worse
   * answer than showing nothing at all. Where you were, and the handful of
   * things there are to do.
   */
  const all = palSources();
  const local = q
    ? all
        .map((r) => ({ r, score: fuzzy(q, r.label + " " + (r.sub ?? "")) }))
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, PAL_LIMIT)
        .map((x) => x.r)
    : [
        ...all.filter((r) => r.kind === "Chat").slice(0, 4),
        ...all.filter((r) => r.kind === "Do"),
      ].slice(0, PAL_LIMIT);

  palRows = local;
  palAt = 0;
  palDraw();

  /*
   * And what you actually said, which is the part no other frontend does.
   *
   * Fetched rather than filtered, because it is the whole library and there
   * are far too many messages to hold in the page. Sequence-guarded: typing
   * is faster than a round trip and the answer to "hel" must not land on top
   * of the answer to "hello".
   */
  if (q.length < 2) return;
  let hits = [];
  try { hits = await api(`/search?q=${encodeURIComponent(q)}`); } catch { return; }
  if (mine !== palSeq || !Array.isArray(hits)) return;

  for (const h of hits.slice(0, 6)) {
    palRows.push({
      kind: "Said", label: h.snippet,
      sub: `${h.character_name}${h.title ? ` · ${h.title}` : ""} · ${ago(h.created_at)}`,
      icon: medallion(h.avatar, h.character_name),
      run: () => openChat(h.chat_id),
    });
  }
  palDraw();
}

function palRun(i) {
  const row = palRows[i];
  if (!row) return;
  closePalette();
  row.run();
}

function openPalette() {
  const el = $("#palette");
  if (!el || !el.hidden) return;
  el.hidden = false;
  $("#palInput").value = "";
  palSearch("");
  $("#palInput").focus();
}

function closePalette() {
  const el = $("#palette");
  if (el) el.hidden = true;
}

$("#palInput").oninput = (e) => palSearch(e.target.value.trim());
$("#palette").onclick = (e) => { if (e.target.id === "palette") closePalette(); };

$("#palInput").onkeydown = (e) => {
  if (e.key === "Escape") { closePalette(); return; }
  if (e.key === "Enter") { e.preventDefault(); palRun(palAt); return; }
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    if (!palRows.length) return;
    palAt = (palAt + (e.key === "ArrowDown" ? 1 : -1) + palRows.length) % palRows.length;
    palDraw();
  }
};

addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    $("#palette").hidden ? openPalette() : closePalette();
  }
});

/* ---- the roll log -----------------------------------------------------------
   Every table keeps one, and for the same reason: it is the only proof a
   player has that the dice were not quietly decided by whoever is narrating.
   Hearth's have always been honest — thrown on the server, never by the model
   — but "trust me" is not evidence and a scrollback is.

   It is also just nice to look at. Twenty rolls into an evening you can see
   the shape of your own luck. */

const ROLL_KIND = { dice: "Dice", check: "Check", attack: "Attack", initiative: "Initiative" };

async function openRollLog() {
  const box = $("#rollList");
  box.innerHTML = `<p class="hint">Reading the log…</p>`;
  $("#rollStats").textContent = "";
  $("#rollDialog").showModal();

  let rolls = [];
  try { rolls = await api(`/chats/${S.chatId}/rolls`); } catch {}
  if (!Array.isArray(rolls) || !rolls.length) {
    box.innerHTML = `<p class="hint">Nothing thrown in this game yet.</p>`;
    return;
  }

  box.innerHTML = rolls.map((r) => {
    /*
     * A natural twenty and a natural one are the two results anybody
     * remembers, so they are the two the log picks out. Read off the working
     * rather than the total, since a 20 with a +3 on it is a 23 and still the
     * thing that happened.
     */
    const die = /:\s*(\d+)/.exec(r.detail)?.[1];
    const crit = r.kind !== "initiative" && die === "20";
    const fumble = r.kind !== "initiative" && die === "1";
    return `<div class="rollrow${crit ? " crit" : ""}${fumble ? " fumble" : ""}">
      <span class="rolltotal">${r.total}</span>
      <span class="rollmid">
        <span class="rolllabel">${esc(r.label)}${crit ? " · natural twenty" : ""}${fumble ? " · natural one" : ""}</span>
        <span class="rolldetail">${esc(r.detail)}</span>
      </span>
      <span class="rollwhen">
        <span class="rollkind">${esc(ROLL_KIND[r.kind] ?? r.kind)}</span>
        <span>${ago(r.created_at)}</span>
      </span>
    </div>`;
  }).join("");

  // The shape of your own luck, which is half the reason to keep one.
  const d20s = rolls
    .filter((r) => r.kind !== "initiative")
    .map((r) => Number(/:\s*(\d+)/.exec(r.detail)?.[1]))
    .filter((n) => Number.isFinite(n) && n <= 20);
  if (d20s.length > 2) {
    const mean = d20s.reduce((a, b) => a + b, 0) / d20s.length;
    const nat20 = d20s.filter((n) => n === 20).length;
    const nat1 = d20s.filter((n) => n === 1).length;
    $("#rollStats").textContent =
      `${rolls.length} rolls · average ${mean.toFixed(1)} · ${nat20} nat 20 · ${nat1} nat 1`;
  } else {
    $("#rollStats").textContent = `${rolls.length} roll${rolls.length === 1 ? "" : "s"}`;
  }
}

$("#rollClose").onclick = () => $("#rollDialog").close();

/* ---- what the room sounds like ----------------------------------------------
   Rain, wind, a fire, the sea, a room full of people. All of it made here out
   of filtered noise rather than shipped as audio files — the same trick the
   quill uses, and the reason this costs nothing to download and belongs to
   nobody. A loop of real rain is a licence and four megabytes; this is thirty
   lines and it never repeats, because there is no loop to repeat.

   Off unless asked for, per chat, and it only ever starts from a press —
   browsers refuse to make noise otherwise, and they are right to. */

const AMBIENCE = {
  rain:   { label: "Rain",          hint: "steady, close, on a roof" },
  wind:   { label: "Wind",          hint: "open country, moving" },
  fire:   { label: "A fire",        hint: "low, with the odd crack" },
  sea:    { label: "The sea",       hint: "long, slow, further off" },
  room:   { label: "A room of people", hint: "murmur, no words in it" },
};

const ambience = (() => {
  let ctx = null, noise = null, out = null, chain = null, timer = 0;
  let playing = "";

  /** Two seconds of noise, looped. Long enough that the ear finds no seam. */
  function makeNoise(context) {
    const buf = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const d = buf.getChannelData(0);
    // Brown-ish rather than white: white noise is a hiss, and everything here
    // is meant to be weather rather than a broken television.
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
    return buf;
  }

  /** A slow wander, so nothing sits perfectly still. */
  function drift(param, low, high, seconds) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 1 / seconds;
    depth.gain.value = (high - low) / 2;
    param.value = (high + low) / 2;
    lfo.connect(depth).connect(param);
    lfo.start();
    return lfo;
  }

  function build(kind) {
    const nodes = [];
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    if (kind === "rain") {
      filter.type = "highpass"; filter.frequency.value = 900;
      const shelf = ctx.createBiquadFilter();
      shelf.type = "lowpass"; shelf.frequency.value = 6000;
      gain.gain.value = 0.34;
      noise.connect(filter).connect(shelf).connect(gain);
      nodes.push(drift(gain.gain, 0.26, 0.38, 11));
    } else if (kind === "wind") {
      filter.type = "bandpass"; filter.Q.value = 0.7;
      gain.gain.value = 0.5;
      noise.connect(filter).connect(gain);
      nodes.push(drift(filter.frequency, 260, 900, 17));
      nodes.push(drift(gain.gain, 0.22, 0.6, 9));
    } else if (kind === "fire") {
      filter.type = "lowpass"; filter.frequency.value = 420;
      gain.gain.value = 0.6;
      noise.connect(filter).connect(gain);
      nodes.push(drift(gain.gain, 0.42, 0.7, 5));
      // And the crackle, which is the whole difference between a fire and a
      // rumble: short bright bursts at uneven intervals.
      const crack = () => {
        if (!ctx || playing !== "fire") return;
        const b = ctx.createBufferSource();
        b.buffer = noise.buffer;
        b.loop = true;
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass"; hp.frequency.value = 1800;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.25 + Math.random() * 0.3, ctx.currentTime + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.07 + Math.random() * 0.08);
        b.connect(hp).connect(g).connect(out);
        b.start();
        b.stop(ctx.currentTime + 0.3);
        timer = setTimeout(crack, 180 + Math.random() * 1400);
      };
      timer = setTimeout(crack, 400);
    } else if (kind === "sea") {
      filter.type = "lowpass"; filter.Q.value = 1.2;
      gain.gain.value = 0.5;
      noise.connect(filter).connect(gain);
      // Long and slow. A wave is about nine seconds and that is most of why
      // the sea sounds like the sea rather than like wind.
      nodes.push(drift(filter.frequency, 260, 1400, 9));
      nodes.push(drift(gain.gain, 0.14, 0.62, 9));
    } else {
      // A room of people: the shape of speech with none of the words, which is
      // what a crowd actually sounds like from across it.
      filter.type = "bandpass"; filter.frequency.value = 500; filter.Q.value = 1.4;
      gain.gain.value = 0.42;
      noise.connect(filter).connect(gain);
      nodes.push(drift(filter.frequency, 380, 780, 4.5));
      nodes.push(drift(gain.gain, 0.3, 0.5, 3.1));
    }

    gain.connect(out);
    return { nodes, gain, filter };
  }

  function stop() {
    playing = "";
    if (timer) { clearTimeout(timer); timer = 0; }
    if (chain) {
      for (const n of chain.nodes) { try { n.stop(); } catch {} }
      try { chain.gain.disconnect(); } catch {}
      chain = null;
    }
    if (noise) { try { noise.stop(); } catch {} noise = null; }
  }

  return {
    /** What is playing, so the picker can show it. */
    get current() { return playing; },

    /**
     * Start, stop, or change. Called from a press, which is the only way a
     * browser will let anything make a sound.
     */
    play(kind) {
      if (!AMBIENCE[kind]) { stop(); return; }
      if (playing === kind) return;
      stop();
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        out = ctx.createGain();
        out.gain.value = 0.5;
        out.connect(ctx.destination);
      }
      ctx.resume?.();
      noise = ctx.createBufferSource();
      noise.buffer = makeNoise(ctx);
      noise.loop = true;
      playing = kind;
      chain = build(kind);
      noise.start();
      // Faded in, because a room that starts at full volume is a jump scare.
      out.gain.cancelScheduledValues(ctx.currentTime);
      out.gain.setValueAtTime(0.0001, ctx.currentTime);
      out.gain.exponentialRampToValueAtTime(0.5, ctx.currentTime + 1.4);
    },

    stop,
    /** True once a press has woken the audio context; see applyChatRoom. */
    get awake() { return !!ctx && ctx.state === "running"; },
  };
})();

/**
 * The room this chat is in: its gilt, and what it sounds like.
 *
 * Both are per-chat and both fall back to nothing, which is what every chat
 * that existed before this wants. The colour is set on the root so every gold
 * thing in the app follows it at once — the ornament, the plates, the dice —
 * rather than being applied in eighty places that would fall out of step.
 *
 * The sound is only ever *resumed*, never started, unless it was you who
 * pressed something. A browser will not make a noise on a page load and it is
 * right not to; opening a chat is not consent to be made to hear rain.
 */
function applyChatRoom() {
  window.hearthMusic?.follow(chatMeta);
  const r = document.documentElement.style;
  const accent = chatMeta?.accent || "";
  if (accent) {
    r.setProperty("--lumiverse-primary", accent);
    // The two shades that hang off it, so hovers and muted text stay related
    // to the colour rather than to the gold they used to be.
    r.setProperty("--lumiverse-primary-hover",
      `color-mix(in srgb, ${accent} 78%, white)`);
    r.setProperty("--lumiverse-primary-muted",
      `color-mix(in srgb, ${accent} 68%, black)`);
  } else {
    for (const k of ["--lumiverse-primary", "--lumiverse-primary-hover", "--lumiverse-primary-muted"]) {
      r.removeProperty(k);
    }
    applyTheme?.();
  }

  const want = chatMeta?.ambience || "";
  if (!want) { ambience.stop(); return; }
  // Already awake means a press happened at some point in this session, so
  // carrying the sound from chat to chat is a continuation rather than a
  // surprise. Otherwise it waits for Chat settings.
  if (ambience.awake) ambience.play(want);
}

/* ---- panel chrome -----------------------------------------------------------
   The drawer used to open on two rows of icons before you reached anything you
   came for: a strip of tabs, then a strip of tools, then rows that each carried
   four more buttons at rest. That is the shape of a cockpit, and it is why it
   read as SillyTavern however carefully everything was drawn.

   The rule underneath the fix: controls at rest should be the quietest thing in
   the panel, and the content — names, faces, spines — the loudest. So the tools
   move behind one ⋯, and the ones that only mean something while you are
   choosing several move to a bar that does not exist until you are.

   Every button keeps its own id and its own handler; this only moves them. */

function wirePanelChrome() {
  for (const panel of document.querySelectorAll(".panel")) {
    const head = panel.querySelector(":scope > .panelhead");
    if (!head) continue;
    const menu = head.querySelector(".moremenu");
    const more = head.querySelector(".panelmore");

    // Only a toolbar that belongs to the panel itself — the ones nested inside
    // a collapsible section are that section's, and are already out of the way.
    const bar = panel.querySelector(":scope > .listbar");
    if (bar) {
      const sel = document.createElement("div");
      sel.className = "selbar";

      for (const el of [...bar.children]) {
        if (el.classList.contains("grow")) continue;
        // Anything that only means something once you have picked something
        // belongs with the picking, not in a menu you opened beforehand.
        if (/(Count|Delete|Group|Batch)$/.test(el.id)) { sel.append(el); continue; }
        if (el.tagName !== "BUTTON" && el.tagName !== "LABEL") { menu.append(el); continue; }
        el.classList.add("morerow");
        const label = document.createElement("span");
        label.textContent = el.title || el.getAttribute("aria-label") || "";
        el.append(label);
        menu.append(el);
      }
      bar.remove();
      if (sel.children.length) panel.append(sel);
      if (menu.children.length) more.hidden = false;
    }

    if (more) {
      more.onclick = (e) => {
        e.stopPropagation();
        const open = menu.hidden;
        closeAllMenus();
        menu.hidden = !open;
        more.setAttribute("aria-expanded", String(open));
      };
      // Choosing something should put the menu away; the handler on the button
      // itself has already run by the time this fires.
      menu.onclick = (e) => { if (e.target.closest("button")) closeAllMenus(); };
    }
  }

  /*
   * How many of the thing this panel is for.
   *
   * Watched rather than pushed, so every list that draws itself gets a count
   * without any of them having to remember to say so — and the lorebooks get
   * one whichever of their two views is showing.
   */
  for (const slot of document.querySelectorAll("[data-count-for]")) {
    const id = slot.dataset.countFor;
    if (!id) continue;
    const list = document.getElementById(id);
    if (!list) continue;
    const shelf = id === "loreList" ? document.getElementById("loreShelf") : null;
    const paint = () => {
      const n = (shelf && !shelf.hidden)
        ? shelf.querySelectorAll(".spine").length
        : list.querySelectorAll(":scope > .rowwrap, :scope > .item, :scope > .lorerow").length;
      slot.textContent = n ? String(n) : "";
    };
    new MutationObserver(paint).observe(list, { childList: true });
    if (shelf) new MutationObserver(paint).observe(shelf, { childList: true, attributes: true, attributeFilter: ["hidden"] });
    paint();
  }
}

/**
 * Shuts every panel's "more" menu. Runs on every click in the document, which
 * is why it checks before it writes.
 *
 * Setting `hidden = true` on something already hidden still rewrites the
 * attribute, and there are thirteen panels — so an unguarded version of this
 * put twenty-six attribute mutations on the page for every click anywhere in
 * the app, including clicks with no menu open, which is nearly all of them.
 * Nothing broke. But extensions are handed a MutationObserver over the same
 * tree, and they were being woken twenty-six times to be told nothing.
 */
function closeAllMenus() {
  for (const m of document.querySelectorAll(".moremenu:not(.popmenu)")) if (!m.hidden) m.hidden = true;
  for (const b of document.querySelectorAll(".panelmore")) {
    if (b.getAttribute("aria-expanded") === "true") b.setAttribute("aria-expanded", "false");
  }
}
addEventListener("click", closeAllMenus);
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  closeAllMenus();
  closeChain();
  $("#composer").dataset.guided = "false";
  $("#plusBtn")?.setAttribute("aria-expanded", "false");
});

wirePanelChrome();

/* ---- apocrypha ---------------------------------------------------------------
   The second shelf in the bookcase. The Archives are the lorebooks — what is
   so. The Apocrypha are stories not yet told: a premise, then chapters and
   scenes, for a chat to follow one scene at a time. See src/apocrypha.ts for
   why the model only ever sees the scene it is in.

   A book with no scenes is an omen: an idea, standing slimmer on the shelf
   until it is given a chapter. */

let apocrypha = [];
let pulledApoc = null;
let editingApoc = null;
/** Which book the open chat follows, so its spine can wear the ribbon. */
let followedApoc = null;
let shelfWing = "archives";
try { if (localStorage.getItem("hearth.shelfWing") === "apocrypha") shelfWing = "apocrypha"; } catch {}

const JSON_HEADERS = { "content-type": "application/json" };
const sceneCount = (a) => a.chapters.reduce((n, c) => n + c.scenes.length, 0);
// Not crypto.randomUUID: that only exists in a secure context, and a guest
// reaching a hosted table over plain http is not one. The server gives every
// chapter and scene a proper id on save anyway.
const draftId = () => "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function showWing(w) {
  shelfWing = w;
  try { localStorage.setItem("hearth.shelfWing", w); } catch {}
  for (const b of document.querySelectorAll(".shelfwings [data-wing]")) {
    const on = b.dataset.wing === w;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", String(on));
  }
  $("#archivesWing").hidden = w !== "archives";
  $("#apocWing").hidden = w !== "apocrypha";
  if (w === "apocrypha") refreshApocrypha();
}
document.querySelector(".shelfwings").onclick = (e) => {
  const b = e.target.closest("[data-wing]");
  if (b) showWing(b.dataset.wing);
};

async function refreshApocrypha() {
  const r = await api("/apocrypha");
  if (!Array.isArray(r)) return;
  apocrypha = r;
  const t = S.chatId ? await api(`/chats/${S.chatId}/apocrypha`) : null;
  followedApoc = t?.book?.id ?? null;
  renderApocShelf();
}

function apocSpine(a) {
  const seed = spineSeed(a.name);
  const n = sceneCount(a);
  const omen = n === 0;
  const w = omen ? 18 + (seed % 3) * 3 : 30 + (seed % 5) * 5;
  const h = (omen ? 110 : 132) + ((seed >> 3) % 6) * 9;
  const leather = LEATHERS[(seed >> 7) % LEATHERS.length];
  const what = omen ? "an omen — no scenes yet" : `${n} scene${n === 1 ? "" : "s"}`;
  return `<div role="button" tabindex="0" class="spine${omen ? " omen" : ""}${a.id === followedApoc ? " inplay" : ""}"
      data-apoc="${a.id}" style="--w:${w}px;--h:${h}px;--leather:${leather}" title="${esc(a.name)} — ${what}">
      <span class="band"></span>
      <span class="spinetitle">${esc(a.name)}</span>
      <span class="band"></span>
      ${omen ? "" : `<span class="spinecount">${n}</span>`}
    </div>`;
}

function renderApocShelf() {
  const shelf = $("#apocShelf");
  if (!shelf) return;
  shelf.innerHTML = apocrypha.length
    ? apocrypha.map(apocSpine).join("")
    : `<p class="hint">No stories on this shelf yet.</p>`;
  for (const s of shelf.querySelectorAll("[data-apoc]")) {
    s.classList.toggle("pulled", s.dataset.apoc === pulledApoc);
    s.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); s.click(); }
    };
    s.onclick = () => {
      pulledApoc = pulledApoc === s.dataset.apoc ? null : s.dataset.apoc;
      renderApocShelf();
    };
  }
  renderPulledApoc();
}

function renderPulledApoc() {
  const box = $("#apocDetail");
  const a = apocrypha.find((x) => x.id === pulledApoc);
  if (!a) { box.hidden = true; return; }
  const n = sceneCount(a);
  const chapters = a.chapters.length;
  box.hidden = false;
  box.innerHTML =
    `<div class="pulledhead">` +
    `<span class="pulledname">${esc(a.name)}</span>` +
    `<span class="pulledcount">${n
      ? `${chapters} chapter${chapters === 1 ? "" : "s"} · ${n} scene${n === 1 ? "" : "s"}`
      : "An omen"}</span>` +
    `</div>` +
    (a.premise ? `<p class="hint">${esc(a.premise)}</p>` : "") +
    `<div class="pulledacts">` +
    `<button class="ghost" data-edit>Open and edit</button>` +
    (S.chatId && n
      ? `<button class="ghost" data-follow>${a.id === followedApoc ? "Followed in this chat" : "Follow in this chat"}</button>`
      : "") +
    `<button class="ghost" data-export>Export</button>` +
    `<button class="ghost" data-export-md>Export as an outline</button>` +
    `<button class="ghost danger" data-del>Delete</button>` +
    `</div>`;
  box.onclick = async (e) => {
    if (e.target.closest("[data-edit]")) return openApoc(a);
    if (e.target.closest("[data-export]")) return exportApoc(a, "json");
    if (e.target.closest("[data-export-md]")) return exportApoc(a, "md");
    if (e.target.closest("[data-follow]")) {
      if (a.id === followedApoc) return;
      const r = await api(`/chats/${S.chatId}/apocrypha`, {
        method: "PUT", headers: JSON_HEADERS, body: JSON.stringify({ book: a.id }),
      });
      if (r.error) return toast(r.error);
      followedApoc = a.id;
      renderApocShelf();
      refreshTaleNav();
      return toast(`This chat now follows ${a.name}.`);
    }
    if (e.target.closest("[data-del]")) {
      if (!(await ask(`Delete “${a.name}”?`, "It goes to the bin. Chats that follow it keep their place if you put it back."))) return;
      const r = await api(`/apocrypha/${a.id}`, { method: "DELETE" });
      pulledApoc = null;
      await refreshApocrypha();
      refreshTaleNav();
      offerUndo(r, "story");
    }
  };
}

/* The editor: a premise, then chapters, each a run of scenes. Every field is
   optional — a scene can be no more than a title — and every placeholder says
   what the model will make of it, because "beats" written as a script get
   played as a script. */

const SCENE_FIELDS = [
  ["title", "Scene", "input", "A Lion Cornered"],
  ["setting", "Where and when", "input", "The Red Keep, that evening"],
  ["cast", "Who is meant to be there", "input", "Jaime, Cersei"],
  ["purpose", "What the scene is for", "textarea", "What changes because of it"],
  ["beats", "Things that could happen", "textarea", "Possibilities, not a script — the player can always go elsewhere"],
  ["ending", "Roughly where it ends", "textarea", "Where it tends to stop, not a goal to drive toward"],
];
const blankScene = () => ({ id: draftId(), title: "", setting: "", cast: "", purpose: "", beats: "", ending: "" });

function openApoc(a) {
  editingApoc = JSON.parse(JSON.stringify(a));
  $("#ap_name").value = a.name;
  $("#ap_premise").value = a.premise;
  $("#ap_steering").value = a.steering || "gentle";
  paintSteeringHint();
  renderApocChapters();
  $("#apocDialog").showModal();
}

function renderApocChapters() {
  $("#ap_omen").hidden = sceneCount(editingApoc) > 0;
  $("#ap_chapters").innerHTML = editingApoc.chapters.map((ch, ci) =>
    `<section class="apocchapter">` +
    `<div class="apocchead">` +
    randField(`<input data-ci="${ci}" data-f="title" value="${esc(ch.title)}" placeholder="Chapter ${ci + 1}" aria-label="Chapter title">`, "chapter.title", ci, "", "grow") +
    `<button class="ico" data-rmchapter="${ci}" title="Remove chapter" aria-label="Remove chapter">${ICON.del}</button>` +
    `</div>` +
    randField(`<textarea rows="2" data-ci="${ci}" data-f="summary" placeholder="What this chapter is about (optional)">${esc(ch.summary)}</textarea>`, "chapter.summary", ci) +
    ch.scenes.map((sc, si) =>
      `<details class="entry apocscene"${sc.title ? "" : " open"}>` +
      `<summary><span class="etitle">${esc(sc.title || "Untitled scene")}</span>` +
      `<span class="ekeys">${esc(sc.setting)}</span>` +
      `<button class="ico" data-rmscene="${ci}:${si}" title="Remove scene" aria-label="Remove scene">${ICON.del}</button></summary>` +
      `<div class="ebody">` +
      SCENE_FIELDS.map(([f, label, kind, hint]) => `<label>${label}${randField(kind === "input"
        ? `<input data-ci="${ci}" data-si="${si}" data-f="${f}" value="${esc(sc[f])}" placeholder="${esc(hint)}">`
        : `<textarea rows="3" data-ci="${ci}" data-si="${si}" data-f="${f}" placeholder="${esc(hint)}">${esc(sc[f])}</textarea>`,
        `scene.${f}`, ci, si)}</label>`,
      ).join("") +
      `</div></details>`,
    ).join("") +
    `<button class="linkish" data-addscene="${ci}">Add a scene</button>` +
    `</section>`,
  ).join("");
}

$("#ap_chapters").addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.ci === undefined) return;
  const ch = editingApoc.chapters[+el.dataset.ci];
  (el.dataset.si === undefined ? ch : ch.scenes[+el.dataset.si])[el.dataset.f] = el.value;
  // The folded heading names the scene; keep it in step with what is typed.
  if (el.dataset.si !== undefined && (el.dataset.f === "title" || el.dataset.f === "setting")) {
    const head = el.closest("details")?.querySelector(el.dataset.f === "title" ? ".etitle" : ".ekeys");
    if (head) head.textContent = el.value || (el.dataset.f === "title" ? "Untitled scene" : "");
  }
});

$("#ap_chapters").addEventListener("click", async (e) => {
  const add = e.target.closest("[data-addscene]");
  const rmScene = e.target.closest("[data-rmscene]");
  const rmChapter = e.target.closest("[data-rmchapter]");
  if (add) {
    editingApoc.chapters[+add.dataset.addscene].scenes.push(blankScene());
    renderApocChapters();
  } else if (rmScene) {
    // Inside a <summary>, where a click would otherwise fold the scene too.
    e.preventDefault();
    if (!(await ask("Remove this scene?"))) return;
    const [ci, si] = rmScene.dataset.rmscene.split(":").map(Number);
    editingApoc.chapters[ci].scenes.splice(si, 1);
    renderApocChapters();
  } else if (rmChapter) {
    if (!(await ask("Remove this chapter and every scene in it?"))) return;
    editingApoc.chapters.splice(+rmChapter.dataset.rmchapter, 1);
    renderApocChapters();
  }
});

$("#ap_addChapter").onclick = () => {
  editingApoc.chapters.push({ id: draftId(), title: "", summary: "", scenes: [blankScene()] });
  renderApocChapters();
};

$("#ap_close").onclick = () => $("#apocDialog").close();

/** What each strength of steering does, said under the choice. */
const STEERING_HINTS = {
  gentle: "The story leans toward the plan and never pushes. Scenes take as long as they take.",
  guided: "Each scene's purpose is something the story works toward, a step at a time, through the world and the other characters.",
  firm: "The story drives each scene to its ending within a few replies. Your character's choices stay yours.",
};
function paintSteeringHint() {
  $("#ap_steeringHint").textContent = STEERING_HINTS[$("#ap_steering").value] ?? "";
}
$("#ap_steering").onchange = paintSteeringHint;

/**
 * A die in every field of the story editor: a fresh take on that one field,
 * written by the model with the rest of the plan in view. It replaces what is
 * there — that is what a randomize button is for — and the toast offers the
 * old text back. Nothing is saved until Save.
 */
const DIE = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="9" cy="9" r="1.1"/><circle cx="15" cy="15" r="1.1"/><circle cx="15" cy="9" r="1.1"/><circle cx="9" cy="15" r="1.1"/><circle cx="12" cy="12" r="1.1"/></svg>`;

function randField(control, field, ci = "", si = "", extra = "") {
  return `<span class="randwrap ${extra}">${control}<button type="button" class="randbtn" data-rand="${field}"` +
    ` data-ci="${ci}" data-si="${si}" title="Randomize" aria-label="Randomize">${DIE}</button></span>`;
}

$("#apocDialog").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-rand]");
  if (!b || b.disabled) return;
  e.preventDefault();
  const box = b.parentElement.querySelector("input, textarea");
  const field = b.dataset.rand;
  b.disabled = true;
  b.classList.add("rolling");
  try {
    const r = await api("/apocrypha/write", {
      method: "POST", headers: JSON_HEADERS,
      body: JSON.stringify({
        what: "field", field, chapter: b.dataset.ci, scene: b.dataset.si,
        book: { name: $("#ap_name").value, premise: $("#ap_premise").value, chapters: editingApoc.chapters },
      }),
    });
    if (r?.error) return toast(r.error);
    const before = box.value;
    const put = (v) => {
      box.value = v;
      // Through the editor's own listener, so the draft and the folded heading follow.
      box.dispatchEvent(new Event("input", { bubbles: true }));
    };
    put(r.value);
    // The old text back, offered in the field itself: the editor is a modal
    // dialog, and a toast sits underneath it where nobody can press it.
    b.parentElement.querySelector(".randundo")?.remove();
    if (before.trim()) {
      const undo = document.createElement("button");
      undo.type = "button";
      undo.className = "randundo linkish";
      undo.textContent = "Undo";
      undo.onclick = (ev) => { ev.preventDefault(); put(before); undo.remove(); };
      b.after(undo);
      setTimeout(() => undo.remove(), 10000);
    }
  } catch {
    toast("The model could not be reached.");
  } finally {
    b.disabled = false;
    b.classList.remove("rolling");
  }
});

$("#ap_save").onclick = async () => {
  const r = await api("/apocrypha/" + editingApoc.id, {
    method: "PUT", headers: JSON_HEADERS,
    body: JSON.stringify({ name: $("#ap_name").value, premise: $("#ap_premise").value, chapters: editingApoc.chapters,
      steering: $("#ap_steering").value }),
  });
  if (r.error) return toast(r.error);
  $("#apocDialog").close();
  await refreshApocrypha();
  toast("Story saved.");
};

$("#apocImportBtn").onclick = () => $("#apocImport").click();
$("#apocImport").onchange = async (e) => {
  const files = [...(e.target.files ?? [])];
  e.target.value = "";
  let made = 0;
  for (const file of files) {
    const r = await api("/apocrypha/import", {
      method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ text: await file.text(), filename: file.name }),
    });
    if (r?.error) { toast(`${file.name}: ${r.error}`); continue; }
    made += r.books.length;
    if (r.books.length) pulledApoc = r.books[0].id;
  }
  if (!made) return;
  await refreshApocrypha();
  toast(made === 1 ? "Story imported." : `${made} stories imported.`);
};

async function exportApoc(a, format) {
  const r = await api(`/apocrypha/${a.id}/export${format === "md" ? "?format=md" : ""}`);
  if (r?.error) return toast(r.error);
  saveFile(r.filename, r.text, format === "md" ? "text/markdown" : "application/json");
}

$("#newApocBtn").onclick = async () => {
  const name = await askFor("Name this story", "");
  if (name === null) return;
  const r = await api("/apocrypha", { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ name }) });
  if (r.error) return toast(r.error);
  pulledApoc = r.id;
  await refreshApocrypha();
  const made = apocrypha.find((a) => a.id === r.id);
  if (made) openApoc(made);
};

/* In Chat settings: which story this chat follows, where it has got to, and
   the one button that matters while playing — this scene is done. All of it
   takes effect at once rather than waiting for Save, because it is the
   chat's place in a book, not a setting of the room. */

let sceneTale = { book: null, mark: null };

async function renderTale() {
  if (!S.chatId) return;
  const [list, tale] = await Promise.all([api("/apocrypha"), api(`/chats/${S.chatId}/apocrypha`)]);
  if (Array.isArray(list)) apocrypha = list;
  sceneTale = tale && !tale.error ? tale : { book: null, mark: null };
  const followable = apocrypha.filter((a) => sceneCount(a) > 0);
  $("#sceneTale").innerHTML =
    `<option value="">None — let the story find its own way</option>` +
    followable.map((a) =>
      `<option value="${a.id}"${a.id === sceneTale.book?.id ? " selected" : ""}>${esc(a.name)}</option>`).join("");
  drawTaleScenes();
}

/** Whether stories are played blind: the switch while it is on the page, the saved setting when it is not. */
let taleBlind = false;
function playingBlind() {
  const box = $("#apocrypha_blind");
  return box ? box.checked : taleBlind;
}

function drawTaleScenes() {
  const box = $("#sceneTaleScenes");
  const { book, mark } = sceneTale;
  $("#sceneTaleActs").hidden = !(book && mark?.scene);
  if (!book || !mark) { box.innerHTML = ""; return; }
  const status = (id) => mark.scene === id ? "now" : mark.done.includes(id) ? "done"
    : mark.skipped.includes(id) ? "skipped" : "ahead";
  const WORD = { now: "Now", done: "Done", skipped: "Skipped", ahead: "" };
  // Played blind, what is ahead stays shut: a chapter not yet reached is not
  // named, and a scene not yet reached is only a place in the list.
  // The setting, not the switch: the switch is only on the page while Story World's settings are open, and with
  // them shut a book played blind showed every chapter ahead.
  const blind = playingBlind();
  box.innerHTML = book.chapters.map((ch) => {
    const reached = ch.scenes.some((sc) => status(sc.id) !== "ahead");
    if (blind && !reached) return "";
    return (ch.title ? `<div class="talechapter">${esc(ch.title)}</div>` : "") +
    ch.scenes.map((sc) => {
      const st = status(sc.id);
      if (blind && st === "ahead") {
        return `<div class="talescene ahead sealed"><span>A scene not yet told</span><em></em></div>`;
      }
      return `<button type="button" class="talescene ${st}" data-scene="${sc.id}"
          title="${st === "now" ? "The scene being played" : "Play this scene now"}">` +
        `<span>${esc(sc.title || "Untitled scene")}</span><em>${WORD[st]}</em></button>`;
    }).join("");
  }).join("") +
  (blind && book.chapters.some((ch) => !ch.scenes.some((sc) => status(sc.id) !== "ahead"))
    ? `<p class="hint">Playing blind — the rest of the story is still shut.</p>` : "") +
  (mark.scene ? "" : `<p class="hint">Every scene has been played. The story is yours from here.</p>`);
}

const taleChanged = (r) => {
  if (r.error) { toast(r.error); return; }
  sceneTale = r;
  followedApoc = r.book?.id ?? null;
  drawTaleScenes();
  paintTaleNav();
  // Moving on answers any "move to the next scene?" waiting in Story World.
  if (typeof paintWorldLine === "function") paintWorldLine();
};

/* In the composer tray: back a scene, and on to the next. Only there while
   the open chat follows a story, so a chat that does not is not asked to make
   room for two buttons it has no use for. */

/**
 * Putting the story where it actually is, by hand — for when the Steward's
 * guess is wrong, or there was no guess. Every chapter and scene, the one now
 * marked; a tap moves there. Later than now counts the scenes between as
 * played; earlier reopens. Shown in full even when playing blind: this is
 * asking to see the plan.
 */
async function openScenePicker() {
  if (!S.chatId) return;
  const r = await api(`/chats/${S.chatId}/apocrypha`);
  if (!r?.book) return toast("This chat is not following a story.");
  sceneTale = r;
  let d = $("#scenePicker");
  if (!d) {
    d = document.createElement("dialog");
    d.id = "scenePicker";
    d.className = "scenepicker";
    document.body.appendChild(d);
    d.addEventListener("click", async (e) => {
      if (e.target === d || e.target.closest("[data-close]")) return d.close();
      const pick = e.target.closest("[data-pick]");
      if (!pick || pick.classList.contains("now")) return;
      const res = await api(`/chats/${S.chatId}/apocrypha`, {
        method: "PUT", headers: JSON_HEADERS,
        body: JSON.stringify({ book: sceneTale.book.id, scene: pick.dataset.pick }),
      });
      d.close();
      taleChanged(res);
      if (!res.error) toast(`Now: ${pick.dataset.title || "an untitled scene"}`);
    });
  }
  const { book, mark } = sceneTale;
  const state = (id) => mark?.scene === id ? "now" : mark?.done.includes(id) ? "done" : mark?.skipped.includes(id) ? "skipped" : "";
  const WORD = { now: "Now", done: "Played", skipped: "Skipped", "": "" };
  d.innerHTML = `<div class="sphead"><h2>Where is the story?</h2>
      <button type="button" class="ico" data-close aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <p class="hint">Tap the scene the story is in. A later one counts the scenes before it as played; an earlier one is opened again.${playingBlind() ? " This shows the whole plan, even though you are playing blind." : ""}</p>
    <div class="splist">${book.chapters.map((ch, ci) =>
      `<div class="talechapter">${esc(ch.title || `Chapter ${ci + 1}`)}</div>` +
      ch.scenes.map((sc) => { const st = state(sc.id); return `<button type="button" class="talescene ${st || "ahead"}" data-pick="${sc.id}" data-title="${esc(sc.title)}">` +
        `<span>${esc(sc.title || "Untitled scene")}</span><em>${WORD[st]}</em></button>`; }).join("")).join("")}</div>`;
  d.showModal();
  d.querySelector(".talescene.now")?.scrollIntoView({ block: "center" });
}

const sceneList = (book) => book.chapters.flatMap((c) => c.scenes);
const sceneName = (sc) => sc?.title?.trim() || "an untitled scene";

function paintTaleNav() {
  const nav = $("#taleNav");
  if (!nav) return;
  const { book, mark } = sceneTale;
  nav.hidden = !(S.chatId && book && mark);
  if (nav.hidden) return;
  const all = sceneList(book);
  const at = all.findIndex((sc) => sc.id === mark.scene);
  const now = at >= 0 ? all[at] : null;
  // Before the first scene there is nothing to go back to; once the book has
  // run out, back means the last scene.
  $("#talePrev").disabled = at === 0 || !all.length;
  $("#taleNext").disabled = !now;
  $("#talePrev").title = "Previous scene";
  $("#taleNext").title = now ? `Scene done — next (now: ${sceneName(now)})` : "Every scene has been played";
}

/** Asked of the server whenever a different chat opens. */
async function refreshTaleNav() {
  if (!S.chatId) { sceneTale = { book: null, mark: null }; paintTaleNav(); return; }
  const r = await api(`/chats/${S.chatId}/apocrypha`);
  sceneTale = r && !r.error ? r : { book: null, mark: null };
  paintTaleNav();
}

$("#taleNext").onclick = async () => {
  const r = await api(`/chats/${S.chatId}/apocrypha/advance`, {
    method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ how: "done" }),
  });
  if (r.error) return toast(r.error);
  taleChanged(r);
  const now = sceneList(r.book).find((sc) => sc.id === r.mark.scene);
  toast(now ? `Now: ${sceneName(now)}` : "That was the last scene. The story is yours from here.");
};

$("#talePrev").onclick = async () => {
  const { book, mark } = sceneTale;
  if (!book || !mark) return;
  const all = sceneList(book);
  const at = all.findIndex((sc) => sc.id === mark.scene);
  const back = at > 0 ? all[at - 1] : at < 0 ? all[all.length - 1] : null;
  if (!back) return;
  const r = await api(`/chats/${S.chatId}/apocrypha`, {
    method: "PUT", headers: JSON_HEADERS, body: JSON.stringify({ book: book.id, scene: back.id }),
  });
  if (r.error) return toast(r.error);
  taleChanged(r);
  toast(`Back to: ${sceneName(back)}`);
};

$("#sceneTale").onchange = async () => {
  taleChanged(await api(`/chats/${S.chatId}/apocrypha`, {
    method: "PUT", headers: JSON_HEADERS, body: JSON.stringify({ book: $("#sceneTale").value }),
  }));
};

$("#sceneTaleScenes").onclick = async (e) => {
  const b = e.target.closest("[data-scene]");
  if (!b || !sceneTale.book || b.classList.contains("now")) return;
  taleChanged(await api(`/chats/${S.chatId}/apocrypha`, {
    method: "PUT", headers: JSON_HEADERS,
    body: JSON.stringify({ book: sceneTale.book.id, scene: b.dataset.scene }),
  }));
};

const advanceTale = async (how) => {
  taleChanged(await api(`/chats/${S.chatId}/apocrypha/advance`, {
    method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ how }),
  }));
};
$("#sceneTaleDone").onclick = () => advanceTale("done");
$("#sceneTalePick").onclick = () => { $("#sceneDialog")?.close(); openScenePicker(); };

/**
 * Reading the latest messages for where the story is in its plan. Any answer
 * is a question by the writing line, never a move — so this says where to look.
 */
$("#sceneTaleFind").onclick = async () => {
  const b = $("#sceneTaleFind");
  b.disabled = true;
  const label = b.textContent;
  b.textContent = "Reading the story…";
  try {
    const r = await api(`/chats/${S.chatId}/apocrypha/locate`, { method: "POST" });
    if (r?.error) return toast(r.error);
    if (r.asked) {
      $("#sceneDialog")?.close();
      if (typeof paintWorldLine === "function") await paintWorldLine();
      toast("Found it — the question is above the writing line.");
    } else toast(r.here ? "The story is already at the scene you are in." : "Could not tell which scene the story is at.");
  } finally {
    b.disabled = false;
    b.textContent = label;
  }
};
$("#sceneTaleSkip").onclick = () => advanceTale("skipped");

showWing(shelfWing);

/* ---- where a chat's notes go -------------------------------------------------
   Asked once when a chat begins, and until now never again: a chat whose book
   had been replaced by a corrected copy had no way to be pointed at it. This
   is that way, in Chat settings, and as a button on any book taken off the
   shelf. */

const NEW_NOTES = "__new__";

async function renderNotesPick() {
  if (!S.chatId) return;
  const [list, now] = await Promise.all([api("/lorebooks"), api(`/chats/${S.chatId}/autolore`)]);
  const current = now?.book?.id ?? "";
  const shelf = Array.isArray(list) ? list : [];
  $("#sceneNotes").innerHTML =
    `<option value=""${current ? "" : " selected"}>Don't take notes in this chat</option>` +
    shelf.map((b) => `<option value="${b.id}"${b.id === current ? " selected" : ""}>${esc(b.name)}</option>`).join("") +
    `<option value="${NEW_NOTES}">A new lorebook…</option>`;
}

async function sendNotesTo(choice) {
  let body = {};
  if (choice === NEW_NOTES) {
    const name = await askFor("Name the new lorebook", `${chatMeta?.title || chatMeta?.character_name || "This tale"} — notes`);
    if (name === null) return false;
    body = { name: name.trim() || "Notes" };
  } else if (choice) body = { book_id: choice };
  const r = await api(`/chats/${S.chatId}/autolore`, {
    method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(body),
  });
  if (r.error) { toast(r.error); return false; }
  if (chatMeta) chatMeta.auto_lore_book_id = r.book_id ?? null;
  toast(choice ? "This chat's notes go there from now on." : "This chat will not take notes.");
  refreshLore();
  return true;
}

$("#sceneNotes").onchange = async () => {
  await sendNotesTo($("#sceneNotes").value);
  renderNotesPick();
};

/* ---- desk mode ---------------------------------------------------------------
   Your computer, using the library on this device. The door is the same one a
   shared table uses (hosting.ts); what is new is getting through it as
   yourself without typing a thirty-character key — a six-digit code instead,
   see /pair in index.ts — and, on a phone, staying awake while the computer
   is using it (ServingService on the Android side). */

const DESK = { code: "", until: 0, timer: null };
const desktopHost = () => (typeof HearthHost !== "undefined" && HearthHost.startServing ? HearthHost : null);

async function paintDesk() {
  const box = $("#deskBody");
  if (!box) return;
  const h = await api("/hosting").catch(() => null);
  const on = !!h?.on;
  $("#deskOn").checked = on;
  if (!on) { box.innerHTML = ""; clearInterval(DESK.timer); DESK.timer = null; return; }

  const where = (h.addresses ?? []).map((a) => `http://${a}:${h.port}`);
  const left = Math.max(0, Math.round((DESK.until - Date.now()) / 1000));
  box.innerHTML =
    (where.length
      ? `<p class="hint">On the computer, type this into the browser's address bar:</p>` +
        where.map((u) => `<p class="deskaddr">${esc(u)}</p>`).join("")
      : `<p class="hint">This device has no Wi-Fi address right now, so nothing can reach it. ` +
        `Is it connected to your home Wi-Fi?</p>`) +
    (DESK.code && left
      ? `<p class="hint">Then enter this code. It works once, for the next ` +
        `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}:</p>` +
        `<p class="deskcode">${DESK.code.slice(0, 3)} ${DESK.code.slice(3)}</p>`
      : `<p class="hint">A computer you have already let in just needs the address.</p>`) +
    `<button class="ghost" id="deskNewCode">${DESK.code && left ? "A new code" : "Show a code"}</button>`;
  $("#deskNewCode").onclick = deskCode;
  if (!DESK.timer && DESK.code) {
    DESK.timer = setInterval(() => {
      if (DESK.until <= Date.now()) { DESK.code = ""; clearInterval(DESK.timer); DESK.timer = null; }
      paintDesk();
    }, 1000);
  }
}

async function deskCode() {
  const r = await api("/pair/start", { method: "POST" });
  if (r.error) return toast(r.error);
  DESK.code = r.code;
  DESK.until = r.until;
  paintDesk();
}

$("#deskOn").onchange = async () => {
  const on = $("#deskOn").checked;
  const r = await api("/hosting", {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ on }),
  });
  if (r.error) { toast(r.error); $("#deskOn").checked = !on; return; }
  // On a phone, stay awake while the door is open — Android pauses an app that
  // is not on screen, and the computer would lose it mid-sentence.
  try { on ? desktopHost()?.startServing() : desktopHost()?.stopServing(); } catch {}
  if (on) await deskCode();
  else { DESK.code = ""; DESK.until = 0; }
  paintDesk();
  paintSelfLinks();
  refreshHosting?.();
};

// Painted with the rest of the Connection panel.
document.querySelector('[data-tab="connection"]')?.addEventListener("click", () => { paintDesk(); });
document.querySelector('.raillink[data-tab="connection"]')?.addEventListener("click", () => { paintDesk(); });


/* ---- what came to pass offstage -------------------------------------------
   A plan finished in the world offstage shows for a moment under the cast bar:
   who, and what — or, while the ledger is sealed, only that something did. It
   goes by itself after fifteen seconds, or at once with the ×; pressed, it
   opens the ledger. Looked for after each reply (the Offstage takes its turn
   then, in the background) and now and then while a chat is open. */

const NEWS_MS = 15000;
const newsKey = (chatId) => `hearth.news.${chatId}`;

async function checkNews() {
  const chatId = S.chatId;
  if (!chatId || (typeof GUEST !== "undefined" && GUEST.on)) return;
  if (typeof worldOn === "function" && !worldOn()) return;
  let since = 0;
  try { since = Number(localStorage.getItem(newsKey(chatId))) || 0; } catch {}
  const r = await api(`/chats/${chatId}/offstage/news?since=${since}`).catch(() => null);
  if (!r || r.error || S.chatId !== chatId) return;
  // The first look at a chat starts from now: what came to pass long ago is in the ledger, not news.
  const next = since ? Math.max(since, ...r.news.map((n) => n.at)) : r.now;
  try { localStorage.setItem(newsKey(chatId), String(next)); } catch {}
  if (since) for (const n of r.news) showNews(n);
}

/**
 * After a reply: now, and again as the world offstage finishes its turn. And the writing line with it: what that turn
 * sent on its way may now be due, and its invitation belongs above the composer before the next reply is asked for,
 * not discovered while that reply is being written (D-0047).
 */
function watchNews() {
  checkNews();
  for (const ms of [10000, 30000, 75000]) setTimeout(() => {
    checkNews();
    if (typeof paintWorldLine === "function") paintWorldLine();
  }, ms);
}
setInterval(() => { if (!document.hidden) checkNews(); }, 90000);

function showNews(n) {
  const tray = $("#newsTray");
  if (!tray || tray.querySelector(`[data-news="${CSS.escape(n.id)}"]`)) return;
  const open = typeof W !== "undefined" && W.ledgerOpen;
  const card = document.createElement("div");
  card.className = "newscard";
  card.dataset.news = n.id;
  // One line, kept small: who, and what came to pass. The rest is in the ledger a tap away.
  card.title = open ? `Came to pass offstage — ${n.who}: ${n.goal}${n.how ? `. ${n.how}` : ""}` : "Came to pass offstage";
  card.innerHTML =
    `<span class="newsmark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6z"/></svg></span>` +
    (open ? `<span class="newsbody"><b>${esc(n.who)}</b> ${esc(n.goal)}</span>`
          : `<span class="newsbody">Something came to pass offstage</span>`) +
    `<button type="button" class="newsx" aria-label="Dismiss"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` +
    `<span class="newstime" style="animation-duration:${NEWS_MS}ms"></span>`;
  const gone = () => { if (!card.isConnected) return; card.classList.add("out"); setTimeout(() => card.remove(), 260); };
  const timer = setTimeout(gone, NEWS_MS);
  card.querySelector(".newsx").onclick = (e) => { e.stopPropagation(); clearTimeout(timer); gone(); };
  card.onclick = async () => {
    clearTimeout(timer); gone();
    if (typeof openWorld === "function") {
      await openWorld();
      W.tab = "offstage";
      if (typeof paintWorld === "function") paintWorld();
    }
  };
  tray.appendChild(card);
  // Never more than three at once: the oldest goes.
  while (tray.children.length > 3) tray.firstElementChild.remove();
}


/* The order the cast stands in: dragged by the handle in Actors. It is the order of the cast bar, and of the
   list a scene goes down when turns go in order. */
/** A new order for the cast, from either list it can be dragged in. */
async function saveCastOrder(from, to, redraw) {
  if (from === to || !S.chatId) return;
  const ids = S.cast.map((m) => m.id);
  const [moved] = ids.splice(from, 1);
  ids.splice(to, 0, moved);
  const r = await api(`/chats/${S.chatId}/members`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ order: ids }),
  }).catch(() => null);
  if (!r || r.error) toast("That order could not be saved.");
  await redraw();
}
dragSort($("#memberList"), ".blockrow", ".grip", (from, to) => saveCastOrder(from, to, openRoom));
dragSort($("#sceneMembers"), ".blockrow", ".grip", (from, to) => saveCastOrder(from, to, async () => { await loadRoom(); renderScene(); }));

/** Connection's folds stay as you left them, on this device. Storage may be refused; then they simply start shut. */
for (const fold of document.querySelectorAll("details[data-fold]")) {
  const key = `hearth.fold.${fold.dataset.fold}`;
  try { if (localStorage.getItem(key) === "1") fold.open = true; } catch {}
  fold.addEventListener("toggle", () => { try { localStorage.setItem(key, fold.open ? "1" : "0"); } catch {} });
}

/* Which model does what (A11): read from the server, which resolves each one's fallback exactly as it calls it. */
async function paintModels() {
  const box = $("#modelsBody");
  if (!box) return;
  const r = await api("/model-overview").catch(() => null);
  if (!r?.models) { box.innerHTML = ""; return; }
  box.innerHTML = `<ul class="modellist">${r.models.map((m) => `<li>
    <span class="mname">${esc(m.name)}</span>
    <span class="mwhat">${esc(m.model || "no model set")} <small>· ${esc(m.providerLabel)}</small></span>
    <small class="mfrom">${m.own ? "its own choice" : `as ${esc(m.inherits)}`}</small></li>`).join("")}</ul>`;
}
$("#modelsFold")?.addEventListener("toggle", (e) => { if (e.target.open) paintModels(); });
