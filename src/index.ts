import { reconcileBrief } from "./reconcile";
import { HORIZON_PICK, HORIZON_RULE, HORIZON_WORDS, LIFELONG_RULE, aimFields, aimKind, horizonOf, mayEnd } from "./horizon";
import { decide as decideIdentity, type Story } from "./identity";
import { CENSUS_SYSTEM, censusPrompt, changed as censusChanged, fingerprint, readCensus, readHomes, unknownNamesIn, type Source as CensusSource } from "./census";
import { Hono } from "hono";
import { AsyncLocalStorage } from "node:async_hooks";
import { held_ } from "./memory";
import { elevenTrouble, voiceSteadiness, linesOf, voiceBase } from "./voice";
import { bareName, fielded, hasName } from "./fields";
import { writeFile } from "./fsx";
import { db, uid, now, getSettings, setSettings, KEY_FIELDS, mergeDatabase, scrubbedCopy, settle } from "./db";
import { ContextFull, generate as providerGenerate, isLocalBase, PROVIDERS, thinkingRoom, YieldedToReply, type ChatMessage } from "./providers";

/**
 * The connection half of a generate() call, from settings.
 *
 * A helper because five call sites were each spelling out which key goes with
 * which provider, and adding a custom endpoint would have meant teaching all
 * five about a base address and a wire format. They ask for a connection now
 * and do not know there is more than one kind.
 */
/**
 * The model to use with a provider: the story's own when it is the story's provider, otherwise the one
 * last used with that provider — so a Steward pointed at a different service is not handed a model name
 * that service has never heard of.
 */
function modelFor(s: Record<string, string>, provider: string): string {
  return provider === s.provider ? s.model : s[`model_${provider}`] || s.model;
}

function connectionFrom(s: Record<string, string>, provider = s.provider) {
  return {
    provider,
    apiKey: s[`key_${provider}`] ?? "",
    baseUrl: s.custom_base ?? "",
    format: (s.custom_format ?? "openai") as "openai" | "anthropic" | "responses",
  };
}
import { dirname, join } from "node:path";
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { buildParts, buildMessages, estimateTokens, macros, mainOf, postHistoryOf, stripSpeakerLabel, windowOf, type Character, type FromWhere } from "./prompt";
import { namedIn, recall, recallBrief, related } from "./recall";
import { active as stillGoing, CANDOUR, CANDOUR_SAID, candourOf, stanceCue, type Candour, gossipDay, gossipOf, holderName, inTransit, isRole, juiceOf, kin, mannerOf, listenerWeight, told as knowingTold, willSpread, type Knowing } from "./whispers";
import { entryFromNote, freshCount, isDue, messagesForNote, notePrompt, parseNote, NOTE_SYSTEM, type Scope } from "./autolore";
import { CARRY_SYSTEM, carryEntry, carryPrompt, carriedTitle, cleanSummary, recentFor, tailBudget } from "./carryon";
import { normaliseExtension, runServerHook, type Extension } from "./extensions";
import { archiveUrls, buildFromRepo, parseRepo, type RepoFile } from "./extinstall";
import { DICE_BRIEF, describeRoll, resolveRolls, rollDice } from "./dice";
import { ABILITY_NAMES, CHECK_BRIEF, CLASSES, abilityCheck, afterTime, askedFor, describeCheck, makeSheet, modifier, provideClasses, provideRaces,
         normaliseSheet, resolveChecks, sheetForPrompt, type Ability, type Sheet } from "./tabletop";
import { LEVELS, difficultyForPrompt } from "./difficulty";
import { bookIsUsable, seedFromBook } from "./frombook";
import { readPassport, writePassport } from "./passport";
import { soundFor, wallpaperFor } from "./scenery";
import { LineCache, sharingOf, withSharing } from "./tablemedia";
import { applyRace, looksWritten as kitWritten, normaliseKit, raceForPrompt, type Kit } from "./kits";
import { closeDoor, doorState, openDoor } from "./door";
import { hostingState, setHosting } from "./hosting";
import {
  clearRoom, guestMayTouch, isLoopback, newToken, publicPlayer, publish, sameToken, subscribe,
  treatAsHost,
  tidyPlayerName,
} from "./share";
import { FIGHT_BRIEF, describeInitiative, fightForPrompt, foesDown, hurt, normaliseFight, takeTurn,
         startFight, stateOf, type Fight } from "./fight";
import { VERB_BRIEF, resolveVerbs, type Intent } from "./verbs";
import { STARTER, libraryIsEmpty, narratorMissing } from "./starter";
import { WRITE_APOC_SYSTEM, catchUpTo, steeringOf, advance, apocFieldPrompt, apocWritePrompt, cleanField, briefFor, jumpTo, normaliseChapters, readBookmark, readImport, readOutline, scenesOf, startBookmark, toOutline, type Apocryphon, type Bookmark } from "./apocrypha";
import { BUILTINS, UNDATED, builtin, format as formatDate, fromParts, later, minutesPerDay, normaliseCalendar, partOf, readSpan, type Calendar } from "./calendar";
import { armsFromName, chargeFor, drawArms, normaliseBlazon, uploadProblem, UPLOAD_GUIDE, withContrast, type Blazon } from "./heraldry";
import { alike, BOND_START, BOND_STEP, STATUS_FIELDS, clip, bondsOf, clockOf, factionsOf, threadsOf, live as liveEntries, forBranch, forCarryOn, fallen, DEPENDENT as DEPENDENT_KINDS, messageRefs, normaliseEntry as normaliseChronicleEntry, pending, statusOf, view as chronicleView, type Entry as ChronicleEntry } from "./chronicle";
import { ACTORS_PER_RUN, OFFSTAGE_SYSTEM, identityOf, levelOf, names as namesIn, offstagePrompt, pressureOf, protectionOf, readDecision,
         resolve as resolveAttempt, saysNothing, daysIn, rule as ruleOn, traceOf, discretionOf, type Discretion, type Agenda, type View } from "./offstage";
import { DEFAULT_LIMITS, checkAnswer, completedAnswer, fieldOf, finalLines, findEvidence, groupKey, needsFoldedSystem, storyOnly, stewardRequest, wayOf, withoutSheets, withoutThinking, type Claim, type Passage, type Person } from "./steward";
import { unzipSync } from "fflate";
import { readCard, writeCardPng, toCard } from "./cards";
import { packIsUsable, readPackManifest, slugId } from "./avatar";
import { listModels } from "./models";
import { readZip, planBackup, eachZipEntry, SCRUB_SECRETS, SECRET_FILES, type Entry } from "./backup";
import { listDir, collect, places, isWanted } from "./localfs";
import { audioKind, playlistOf, rangeOf, titleOf } from "./music";
import { A_PERSON, NOT_A_PERSON, CANDOUR_MARK, nonPeople } from "./persons";
import { normaliseBook, normaliseEntry, activate, place, placeSt, stPositionOf, roleNumber, stUnhonoured, stampEntries, recencyOf, toCharacterBook, supersedeNotes, restoreNotes, type LoreEntry } from "./lore";
import {
  PRESET_FIELDS, DEFAULT_BLOCKS, HEARTH_MARKERS, fromHearth, fromSillyTavern, isHearthPreset, keptOnly, normaliseBlocks, stKind, stCheck,
  toSillyTavernPreset, type PresetData, type PromptBlock,
} from "./presets";
import { needsEngine, renderBlocks, renderCard, cardNeedsEngine, type CardFields, baseVars, withTake, stValues, GENERATION } from "./stpreset";
import { triggersOf, exampleMessages, injectAtDepth, injectionsOf, layoutSettings, squash, withNames, wiFormatted, type StMessage, type StRole } from "./stlayout";
import { evaluate as evaluateMacros, usesMacros, type Vars, type Warning as StWarning } from "./stmacro";
import { TABLE_PRESET, tablePresetOn } from "./tablepreset";
import { WRITE_SYSTEM, looksWritten, parseWritten, writePrompt } from "./campaignwrite";
import { CAMPAIGNS, campaignById, campaignForPrompt, dreamCampaign, normaliseCampaign, openingBrief,
         type Campaign } from "./campaigns";
import {
  PLACEMENT, RUNS_HERE, applies, applyScripts, applyForSystem, compileError, matchesOf, normaliseScript, runScript,
  toSillyTavern as scriptToSillyTavern, type RegexScript, type BackgroundSystem,
  scriptUsesMacros, findWith,
} from "./regex";

const DATA = process.env.DATA_DIR ?? "./data";
const UPLOADS = join(DATA, "uploads");
const WALLS = join(DATA, "uploads", "wallpapers");
mkdirSync(UPLOADS, { recursive: true });
mkdirSync(WALLS, { recursive: true });

const app = new Hono();
const api = new Hono();

// ---- who is asking --------------------------------------------------------

/**
 * The gate.
 *
 * Everything else in Hearth was written for a program with exactly one user,
 * sitting at the machine it runs on: no accounts, no login, bound to loopback,
 * the API keys in the same database as the chats. Playing with somebody in
 * another country means putting that program on the open internet, and this is
 * the single place where that stops being reckless.
 *
 * The rule is short enough to hold in your head, which is the point:
 *
 *   - from this machine        -> the host. Everything, exactly as before.
 *   - a valid player token     -> a guest. Their table, and nothing else.
 *   - anything else            -> nothing at all.
 *
 * One gate rather than a check on each route. Forty routes each remembering to
 * ask is forty chances to forget, and the failure is silent and total: the
 * route that forgets is the route that hands a stranger `key_openrouter`.
 *
 * The scope lives on the context so routes can read it without repeating the
 * lookup, but no route is *trusted* to — a guest reaching a route that is not
 * on the allow list has already been turned away before the route runs.
 */
type Caller =
  | { kind: "host" }
  | { kind: "guest"; share: any; player: any };

const callerOf = new WeakMap<object, Caller>();
/** The caller for this request. Routes read it; the gate below sets it. */
function caller(c: any): Caller {
  return callerOf.get(c.req.raw) ?? { kind: "host" };
}
function guestOf(c: any) {
  const who = caller(c);
  return who.kind === "guest" ? who : null;
}

/**
 * Requests that arrived through the front door rather than from this machine.
 *
 * The hole this closes, found by opening a real tunnel and asking it for the
 * settings: cloudflared connects to localhost, so every request it forwards
 * *arrives from loopback* — and loopback was the whole basis for "this is the
 * owner". A tunnel in front of the server therefore handed the entire library
 * to anyone who had the address. Any reverse proxy does the same thing.
 *
 * So the tunnel gets a listener of its own, and everything through it is
 * marked before it reaches the gate. Not a header check — headers are a
 * guess about who is in front of you, and this is a fact about which socket
 * the bytes came in on.
 */
const throughTheDoor = new WeakSet<object>();
export function markPublic(req: Request): void {
  throughTheDoor.add(req);
}

/**
 * The address the request came from, however the runtime chooses to say it.
 *
 * Bun hands `Bun.serve`'s server object to `app.fetch` as the second argument,
 * which Hono then calls `c.env` — so the address comes from
 * `c.env.requestIP(request)`, and not from anything nested under `.server`.
 * Node's adapter puts the socket on `c.env.incoming`. Getting this wrong is
 * not a small bug: an unrecognised shape reads as "no address", and the whole
 * gate below is built on knowing where a request came from.
 */
function remoteAddr(c: any): string {
  const env = c.env ?? {};
  const bun = typeof env.requestIP === "function" ? env.requestIP(c.req.raw) : null;
  const info = bun?.address
    ?? env.incoming?.socket?.remoteAddress
    ?? env.server?.requestIP?.(c.req.raw)?.address
    ?? env.remoteAddr?.hostname
    ?? "";
  return String(info ?? "");
}

/**
 * Is this copy listening anywhere but this machine?
 *
 * The whole reason the question matters: bound to loopback, a request with no
 * address we recognise can only have come from here, and treating it as local
 * is both safe and necessary — otherwise an unfamiliar runtime locks the owner
 * out of their own program. Bound to 0.0.0.0, the same unknown address might
 * have come from anywhere on earth, and guessing "local" hands over the keys.
 *
 * So the default flips with the binding, and it flips towards refusing. This
 * is not hypothetical tidiness: the first version trusted an unknown address
 * everywhere, every test passed because the tests supply an address, and on
 * the one runtime this actually ships on the lookup returned nothing — so the
 * gate was wide open on the LAN while its own suite reported it shut.
 */
const BOUND_WIDE = !isLoopback(process.env.HOST ?? "127.0.0.1");

/** One cookie out of a Cookie header, undecoded names and all. */
function cookie(raw: string, want: string): string {
  for (const part of String(raw ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === want) return decodeURIComponent(v.join("="));
  }
  return "";
}

/** The player's token, from the cookie the join page set. */
function playerToken(c: any): string {
  // Falls back to a header, which is what a non-browser client would send.
  return cookie(c.req.header("cookie") ?? "", PLAYER_COOKIE)
    || c.req.header("x-hearth-player") || "";
}
const PLAYER_COOKIE = "hearth_player";

/**
 * The host's own key, for when the host is not sitting at the machine.
 *
 * Binding to 0.0.0.0 to reach your own server from your own phone is a
 * perfectly ordinary thing to want, and until this existed it did not work at
 * all: the gate trusts loopback, everything else needs an invitation, and an
 * invitation seats you as a guest who may see one table and nothing else. So
 * the app loaded and every endpoint answered 403 — a working shell around
 * nothing, which is exactly what it looked like.
 *
 * The answer is not to trust the local network. A network you do not control
 * is not a credential, and "it is only my wifi" stops being true the moment it
 * isn't. This is the same thing Jupyter does: a key, printed once where only
 * somebody with access to the machine can read it, exchanged for a cookie.
 */
const HOST_COOKIE = "hearth_host";

function hostToken(c: any): string {
  return cookie(c.req.header("cookie") ?? "", HOST_COOKIE)
    || c.req.header("x-hearth-host") || "";
}

/**
 * The key, made on first need and kept.
 *
 * Stable across restarts, because a key that changes every boot means finding
 * the console again every time — and a key nobody can find is a key everybody
 * works around.
 */
export function hostKey(): string {
  const have = (getSettings().host_key ?? "").trim();
  if (have) return have;
  const made = newToken();
  setSettings({ host_key: made });
  return made;
}

/** Whether this request carries the host's key. */
function carriesHostKey(c: any): boolean {
  const given = hostToken(c);
  return !!given && sameToken((getSettings().host_key ?? "").trim(), given);
}

app.use("/api/*", async (c, next) => {
  const addr = remoteAddr(c);
  /*
   * Through the public listener, or carrying the marks of a proxy we did not
   * put there: either way the address on the socket is not the caller's, and
   * loopback stops meaning anything. The header check is a backstop for
   * somebody pointing their own proxy at the ordinary port — it cannot be
   * relied on alone, since headers are the proxy's word, but a request that
   * says it was forwarded was forwarded.
   */
  const proxied = throughTheDoor.has(c.req.raw)
    || !!c.req.header("x-forwarded-for")
    || !!c.req.header("cf-connecting-ip");
  if ((!proxied && treatAsHost(addr, BOUND_WIDE)) || carriesHostKey(c)) {
    callerOf.set(c.req.raw, { kind: "host" });
    return next();
  }

  const token = playerToken(c);
  const player = token
    ? (db.query("SELECT * FROM players WHERE token = ?").get(token) as any)
    : null;
  const share = player
    ? (db.query("SELECT * FROM shares WHERE id = ?").get(player.share_id) as any)
    : null;

  // Compared rather than trusted: the row came back from a lookup on the token
  // it claims, and this says so out loud where the next person can see it.
  const ok = !!player && !!share && share.open === 1 && sameToken(player.token, token);
  /*
   * `door` says which side this refusal happened on, and it is for the page
   * rather than for the caller: it tells nobody anything they did not already
   * know, since they chose the address they knocked on.
   *
   * Without it a guest whose seat has gone — the cookie cleared, the tab
   * closed in private browsing, ninety days passed — loads the host's own app
   * around an empty library, because the page has no way to tell "you are the
   * owner and there is nothing here" from "you are a visitor and your seat is
   * gone". Two completely different situations that looked identical, and the
   * second one is the common one on a phone.
   */
  if (!ok) return c.json({ error: "Not a seat at this table.", door: proxied }, 403);

  if (!guestMayTouch(c.req.method, c.req.path)) {
    return c.json({ error: "Guests can see the table, and only the table." }, 403);
  }

  db.query("UPDATE players SET seen_at = ? WHERE id = ?").run(now(), player.id);
  callerOf.set(c.req.raw, { kind: "guest", share, player });
  return next();
});

/**
 * A body the routes can read, or a plain answer saying it could not be read — before any route sees it. Every
 * route reads its body as an object: given JSON that is not one (null, a list, a bare word) or not JSON at all,
 * a hundred of them threw, answered "Something went wrong", and some had already half done their work. The one
 * route that takes a list as well says so here.
 */
const LIST_BODIES = new Set(["/api/kits/import", "/api/regex/import"]);
app.use("/api/*", async (c, next) => {
  const m = c.req.method;
  if ((m === "POST" || m === "PUT" || m === "PATCH") && /application\/json/i.test(c.req.header("content-type") ?? "")) {
    // No body at all is no body, and the route decides: "Stop" is sent as JSON with nothing in it.
    const said = await c.req.text();
    if (!said.trim()) return next();
    let body: unknown;
    try { body = JSON.parse(said); } catch { return c.json({ error: "That request could not be read." }, 400); }
    const list = Array.isArray(body) && LIST_BODIES.has(c.req.path);
    if (!list && (body === null || typeof body !== "object" || Array.isArray(body))) {
      return c.json({ error: "That request could not be read." }, 400);
    }
  }
  return next();
});

/**
 * The pictures, for people who are actually at a table.
 *
 * Avatars have to load for a guest or the chat is a wall of initials, but the
 * uploads folder is the whole library's worth of them and not just this
 * chat's. A stranger with the tunnel address and no invitation gets nothing.
 */
app.use("/uploads/*", async (c, next) => {
  const addr = remoteAddr(c);
  const proxied = throughTheDoor.has(c.req.raw)
    || !!c.req.header("x-forwarded-for")
    || !!c.req.header("cf-connecting-ip");
  if ((!proxied && treatAsHost(addr, BOUND_WIDE)) || carriesHostKey(c)) return next();
  const token = playerToken(c);
  const player = token
    ? (db.query("SELECT * FROM players WHERE token = ?").get(token) as any)
    : null;
  const share = player ? shareOf(player.share_id) : null;
  // The same test the API makes: a seat at a table that is still open. A closed table's seats used to keep the
  // pictures, because this checked only that the token existed.
  if (!player || !share || share.open !== 1 || !sameToken(player.token, token)) {
    return c.text("Not a seat at this table.", 403);
  }
  // And only this table's pictures. The folder is the whole library's; a guest who learned the name of any other
  // file — a character never at this table, a wallpaper — had it.
  let asked = "";
  try { asked = decodeURIComponent(c.req.path); } catch {}
  if (!tablePictures(share).has(asked)) return c.text("Not a picture at this table.", 403);
  return next();
});

/**
 * The pictures a guest's page shows, and so the only ones a guest may fetch: the faces of the people in the shared
 * chat. That is the card it was started from, its group members (whose faces arrive as each one speaks), and the
 * host's persona. Seats show no pictures of their own (publicPlayer carries none), and the table's Story World shows
 * no faces. Read on every request, so moving the table to another chat moves the pictures with it.
 */
function tablePictures(share: any): Set<string> {
  const chat = db.query("SELECT character_id, persona_id FROM chats WHERE id = ?").get(share.chat_id) as any;
  if (!chat) return new Set();
  const faces = db.query(
    `SELECT avatar FROM characters WHERE id = ?
     UNION SELECT characters.avatar FROM chat_members JOIN characters ON characters.id = chat_members.character_id
           WHERE chat_members.chat_id = ?`,
  ).all(chat.character_id, share.chat_id) as { avatar: string | null }[];
  const out = new Set<string>();
  for (const a of [...faces.map((f) => f.avatar), whoAmI(chat.persona_id).avatar]) {
    if (a && a.startsWith("/uploads/")) out.add(a.split("?")[0]);
  }
  return out;
}

// ---- settings -------------------------------------------------------------

api.get("/settings", (c) => {
  const s = { ...getSettings() };
  for (const f of KEY_FIELDS) s[f] = s[f] ? "__saved__" : "";
  // Not a setting anybody edits, and not one that should ride out in a backup
  // or sit in a response the page keeps. It is read from the console or the
  // file beside the database.
  delete s.host_key;
  /**
   * What sampling will actually use, and where it came from. An active preset
   * overrides these fields, so a Sampling panel showing only the stored
   * settings was describing values the model never saw.
   */
  const activePreset = db
    .query("SELECT id, name FROM presets WHERE is_active = 1 AND deleted_at IS NULL LIMIT 1")
    .get() as { id: string; name: string } | undefined;
  const eff = withPreset(getSettings());
  return c.json({
    ...s,
    preset: activePreset
      ? {
          id: activePreset.id,
          name: activePreset.name,
          sampling: Object.fromEntries(PRESET_FIELDS.map((f) => [f, eff[f] ?? ""])),
        }
      : null,
    providers: Object.fromEntries(
      Object.entries(PROVIDERS).map(([k, v]) => [k, { label: v.label, keyUrl: v.keyUrl }]),
    ),
  });
});

api.put("/settings", async (c) => {
  const body = await c.req.json();
  // The placeholder means "leave the stored key alone".
  for (const f of KEY_FIELDS) {
    if (body[f] === "__saved__" || body[f] === undefined) delete body[f];
    else body[f] = String(body[f]).trim();
  }
  delete body.providers;
  setSettings(body);
  return c.json({ ok: true });
});

// ---- a call: speaking and listening (src/voice.ts) -----------------------

const elevenKey = () => String(getSettings().key_elevenlabs ?? "");
const NO_VOICE_KEY = { error: "Add an ElevenLabs key under Connection → Voice to make a call." } as const;

api.get("/voice/status", (c) => {
  const s = getSettings();
  return c.json({ ready: !!elevenKey(), default: s.voice_default, narrator: s.voice_narrator, user: s.voice_user ?? "", reads: s.voice_reads,
    pause: Number(s.voice_pause) || 1.2, interrupt: s.voice_interrupt === "1", tts: s.voice_tts_model, stt: s.voice_stt_model,
    stability: s.voice_stability ?? "" });
});

/**
 * Whose voice a line is said in. The telling: the narrator's, else the speaker's. Yours: your persona's own, else
 * "Your voice", else the characters' default. A character's: their own, else the characters' default.
 */
function voiceFor(who: unknown, characterId: unknown, chatId: unknown): string {
  const s = getSettings();
  if (who === "user") {
    const chat = typeof chatId === "string" && chatId ? db.query("SELECT persona_id FROM chats WHERE id = ?").get(chatId) as any : null;
    const me = whoAmI(chat?.persona_id) as any;
    const mine = me?.id ? String((db.query("SELECT voice FROM personas WHERE id = ?").get(me.id) as any)?.voice ?? "") : "";
    return mine || s.voice_user || s.voice_default;
  }
  const own = typeof characterId === "string" && characterId
    ? String((db.query("SELECT voice FROM characters WHERE id = ?").get(characterId) as any)?.voice ?? "") : "";
  return (who === "narrator" ? s.voice_narrator : "") || own || s.voice_default;
}

/** Everyone a chat's lines are said by, and the voice each has: the cast, you, and the narrator. */
api.get("/voice/cast", (c) => {
  const s = getSettings();
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(c.req.query("chat") ?? "") as any;
  const cast = chat ? (membersOf(chat) as any[]).map((m) => {
    const id = m.character_id ?? m.id;
    const row = db.query("SELECT id, name, avatar, voice FROM characters WHERE id = ?").get(id) as any;
    return row ? { id: row.id, name: row.name, avatar: row.avatar ?? "", voice: row.voice ?? "" } : null;
  }).filter(Boolean) : [];
  if (chat && !cast.length) {
    const row = db.query("SELECT id, name, avatar, voice FROM characters WHERE id = ?").get(chat.character_id) as any;
    if (row) cast.push({ id: row.id, name: row.name, avatar: row.avatar ?? "", voice: row.voice ?? "" });
  }
  const me = whoAmI(chat?.persona_id) as any;
  const mine = me?.id ? db.query("SELECT id, name, avatar, voice FROM personas WHERE id = ?").get(me.id) as any : null;
  return c.json({ cast, you: mine ? { id: mine.id, name: mine.name, avatar: mine.avatar ?? "", voice: mine.voice ?? "" } : null,
    defaults: { characters: s.voice_default, narrator: s.voice_narrator, user: s.voice_user } });
});

/** The speaking models the account can use, newest ElevenLabs lists first. */
api.get("/voice/models", async (c) => {
  if (!elevenKey()) return c.json(NO_VOICE_KEY, 400);
  try {
    const res = await fetch(`${voiceBase()}/v1/models`, { headers: { "xi-api-key": elevenKey() }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return c.json({ error: elevenTrouble(res.status, await res.text().catch(() => "")) }, 502);
    const all = await res.json().catch(() => []);
    const models = (Array.isArray(all) ? all : []).filter((m: any) => m?.model_id && m.can_do_text_to_speech !== false)
      .map((m: any) => ({ id: String(m.model_id), name: String(m.name || m.model_id), description: String(m.description || "").slice(0, 240) }));
    return c.json({ models });
  } catch (e: any) {
    return c.json({ error: `ElevenLabs could not be reached (${e?.message ?? "no connection"}).` }, 502);
  }
});

/** The voices on the account, every page of them. */
api.get("/voice/voices", async (c) => {
  if (!elevenKey()) return c.json(NO_VOICE_KEY, 400);
  const voices: { id: string; name: string; category: string; preview: string | null }[] = [];
  let next = "";
  try {
    for (let page = 0; page < 10; page++) {
      const res = await fetch(`${voiceBase()}/v2/voices?page_size=100${next ? `&next_page_token=${encodeURIComponent(next)}` : ""}`,
        { headers: { "xi-api-key": elevenKey() } });
      if (!res.ok) return c.json({ error: elevenTrouble(res.status, await res.text()) }, 502);
      const j: any = await res.json();
      for (const v of Array.isArray(j?.voices) ? j.voices : []) {
        if (v?.voice_id) voices.push({ id: String(v.voice_id), name: String(v.name ?? v.voice_id), category: String(v.category ?? ""), preview: v.preview_url ?? null });
      }
      if (!j?.has_more || !j?.next_page_token) break;
      next = String(j.next_page_token);
    }
  } catch (e: any) {
    return c.json({ error: `ElevenLabs could not be reached (${e?.message ?? "no connection"}).` }, 502);
  }
  return c.json({ voices });
});

/** A reply, as the lines a call says: see linesOf. */
api.post("/voice/lines", async (c) => {
  const { text, mode } = await c.req.json().catch(() => ({}));
  const reads = mode === "all" || mode === "speech" ? mode : getSettings().voice_reads === "all" ? "all" : "speech";
  return c.json({ lines: linesOf(typeof text === "string" ? text.slice(0, 60_000) : "", reads) });
});

/**
 * One line, spoken: ElevenLabs' audio passed straight through as it is made, so it plays from the first bytes. The
 * voice is the one asked for; else, for the telling, the narrator's; else the character's own; else the default.
 */
api.post("/voice/speak", async (c) => {
  if (!elevenKey()) return c.json(NO_VOICE_KEY, 400);
  const b = await c.req.json().catch(() => ({}));
  const said = text(b.text).trim().slice(0, 2000);
  if (!said) return c.json({ error: "Nothing to say." }, 400);
  const voice = text(b.voice) || voiceFor(b.who, b.character_id, b.chat_id);
  if (!voice) return c.json({ error: "Choose a voice under Connection → Voice, or one for this character." }, 400);
  return elevenSpeak(said, voice, { model: text(b.model), stability: b.stability, previous: typeof b.previous === "string" ? b.previous : "" }, c.req.raw.signal);
});

/** One line through ElevenLabs, as streamed audio, or a JSON error saying why not. Used by /voice/speak and the table's voice. */
async function elevenSpeak(said: string, voice: string, o: { model?: string; stability?: unknown; previous?: string }, signal?: AbortSignal): Promise<Response> {
  const s = getSettings();
  const json = (v: unknown, status: number) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
  const model = o.model || s.voice_tts_model || "eleven_flash_v2_5";
  // How steady the voice is, when chosen: lower varies more from line to line, higher keeps it even. Left unchosen,
  // the voice's own setting on ElevenLabs stands. Eleven v3 takes only three steps of it.
  const steady = voiceSteadiness(model, o.stability ?? s.voice_stability);
  let res: Response;
  try {
    res = await fetch(`${voiceBase()}/v1/text-to-speech/${encodeURIComponent(voice)}/stream?output_format=mp3_44100_64`, {
      method: "POST",
      headers: { "xi-api-key": elevenKey(), "content-type": "application/json", accept: "audio/mpeg" },
      // Flash reads numbers well only with normalisation on (ElevenLabs' models page).
      body: JSON.stringify({ text: said, model_id: model, apply_text_normalization: model.startsWith("eleven_flash") ? "on" : "auto",
        ...(steady === null ? {} : { voice_settings: { stability: steady } }),
        ...(o.previous ? { previous_text: o.previous.slice(-600) } : {}) }),
      signal,
    });
  } catch (e: any) {
    return json({ error: `ElevenLabs could not be reached (${e?.message ?? "no connection"}).` }, 502);
  }
  if (!res.ok || !res.body) return json({ error: elevenTrouble(res.status, await res.text().catch(() => "")) }, 502);
  return new Response(res.body, { headers: { "content-type": res.headers.get("content-type") || "audio/mpeg", "cache-control": "no-store" } });
}

/** What was said into the microphone, as words: the recording goes to ElevenLabs and its transcript comes back. */
api.post("/voice/hear", async (c) => {
  if (!elevenKey()) return c.json(NO_VOICE_KEY, 400);
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size < 800) return c.json({ text: "" });
  const out = new FormData();
  out.set("model_id", getSettings().voice_stt_model || "scribe_v3");
  // No "(laughs)" or "(door slams)" in what you said: those are for subtitles, not for a message.
  out.set("tag_audio_events", "false");
  out.set("file", file, file.name || "speech.webm");
  let res: Response;
  try {
    res = await fetch(`${voiceBase()}/v1/speech-to-text`, { method: "POST", headers: { "xi-api-key": elevenKey() }, body: out });
  } catch (e: any) {
    return c.json({ error: `ElevenLabs could not be reached (${e?.message ?? "no connection"}).` }, 502);
  }
  const body = await res.text();
  if (!res.ok) return c.json({ error: elevenTrouble(res.status, body) }, 502);
  let j: any = {};
  try { j = JSON.parse(body); } catch { /* answered with something else: nothing heard */ }
  const heard = String(j?.text ?? (Array.isArray(j?.transcripts) ? j.transcripts.map((t: any) => t?.text ?? "").join(" ") : "")).trim();
  return c.json({ text: heard, language: j?.language_code ?? null });
});

/** Fires one tiny generation so key and model problems surface before a roleplay does. */
api.post("/test", async (c) => {
  const s = getSettings();
  try {
    let got = "";
    for await (const d of generate({
      ...connectionFrom(s),
      model: s.model,
      system: "Reply with the single word: ready",
      messages: [{ role: "user", content: "ping" }],
      // A connection test wants the shortest possible round trip, so it never
      // streams and never asks a reasoning model to think first.
      sampling: { temperature: 0, maxTokens: 16, topP: 1, minP: 0,
                  repetitionPenalty: 1, frequencyPenalty: 0, presencePenalty: 0,
                  stream: false, reasoningEffort: "off" },
    })) {
      if (d.kind !== "text") continue;
      got += d.text;
      if (got.length > 40) break;
    }
    return c.json({ ok: true, message: `${s.model} answered: ${got.trim() || "(empty)"}` });
  } catch (e: any) {
    return c.json({ ok: false, message: e?.message ?? "Test failed." });
  }
});

// ---- characters -----------------------------------------------------------

/* ---- the two libraries ------------------------------------------------------
   Tabletop is meant to be a different room, not the same room with dice in it.
   Somebody with seven hundred hand-made characters who walks through the door
   and finds all seven hundred standing there has not gone anywhere.

   So a character lives in a world — 'story', 'tabletop', or 'both' — and every
   list is filtered by whichever side of the door you are on. Nothing is copied
   and nothing is moved without being asked: bringing a character to the table
   makes them 'both', so the chats you already have with them go on working
   exactly as they did. */

/** Which world's characters the current mode should see. */
export const currentWorld = () => (getSettings().mode === "tabletop" ? "tabletop" : "story");

/**
 * The SQL for it, as a fragment, since five different queries need the same
 * rule and a rule written out five times is a rule that will disagree with
 * itself by the end of the year.
 */
const worldWhere = (table = "characters") =>
  `(${table}.world = '${currentWorld()}' OR ${table}.world = 'both')`;

/**
 * One character, whole.
 *
 * /cast is a list and deliberately carries only what a list draws — id, name,
 * avatar, description. The edit dialog was being handed a row from it, so
 * personality, the scene and the greeting arrived as undefined and showed as
 * empty boxes; saving then wrote those blanks back over the real ones. The
 * character kept working until somebody opened it to fix a typo.
 */
api.get("/characters/:id", (c) => {
  const row = db.query(
    "SELECT * FROM characters WHERE id = ? AND deleted_at IS NULL",
  ).get(c.req.param("id")) as any;
  // A book the card brought that was never brought in (cards imported one at a time, before that was fixed): offered,
  // never added on its own — lore changes what a story is told, and a campaign already under way did not have it.
  return row ? c.json({ ...row, card_book_waiting: cardBookWaiting(row) }) : c.json({ error: "No such character." }, 404);
});

api.post("/characters/:id/card-book", (c) => {
  const row = db.query("SELECT * FROM characters WHERE id = ? AND deleted_at IS NULL").get(c.req.param("id")) as any;
  if (!row) return c.json({ error: "No such character." }, 404);
  if (!cardBookWaiting(row)) return c.json({ error: "This card has no book waiting to be brought in." }, 409);
  let raw: any = null;
  try { raw = JSON.parse(row.raw_card || "null"); } catch {}
  bringInCardBook(row.id, row.name, (raw?.data ?? raw)?.character_book);
  return c.json({ ok: true });
});

api.get("/characters", (c) =>
  c.json(db.query(
    `SELECT * FROM characters WHERE deleted_at IS NULL AND ${worldWhere()}
     ORDER BY name COLLATE NOCASE`,
  ).all()),
);

/**
 * Bringing somebody to the table, or sending them home.
 *
 * Coming over is additive: a character you play with in a story is still
 * there tomorrow, in that story, with every chat intact. Going back is not
 * additive, because there is nowhere else for them to be — a character has to
 * live somewhere, so leaving the table means going into the library.
 */
api.put("/characters/:id/world", async (c) => {
  const id = c.req.param("id");
  const row = db.query("SELECT world FROM characters WHERE id = ?").get(id) as any;
  if (!row) return c.json({ error: "No such character." }, 404);
  const { at } = await c.req.json().catch(() => ({}));
  const here = currentWorld();

  let world: string;
  if (at) world = row.world === "both" || row.world === here ? row.world : "both";
  else world = here === "tabletop" ? "story" : "tabletop";

  db.query("UPDATE characters SET world = ? WHERE id = ?").run(world, id);
  return c.json({ world });
});

/**
 * Everyone who is not in this room, for the picker that brings them into it.
 */
api.get("/cast/elsewhere", (c) =>
  c.json(db.query(
    `SELECT id, name, avatar, description FROM characters
     WHERE deleted_at IS NULL AND NOT ${worldWhere()}
     ORDER BY name COLLATE NOCASE`,
  ).all()),
);

/** A field that is meant to be words: the words, or the fallback if it is anything else. */
const text = (v: unknown, fallback = ""): string => (typeof v === "string" ? v : fallback);

api.post("/characters", async (c) => {
  const b = await c.req.json();
  b.name = text(b.name);
  if (!b.name.trim()) return c.json({ error: "A character needs a name." }, 400);
  for (const f of ["description", "personality", "scenario", "first_message"]) b[f] = text(b[f]);
  b.avatar = text(b.avatar) || null;
  const id = uid();
  db.query(
    `INSERT INTO characters (id, name, description, personality, scenario, first_message, avatar, created_at, world)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    b.name.trim(),
    b.description ?? "",
    b.personality ?? "",
    b.scenario ?? "",
    b.first_message ?? "",
    b.avatar ?? null,
    now(),
    // Written wherever you are standing: a character made at the table is the
    // table's, and does not turn up in a library of seven hundred others.
    currentWorld(),
  );
  if (typeof b.voice === "string" && b.voice.trim()) db.query("UPDATE characters SET voice = ? WHERE id = ?").run(b.voice.trim().slice(0, 100), id);
  return c.json(db.query("SELECT * FROM characters WHERE id = ?").get(id));
});

api.put("/characters/:id", async (c) => {
  const b = await c.req.json();
  const cur = db.query("SELECT * FROM characters WHERE id = ?").get(c.req.param("id")) as any;
  if (!cur) return c.json({ error: "Character not found." }, 404);
  // What was sent is changed, and what was not is kept: a save that left a field out wiped it.
  db.query(
    `UPDATE characters SET name=?, description=?, personality=?, scenario=?, first_message=? WHERE id=?`,
  ).run(
    text(b.name).trim() || cur.name,
    text(b.description, cur.description ?? ""),
    text(b.personality, cur.personality ?? ""),
    text(b.scenario, cur.scenario ?? ""),
    text(b.first_message, cur.first_message ?? ""),
    c.req.param("id"),
  );
  if (typeof b.voice === "string") db.query("UPDATE characters SET voice = ? WHERE id = ?").run(b.voice.trim().slice(0, 100), c.req.param("id"));
  // Their own Carefulness and Discretion across stories (D-0034): '' is not set. A story may set its own over these.
  if (typeof b.carefulness === "string") db.query("UPDATE characters SET carefulness = ? WHERE id = ?").run(b.carefulness ? discretionOf(b.carefulness) : "", c.req.param("id"));
  if (typeof b.candour === "string") db.query("UPDATE characters SET candour = ? WHERE id = ?").run(b.candour ? candourOf(b.candour) : "", c.req.param("id"));
  return c.json({ ok: true });
});

api.delete("/characters/:id", (c) => softDelete("characters", [c.req.param("id")]));

api.post("/characters/:id/default-persona", async (c) => {
  const { persona_id } = await c.req.json();
  db.query("UPDATE characters SET default_persona_id = ? WHERE id = ?")
    .run(persona_id || null, c.req.param("id"));
  return c.json({ ok: true });
});

// ---- chats ----------------------------------------------------------------

api.get("/chats", (c) =>
  c.json(
    db
      .query(
        `SELECT chats.*, characters.name AS character_name, characters.avatar,
                (SELECT COUNT(*) FROM messages WHERE messages.chat_id = chats.id) AS turns,
                (SELECT content FROM messages WHERE messages.chat_id = chats.id
                  ORDER BY created_at DESC, rowid DESC LIMIT 1) AS last_message,
                (SELECT role FROM messages WHERE messages.chat_id = chats.id
                  ORDER BY created_at DESC, rowid DESC LIMIT 1) AS last_role
         FROM chats JOIN characters ON characters.id = chats.character_id
         WHERE chats.deleted_at IS NULL AND characters.deleted_at IS NULL
           AND ${worldWhere()}
         ORDER BY chats.updated_at DESC`,
      )
      .all(),
  ),
);

api.post("/chats", async (c) => {
  const { character_id } = await c.req.json();
  const char = db.query("SELECT * FROM characters WHERE id = ?").get(character_id) as
    | Character
    | undefined;
  if (!char) return c.json({ error: "That character no longer exists." }, 404);

  const id = uid();
  const t = now();
  const owner = db.query("SELECT default_persona_id FROM characters WHERE id = ?").get(character_id) as any;
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, persona_id) VALUES (?,?,?,?,?,?)")
    .run(id, character_id, char.name, t, t, owner?.default_persona_id ?? null);

  if (char.first_message.trim()) {
    // Alternate greetings ride along as swipes, so they are reachable.
    let alts: string[] = [];
    try { alts = JSON.parse((char as any).alternate_greetings ?? "[]"); } catch {}
    const g = greetingMacros(char, owner?.default_persona_id ?? null, [char.first_message, ...alts.filter((a) => typeof a === "string" && a.trim())]);
    const all = g.texts;

    db.query(
      "INSERT INTO messages (id, chat_id, role, name, content, created_at, swipes, swipe_index, st_vars) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(uid(), id, "assistant", char.name, all[0], t, JSON.stringify(all), 0, g.vars);
  }
  return c.json({ id });
});

api.get("/chats/:id", (c) => {
  const chat = db
    .query(
      `SELECT chats.*, characters.name AS character_name, characters.avatar, characters.world AS character_world,
              (SELECT title FROM chats AS p WHERE p.id = chats.parent_chat_id) AS parent_title
       FROM chats JOIN characters ON characters.id = chats.character_id WHERE chats.id = ?`,
    )
    .get(c.req.param("id"));
  if (!chat) return c.json({ error: "Chat not found." }, 404);
  const messages = db
    .query("SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at, rowid")
    .all(c.req.param("id"));
  // Sent alongside the chat so the client can paint every message with its
  // own speaker's face on the first render, before any second request lands.
  const members = membersOf(chat as any).map((m) => ({
    id: m.id, name: m.name, avatar: m.avatar, muted: !!m.muted, position: m.position,
  }));
  return c.json({ chat, messages, members });
});

api.delete("/chats/:id", (c) => softDelete("chats", [c.req.param("id")]));

api.put("/chats/:id", async (c) => {
  const b = await c.req.json();
  const cur = db.query("SELECT * FROM chats WHERE id = ?").get(c.req.param("id")) as any;
  if (!cur) return c.json({ error: "Chat not found." }, 404);
  db.query(
    `UPDATE chats SET title = ?, author_note = ?, note_depth = ?, wallpaper = ?,
                      persona_id = ?, scenario = ?, accent = ?, ambience = ? WHERE id = ?`,
  ).run(
    text(b.title, cur.title).trim() || cur.title,
    text(b.author_note, cur.author_note ?? ""),
    Number.isFinite(+b.note_depth) ? Math.max(0, Math.min(20, +b.note_depth)) : cur.note_depth,
    b.wallpaper !== undefined ? String(b.wallpaper) : cur.wallpaper,
    b.persona_id !== undefined ? (b.persona_id || null) : cur.persona_id,
    b.scenario !== undefined ? String(b.scenario) : cur.scenario,
    // A hex colour or nothing; anything else is not a colour and would go
    // straight into a stylesheet.
    b.accent !== undefined
      ? (/^#[0-9a-f]{6}$/i.test(String(b.accent)) ? String(b.accent) : "")
      : cur.accent,
    b.ambience !== undefined ? String(b.ambience).slice(0, 20) : cur.ambience,
    cur.id,
  );
  if (b.ambience !== undefined && String(b.ambience).slice(0, 20) !== (cur.ambience ?? "")) mediaChanged(cur.id);
  return c.json({ ok: true });
});

api.get("/chats/:id/export", (c) => {
  const chat = db
    .query(`SELECT chats.*, characters.name AS character_name FROM chats
            JOIN characters ON characters.id = chats.character_id WHERE chats.id = ?`)
    .get(c.req.param("id")) as any;
  if (!chat) return c.json({ error: "Chat not found." }, 404);
  const messages = db
    .query("SELECT id, role, name, content, created_at, swipes, swipe_index, reasoning FROM messages WHERE chat_id = ? ORDER BY created_at, rowid")
    .all(chat.id) as any[];

  const safe = (chat.title || chat.character_name).replace(/[^\w.-]+/g, "_");

  /*
   * Two formats, for two different purposes.
   *
   * JSON is the one that comes back: every swipe, the reasoning, the
   * timestamps — everything import needs to rebuild the chat exactly. Text is
   * the one you can read, send to somebody, or paste anywhere: just who said
   * what, in order. Neither is a worse version of the other, so both are
   * offered rather than one being converted into the other later.
   */
  if (c.req.query("format") === "txt") {
    const when = new Date(chat.created_at).toISOString().slice(0, 10);
    const lines = [
      chat.title || chat.character_name,
      `${(messages as any[]).length} messages, begun ${when}`,
      "",
      "",
    ];
    for (const m of messages as any[]) {
      const who = m.role === "user" ? "You" : (m.name?.trim() || chat.character_name);
      lines.push(`${who}:`, String(m.content ?? "").trim(), "");
    }
    return new Response(lines.join("\n"), {
      headers: {
        // charset, because a roleplay is full of em dashes and smart quotes and
        // Notepad will otherwise render them as mojibake.
        "content-type": "text/plain; charset=utf-8",
        "content-disposition": `attachment; filename="${safe}.txt"`,
      },
    });
  }

  // The world goes with it: the Story World's ledger, each entry tied to its message by where that message
  // is in the file, and who sits at a group's table, by name. Without these an exported chat came back
  // undated, empty of everything the story had established, and alone.
  const at = new Map(messages.map((m, i) => [m.id, i]));
  const chronicle = (db.query("SELECT * FROM chronicle WHERE chat_id = ? ORDER BY created_at").all(chat.id) as any[])
    .map(({ chat_id: _c, message_id, ...e }) => ({ ...e, message_at: message_id && at.has(message_id) ? at.get(message_id) : null,
      // The replies its own record names, by their place in the file too (see messageRefs).
      data: messageRefs(e.data, (id) => (at.has(id) ? `@msg:${at.get(id)}` : null)) }));
  const members = (db.query(`SELECT characters.name, chat_members.position, chat_members.muted FROM chat_members
    JOIN characters ON characters.id = chat_members.character_id WHERE chat_members.chat_id = ? ORDER BY chat_members.position`).all(chat.id) as any[]);
  return new Response(JSON.stringify({ hearth: 1, chat, members, messages: messages.map(({ id: _id, ...m }) => m), chronicle }, null, 2), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `attachment; filename="${safe}.json"`,
    },
  });
});

/**
 * What a Hearth export carries besides its messages, put back: the chat's own settings and calendar, its
 * persona and followed story where this library has them, the people at a group's table by name, and the
 * Story World's ledger — every entry under a new id, the links between entries rewritten to match, each tied
 * to its message again by where that message was in the file.
 */
function restoreWorld(chatId: string, characterId: string, own: any, ids: (string | null)[]) {
  const ch = own.chat ?? {};
  const world = Array.isArray(own.chronicle) && own.chronicle.length > 0;
  const str = (v: unknown, n = 20000) => (typeof v === "string" ? v.slice(0, n) : "");
  const persona = typeof ch.persona_id === "string" && db.query("SELECT 1 FROM personas WHERE id = ?").get(ch.persona_id) ? ch.persona_id : null;
  // A followed story only if it is on this shelf too; otherwise the chat would follow nothing it could find.
  let tale = "";
  try { const a = JSON.parse(ch.apocrypha || "{}"); if (a?.book && db.query("SELECT 1 FROM apocrypha WHERE id = ? AND deleted_at IS NULL").get(a.book)) tale = ch.apocrypha; } catch {}
  db.query(`UPDATE chats SET author_note = ?, note_depth = ?, scenario = ?, location = ?, accent = ?, ambience = ?, calendar = ?,
              apocrypha = ?, steward_at = ?, offstage_day = ?, persona_id = COALESCE(?, persona_id), turn_order = ? WHERE id = ?`)
    .run(str(ch.author_note), Number.isFinite(+ch.note_depth) ? +ch.note_depth : 2, str(ch.scenario), str(ch.location, 400),
      /^#[0-9a-f]{6}$/i.test(String(ch.accent ?? "")) ? ch.accent : "", str(ch.ambience, 20), str(ch.calendar), tale,
      // Where the Steward had read up to, only with the ledger it read into: an older export, without one,
      // is read afresh, so its world is built again rather than counted as already done.
      world && Number.isFinite(+ch.steward_at) ? +ch.steward_at : 0, world && Number.isFinite(+ch.offstage_day) ? +ch.offstage_day : -1, persona,
      ["list", "named"].includes(ch.turn_order) ? ch.turn_order : "", chatId);

  // The table: everyone this library has by name, the chat's own character first.
  const members = Array.isArray(own.members) ? own.members : [];
  if (members.length > 1) {
    const found = members.map((m: any) => ({ m, c: db.query("SELECT id FROM characters WHERE name = ? AND deleted_at IS NULL ORDER BY created_at LIMIT 1").get(String(m?.name ?? "")) as any }))
      .filter((x: any) => x.c);
    if (found.length > 1) {
      const add = db.query("INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES (?,?,?,?,?)");
      const seen = new Set<string>();
      let pos = 0;
      if (!found.some((x: any) => x.c.id === characterId)) { add.run(uid(), chatId, characterId, pos++, 0); seen.add(characterId); }
      for (const { m, c } of found) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        add.run(uid(), chatId, c.id, pos++, m.muted ? 1 : 0);
      }
      db.query("UPDATE chats SET is_group = 1 WHERE id = ?").run(chatId);
    }
  }

  const entries = Array.isArray(own.chronicle) ? own.chronicle.filter((e: any) => e && typeof e.id === "string") : [];
  if (!entries.length) return;
  const fresh = new Map<string, string>(entries.map((e: any) => [e.id, uid()]));
  // Ids are UUIDs, so wherever one appears in another entry's fields it is that entry, and nothing else.
  const relink = (v: unknown) => {
    if (typeof v !== "string" || !v) return v ?? null;
    let out = v;
    for (const [from, to] of fresh) if (out.includes(from)) out = out.split(from).join(to);
    return out;
  };
  const ins = db.query(`INSERT INTO chronicle (id, chat_id, message_id, kind, day, minute, span, title, body, visibility, source, evidence,
    scene_id, subject, field, object, amount, data, created_at, undone_at, proposed) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  db.transaction(() => {
    for (const e of entries) {
      const at = Number.isInteger(e.message_at) ? ids[e.message_at] ?? null : null;
      ins.run(fresh.get(e.id)!, chatId, at, str(e.kind, 40) || "event", Number.isFinite(e.day) ? e.day : null, Number.isFinite(e.minute) ? e.minute : null,
        Number(e.span) || 0, str(e.title), str(e.body), str(e.visibility, 20) || "table", str(e.source, 20) || "user", str(e.evidence),
        relink(e.scene_id), relink(e.subject), str(e.field, 40) || null, relink(e.object), Number(e.amount) || 0,
        messageRefs(String(relink(str(e.data, 200000)) ?? ""), (ref) => { const m = /^@msg:(\d+)$/.exec(ref); return m ? ids[Number(m[1])] ?? null : null; }),
        Number(e.created_at) || now(), Number.isFinite(e.undone_at) ? e.undone_at : null, e.proposed ? 1 : 0);
    }
  })();
}

/** Accepts a Hearth export or a SillyTavern .jsonl. */
api.post("/chats/import", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  const characterId = String(form.get("character_id") ?? "");
  if (!(file instanceof File)) return c.json({ error: "No file received." }, 400);

  const char = db.query("SELECT * FROM characters WHERE id = ?").get(characterId) as any;
  if (!char) return c.json({ error: "Pick a character to import into." }, 400);

  const text = await file.text();
  let title = file.name.replace(/\.(json|jsonl)$/i, "");
  let rows: any[] = [];
  // A Hearth export carries the chat around its messages too: its world, its calendar, its table.
  let own: any = null;

  try {
    if (/\.jsonl$/i.test(file.name)) {
      rows = text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => JSON.parse(l));
    } else {
      const j = JSON.parse(text);
      rows = Array.isArray(j.messages) ? j.messages : [];
      title = j.chat?.title ?? title;
      if (j.hearth) own = j;
    }
  } catch {
    return c.json({ error: "That file could not be read." }, 400);
  }

  const chatId = uid();
  const t = now();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES (?,?,?,?,?)")
    .run(chatId, characterId, title, t, t);

  const ins = db.query(
    "INSERT INTO messages (id, chat_id, role, name, content, created_at, swipes, swipe_index, reasoning) VALUES (?,?,?,?,?,?,?,?,?)",
  );
  // A Hearth export's own times, when they are in order — what the Story World measured from — or else now,
  // one apart, in the order they came.
  const times = rows.map((r) => Number(r?.created_at));
  const ownTimes = !!own && times.every((x, i) => Number.isFinite(x) && x > 0 && (i === 0 || x >= times[i - 1]));
  let n = 0;
  const ids: (string | null)[] = [];
  db.transaction(() => {
    for (const [i, r] of rows.entries()) {
      const content = r?.content ?? r?.mes;
      if (content === undefined) { ids.push(null); continue; }   // ST metadata line
      const isUser = r.role ? r.role === "user" : r.is_user === true;
      const id = uid();
      ids.push(id);
      ins.run(id, chatId, isUser ? "user" : "assistant", r.name ?? "", String(content), ownTimes ? times[i] : t + n,
        typeof r.swipes === "string" ? r.swipes
          : JSON.stringify(Array.isArray(r.swipes) ? r.swipes : [String(content)]),
        Number(r.swipe_index ?? r.swipe_id ?? 0), typeof r.reasoning === "string" ? r.reasoning : "");
      n++;
    }
  })();
  if (n && own) restoreWorld(chatId, characterId, own, ids);

  if (!n) {
    db.query("DELETE FROM chats WHERE id = ?").run(chatId);
    return c.json({ error: "No messages found in that file." }, 400);
  }
  return c.json({ id: chatId, imported: n, title });
});

/**
 * Whether the past is allowed to be changed.
 *
 * Off at the table by default. Rewriting a line after seeing how it went is
 * the plainest cheat there is, and the reason to close it is not suspicion —
 * it is that a game where the bad outcome can be quietly deleted stops being
 * a game you can lose, which is the only thing that made winning worth
 * anything. Nobody sets out to cheat; they reach for the pencil at two in the
 * morning after a wolf ate their rogue.
 *
 * Deleting is closed with editing rather than separately, because they are the
 * same hole: a line you can remove is a line you can rewrite in two steps.
 *
 * Not a security boundary and not meant as one — it is your database and a
 * text editor will always win. It removes the temptation, not the ability.
 */
export function editsLocked(): boolean {
  const s = getSettings();
  return s.mode === "tabletop" && s.tabletop_edits !== "1";
}

const LOCKED = { error: "This table does not rewrite what happened." } as const;

/** The reply straight after a player's message, if the next message is one. */
function replyAfter(id: string): { id: string; chat_id: string; content: string } | null {
  const me = db.query("SELECT role FROM messages WHERE id = ?").get(id) as any;
  if (me?.role !== "user") return null;
  const next = db.query("SELECT n.id, n.chat_id, n.role, n.content FROM messages n, messages me WHERE me.id = ? AND n.chat_id = me.chat_id AND (n.created_at > me.created_at OR (n.created_at = me.created_at AND n.rowid > me.rowid)) ORDER BY n.created_at, n.rowid LIMIT 1").get(id) as any;
  return next?.role === "assistant" ? next : null;
}

/**
 * The time a reply opens on, read again after the player's message before it changed or went. Its "The next
 * morning," was not counted for being her own skip said again: take the skip out of her message, or the message,
 * and it is the reply's to count; put one in that the reply already counted, and it is said twice. Only the time
 * it opens on: what the narrator marked ([[rest: long]]) is the reply's, whatever her message says — the rest has
 * healed the party.
 */
function rereadOpening(chatId: string, reply: { id: string; content: string } | null) {
  const opens = reply ? openingClause(String(reply.content ?? "")) : "";
  if (!reply || !opens) return;
  db.query("UPDATE chronicle SET undone_at = ? WHERE message_id = ? AND kind = 'time' AND source = 'narrator' AND title = ? AND undone_at IS NULL").run(now(), reply.id, opens);
  openingTime(chatId, reply.id, String(reply.content ?? ""));
}

/** Messages have no bin — they are cheap and numerous, so removal is direct. */
api.post("/messages/delete", async (c) => {
  if (editsLocked()) return c.json(LOCKED, 403);
  const { ids } = await c.req.json();
  if (!Array.isArray(ids) || !ids.length) return c.json({ error: "Nothing selected." }, 400);
  const gone = new Set(ids.map(String));
  const after = [...gone].map(replyAfter).filter((r): r is NonNullable<typeof r> => !!r && !gone.has(r.id));
  forgetSteward([...gone], false);
  const stmt = db.query("DELETE FROM messages WHERE id = ?");
  db.transaction((list: string[]) => { for (const id of list) stmt.run(id); })(ids);
  for (const r of after) rereadOpening(r.chat_id, r);
  return c.json({ deleted: ids.length });
});

api.delete("/messages/:id", (c) => {
  if (editsLocked()) return c.json(LOCKED, 403);
  const after = replyAfter(c.req.param("id"));
  forgetSteward([c.req.param("id")], false);
  db.query("DELETE FROM messages WHERE id = ?").run(c.req.param("id"));
  if (after) rereadOpening(after.chat_id, after);
  return c.json({ ok: true });
});

// ---- group chats ----------------------------------------------------------

/** Everyone in a chat, in speaking order. Solo chats answer with one row. */
export function membersOf(chat: any): any[] {
  const rows = db
    .query(`SELECT chat_members.id AS member_id, chat_members.position, chat_members.muted,
                   characters.*
              FROM chat_members JOIN characters ON characters.id = chat_members.character_id
             WHERE chat_members.chat_id = ? AND characters.deleted_at IS NULL
             ORDER BY chat_members.position, characters.name COLLATE NOCASE`)
    .all(chat.id) as any[];
  if (rows.length) return rows;
  const solo = db.query("SELECT * FROM characters WHERE id = ?").get(chat.character_id) as any;
  return solo ? [{ ...solo, member_id: null, position: 0, muted: 0 }] : [];
}

/**
 * Whose turn it is. An explicit choice wins. Otherwise: fewest total replies
 * speaks, so nobody dominates a long scene; ties go to whoever has gone
 * longest without speaking; a full tie — a brand new group, where everyone's
 * only turn so far is their opening greeting at the same instant — is broken
 * at random rather than by list position, so a fresh scene does not always
 * open with the same character. Muted members are skipped entirely.
 */
export function nextSpeaker(chat: any, wanted?: string, roll: () => number = Math.random): any | undefined {
  const members = membersOf(chat);
  const cast = members.filter((m) => !m.muted);
  if (!cast.length) return undefined;
  if (wanted) return cast.find((m) => m.id === wanted) ?? cast[0];
  if (cast.length === 1) return cast[0];

  const order = String(chat.turn_order ?? "");
  const latest = db.query("SELECT role, content, character_id, name FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 3")
    .all(chat.id) as { role: string; content: string; character_id: string | null; name: string | null }[];
  /*
   * Who the player's message calls on, in a group story, whatever the turn order (I-W18). A character spoken to,
   * or told as being spoken to, answers: their own turn, not the quietest's. Someone with no card — Melda the
   * innkeeper, "goodwife", "the gate captain" — is the narrator's to answer, not a card's to borrow: Jaime's name
   * went over Melda's words, and the storyteller was told to write Jaime only. A question that names nobody is put
   * to whoever answered last. Only an exchange left open is the turn order's.
   */
  /*
   * In both modes (A17). At the table the founding card is the narrator: whoever has no card of their own is its to
   * answer, as the storyteller answers them in a story, and its replies are the narrator's turns. A card spoken to
   * keeps its turn at the table as in a story; fights keep their own order, which is not decided here.
   */
  const atTable = getSettings().mode === "tabletop";
  const narrator = atTable ? cast.find((m) => m.id === chat.character_id) : undefined;
  const narratorTurn = (m: any) => (atTable ? !!narrator && m?.role === "assistant" && m.character_id === narrator.id : isTellerTurn(m));
  const tellerHere = () => (atTable ? narrator : TELLER);
  if (latest[0]?.role === "user") {
    const mine = latest[0], reply = latest[1];
    const people = narrator ? cast.filter((m) => m.id !== narrator.id) : cast;
    const calledRaw = whoIsCalled(mine.content, people, storyOnlyPeople(chat, members), members);
    const called = calledRaw?.teller ? tellerHere() : calledRaw;
    if (called) return called;
    // A question that continues the exchange stays with whoever answered: asked aloud, or — a bare line, with no
    // marks to tell speech from narration — when the player's message before it was put to them ("Where do we sleep
    // tonight?" after asking Melda for a room). Put to the room by her action — "She looks around the campfire" —
    // it is open, whatever its words, and the turn order has it among those present.
    if (order !== "named" && reply?.role === "assistant" && !toTheRoom(mine.content)) {
      const before = latest[2]?.role === "user" ? latest[2] : null;
      const was = before ? whoIsCalled(before.content, people, storyOnlyPeople(chat, members), members) : null;
      const ongoing = !!was && (narratorTurn(reply) ? !!(was as any).teller : was.id === reply.character_id);
      if (putToWhoeverSpoke(mine.content, members) || (ongoing && barelyAsks(mine.content, members))) {
        if (narratorTurn(reply)) return tellerHere();
        const one = cast.find((m) => m.id === reply.character_id);
        if (one) return one;
      }
    }
  }

  // The author's way, when they have chosen one. Whoever the latest message names first — the player's, or a
  // character's, by their own name, not their house. A player's message that names nobody leaves it to the reply
  // before it: Jaime asked Arys something, so Arys answers. Naming nobody at all, the next down the list.
  if (order === "named") {
    // Who can answer: whoever the record has in the scene, and anyone who has spoken in the last few messages — the
    // record is often a reply behind, and someone who just spoke is plainly there. Not someone only written to:
    // "I write to my brother Emeric at the Eyrie" named him, and he answered from the Eyrie.
    // Who can answer to being named: anyone not confirmed elsewhere (A17). Named is not present — nobody is put in
    // the room by it — but someone whose whereabouts are unknown may be within call; someone placed far off is not.
    const reachable = getSettings().story_world === "0" ? cast
      : (() => { const w = presenceOf(chat, chronicleOf(chat.id)); return cast.filter((m) => w(m.name) !== "away" || m === narrator); })();
    const mine = latest[0]?.role === "user" ? latest[0] : null;
    if (mine) {
      // The first of them the latest message names answers. Spoken to by name, they answer wherever the record last
      // had them.
      const spokenTo = addressed(mine.content, cast);
      if (spokenTo) return spokenTo;
      // Told as speaking to someone — "Yvenna asked Arys", "eyes on Arys" — they answer, not whoever is named first.
      const turned = turnedTo(mine.content, reachable.length ? reachable : cast);
      if (turned) return turned;
      const first = calledOn(mine.content, reachable.length ? reachable : cast, null);
      if (first) return first;
    }
    const reply = mine ? latest[1] : latest[0];
    if (reply && reply.role !== "user") {
      if (mine) {
        // My message names nobody: I am answering whoever spoke last — "according to you something is at my door" is
        // said to Nick, and Nick answers, not Abel because Nick's reply mentioned him, nor the next down the list.
        // Unless that reply spoke to someone by name — "Abel, grab the crate" — and then the one asked answers.
        const asked = addressed(reply.content, cast.filter((m) => m.id !== reply.character_id));
        if (asked) return asked;
        // Answering the narrator's turn — Melda's, say — is answering her: the narrator's again.
        if (!atTable && isTellerTurn(reply)) return TELLER;
        const lastOne = cast.find((m) => m.id === reply.character_id);
        if (lastOne) return lastOne;
      } else {
        // Sent empty, to let the scene go on: whoever the last reply speaks to, or names, takes it up.
        const named = calledOn(reply.content, reachable.length ? reachable : cast, reply.character_id ?? "");
        if (named) return named;
      }
    }
  }
  // Nobody named: the next is someone in the scene. Left to the list or to whoever has spoken least, Tywin at his
  // desk across the city answered a feast he was not at. Named, they answer if they are in the scene, or spoken to
  // (see addressed). With nobody known to be here, the whole cast as before.
  if (getSettings().story_world !== "0") {
    // Present as A17 has it: the established scene and what has changed since; never membership alone. When the
    // story has left every card out — Yvenna stepping into the taproom alone — the turn is the narrator's.
    // Unknown is not here; no card is chosen for want of one present. With nobody here the turn is the narrator's:
    // the storyteller in a story, the founding card at the table — the narrator, not that character in the room.
    // At the table the narrator stays in the turn order: telling the scene is its part (its presence is not).
    // Only a chat with nothing said yet is open to the whole cast, for its opening.
    const isHere = presentAtReply(chat, chronicleOf(chat.id)).here;
    const here = cast.filter((m) => isHere(m.name) || m === narrator);
    if (!here.length && latest.length) return tellerHere() ?? undefined;
    if (here.length) cast.splice(0, cast.length, ...here);
    if (cast.length === 1) return cast[0];
  }
  if (order === "list" || order === "named") {
    // The one after whoever spoke last, in the order of the cast; round again from the top.
    const lastId = (db.query("SELECT character_id FROM messages WHERE chat_id = ? AND role = 'assistant' AND character_id IS NOT NULL ORDER BY created_at DESC, rowid DESC LIMIT 1")
      .get(chat.id) as any)?.character_id;
    const i = cast.findIndex((m) => m.id === lastId);
    return cast[(i + 1) % cast.length];
  }

  // Opening greetings are scripted, not a turn anyone took — counting them
  // would make whoever greeted first always look "quietest" for the very
  // first real reply. Only conversation from the first user message onward
  // counts; before that, everyone ties and the random tiebreak decides.
  const firstUser = db
    .query("SELECT MIN(created_at) AS t FROM messages WHERE chat_id = ? AND role = 'user'")
    .get(chat.id) as { t: number | null };
  const since = firstUser?.t ?? Infinity;

  const recent = db
    .query("SELECT character_id FROM messages WHERE chat_id = ? AND role = 'assistant' AND created_at >= ? ORDER BY created_at DESC, rowid DESC LIMIT 200")
    .all(chat.id, since) as { character_id: string | null }[];
  const counts = new Map<string, number>();
  const lastSpoke = new Map<string, number>();
  recent.forEach((r, i) => {
    if (!r.character_id) return;
    counts.set(r.character_id, (counts.get(r.character_id) ?? 0) + 1);
    if (!lastSpoke.has(r.character_id)) lastSpoke.set(r.character_id, i);
  });

  const scored = cast.map((m) => ({
    m,
    turns: counts.get(m.id) ?? 0,
    since: lastSpoke.get(m.id) ?? Infinity,
    r: roll(),
  }));
  scored.sort((a, b) => a.turns - b.turns || b.since - a.since || a.r - b.r);
  return scored[0].m;
}

api.post("/chats/group", async (c) => {
  const { character_ids, title, scenario } = await c.req.json().catch(() => ({}));
  const ids: string[] = Array.isArray(character_ids) ? character_ids.filter(Boolean) : [];
  if (ids.length < 2) return c.json({ error: "A group needs at least two characters." }, 400);

  const cast = ids
    .map((id) => db.query("SELECT * FROM characters WHERE id = ? AND deleted_at IS NULL").get(id))
    .filter(Boolean) as any[];
  if (cast.length < 2) return c.json({ error: "Those characters no longer exist." }, 400);

  const id = uid();
  const t = now();
  const owner = db.query("SELECT default_persona_id FROM characters WHERE id = ?").get(cast[0].id) as any;
  db.query(
    `INSERT INTO chats (id, character_id, title, created_at, updated_at, persona_id, is_group, scenario)
     VALUES (?,?,?,?,?,?,1,?)`,
  ).run(id, cast[0].id, (title ?? "").trim() || cast.map((x) => x.name).join(", "), t, t,
        owner?.default_persona_id ?? null, String(scenario ?? "").trim());

  const ins = db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES (?,?,?,?)");
  db.transaction(() => { cast.forEach((x, i) => ins.run(uid(), id, x.id, i)); })();

  // Everyone's greeting, in order, so the scene opens with the room already full.
  const persona = whoAmI(owner?.default_persona_id ?? null).name;
  const greet = db.query(
    "INSERT INTO messages (id, chat_id, role, name, content, created_at, swipes, swipe_index, character_id) VALUES (?,?,?,?,?,?,?,?,?)",
  );
  let n = 0;
  db.transaction(() => {
    for (const x of cast) {
      if (!x.first_message?.trim()) continue;
      const body = macros(x.first_message, x.name, persona);
      greet.run(uid(), id, "assistant", x.name, body, t + n++, JSON.stringify([body]), 0, x.id);
    }
  })();
  return c.json({ id });
});

api.get("/chats/:id/members", (c) => {
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(c.req.param("id")) as any;
  if (!chat) return c.json({ error: "Chat not found." }, 404);
  return c.json(membersOf(chat).map((m) => ({
    id: m.id, name: m.name, avatar: m.avatar, muted: !!m.muted, position: m.position,
  })));
});

/** Add, remove, mute or reorder. One route, because they are one edit. */
api.post("/chats/:id/members", async (c) => {
  const chatId = c.req.param("id");
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return c.json({ error: "Chat not found." }, 404);
  const { add, remove, mute, order } = await c.req.json().catch(() => ({}));

  // A solo chat becomes a group the moment a second character is written down,
  // so seed the row for whoever it started with.
  const seeded = (db.query("SELECT COUNT(*) AS n FROM chat_members WHERE chat_id = ?").get(chatId) as any).n > 0;
  if (!seeded) {
    db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES (?,?,?,0)")
      .run(uid(), chatId, chat.character_id);
  }

  if (add) {
    const exists = db.query("SELECT id FROM chat_members WHERE chat_id = ? AND character_id = ?").get(chatId, add);
    if (!exists) {
      const next = (db.query("SELECT ifnull(MAX(position), -1) AS p FROM chat_members WHERE chat_id = ?").get(chatId) as any).p + 1;
      db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES (?,?,?,?)")
        .run(uid(), chatId, add, next);
    }
  }
  if (remove) db.query("DELETE FROM chat_members WHERE chat_id = ? AND character_id = ?").run(chatId, remove);
  if (mute) {
    db.query("UPDATE chat_members SET muted = ? WHERE chat_id = ? AND character_id = ?")
      .run(mute.on ? 1 : 0, chatId, mute.id);
  }
  if (Array.isArray(order)) {
    const up = db.query("UPDATE chat_members SET position = ? WHERE chat_id = ? AND character_id = ?");
    db.transaction(() => { order.forEach((cid: string, i: number) => up.run(i, chatId, cid)); })();
  }

  const left = membersOf(chat);
  // A group emptied back down to one is a solo chat again.
  db.query("UPDATE chats SET is_group = ?, character_id = ? WHERE id = ?")
    .run(left.length > 1 ? 1 : 0, left[0]?.id ?? chat.character_id, chatId);
  return c.json({ members: left.length });
});

api.post("/chats/:id/auto", async (c) => {
  const { on } = await c.req.json().catch(() => ({}));
  db.query("UPDATE chats SET auto_reply = ? WHERE id = ?").run(on ? 1 : 0, c.req.param("id"));
  return c.json({ ok: true });
});

/** Who answers when the player sends: the quietest, down the list, or whoever the message names first. */
/** Which model each part of Hearth uses, and whether it is its own choice or inherited (A11). */
api.get("/model-overview", (c) => c.json({ models: modelsOverview(getSettings()) }));

api.post("/chats/:id/turns", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const order = ["list", "named"].includes(b.order) ? b.order : "";
  db.query("UPDATE chats SET turn_order = ? WHERE id = ?").run(order, c.req.param("id"));
  return c.json({ ok: true, order });
});

/**
 * Where in a message a person is first named, by their own name — "Arys", not "Oakheart" or "Ser" — as a whole
 * word; -1 if they are not.
 */
/**
 * The first of the cast a message calls on. In a character's reply the speaker is left out — their own name is all
 * through their prose — and what is said aloud comes before what is told: in `Jaime glanced at Davren. "Arys, take
 * the left."` it is Arys who is spoken to. `speaker` is null for the player's own message; a reply with no one
 * speaking it (the narrator) passes "".
 */
export function calledOn(text: string, cast: any[], speaker: string | null = null): any | undefined {
  const others = cast.filter((m) => m.id !== speaker);
  const said = String(text ?? "").match(/"[^"]*"|“[^”]*”/g)?.join(" ") ?? "";
  for (const where of speaker !== null ? [said, String(text ?? "")] : [String(text ?? "")]) {
    const first = others.map((m) => ({ m, at: firstMention(where, m.name) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0];
    if (first) return first.m;
  }
  return undefined;
}


const TITLES = new Set(["ser", "lord", "lady", "king", "queen", "prince", "princess", "maester", "septa", "septon", "bronze", "the", "old", "young", "little", "grand", "high", "sir", "dame"]);
/** The word a person is called by: the first of their name that is not a title — "Jaime" of "Ser Jaime Lannister". */
const ownWordOf = (person: string) => person.split(/\s+/).find((w) => w.length > 2 && !TITLES.has(w.toLowerCase())) ?? "";

/**
 * Spoken to by name, aloud: "Jaime, what do you make of it?", "What do you think, Ser Jaime?" — in what the player's
 * character says, not what she thinks or writes. Not a list ("Tywin, Jaime and Roose rode out") and not a letter
 * ("Dear Emeric,"). Whoever is spoken to is there to hear it, whatever the record says of where they were last.
 */
export function addressed(text: string, cast: any[]): any | undefined {
  const quotes = String(text ?? "").match(/"[^"]*"|“[^”]*”/g) ?? [];
  const words = cast.map((m) => ({ m, own: ownWordOf(m.name).toLowerCase().replace(/[^a-z']/g, "") })).filter((x) => x.own);
  const anyOwn = words.map((x) => x.own).join("|");
  const title = "(?:(?:ser|sir|lord|lady|my lord|my lady|prince|princess|maester|king|queen)\\s+)?";
  let best: { m: any; at: number } | undefined;
  let offset = 0;
  for (const q of quotes) {
    const inner = q.slice(1, -1).toLowerCase();
    for (const { m, own } of words) {
      // Opening a sentence and set off by its mark — not when the next word is another of them, or "and": a list.
      const opening = new RegExp(`(^|[.!?…]\\s+)${title}${own}(?:\\s+[a-z']+)?\\s*[,!?](?!\\s*(?:and\\b|${anyOwn}\\b))`).exec(inner);
      // Closing a sentence after a comma: "…, Jaime?", "Thank you, Ser Jaime."
      const closing = new RegExp(`,\\s*${title}${own}(?:\\s+[a-z']+)?\\s*(?:[.!?…]|$)`).exec(inner);
      const at = Math.min(opening ? opening.index : Infinity, closing ? closing.index : Infinity);
      if (at < Infinity && (!best || offset + at < best.at)) best = { m, at: offset + at };
    }
    offset += q.length + 1;
  }
  return best?.m;
}

/**
 * Turned to, in the telling (audit §2.4): `Yvenna asked Arys`, `she turned to Arys`, `eyes on Arys`, `leans close to
 * Arys and whispers`. Only what is told, never what is said aloud (that is `addressed`'s), and only the cues that
 * mean speaking to someone: a glance at Jaime is not a question to him. The first such cue wins.
 */
const ADDRESS_CUES = [
  "asks", "asked", "ask", "tells", "told", "tell", "answers", "answered", "questions", "questioned", "faces", "faced",
  "addresses", "addressed", "urges", "urged", "begs", "begged", "warns", "warned", "assures", "assured",
  "(?:says|said|whispers|whispered|murmurs|murmured|mutters|muttered|calls|called|replies|replied|speaks|spoke|hisses|hissed|confides|confided|turns|turned|leans|leaned|leant|bends|bent|steps|stepped|looks|looked)(?:\\s+(?:close|closer|in|over|back|round|around|quietly|softly|low))?\\s+(?:to|toward|towards)",
  "(?:eyes|gaze|attention)\\s+(?:fixed\\s+)?on",
];
export function turnedTo(text: string, cast: any[]): any | undefined {
  // What is told: the quotes blanked out, keeping every other character where it was.
  const told = String(text ?? "").replace(/"[^"]*"|“[^”]*”/g, (q) => " ".repeat(q.length)).toLowerCase();
  const title = "(?:(?:ser|sir|lord|lady|prince|princess|maester|king|queen|the)\\s+)?";
  let best: { m: any; at: number } | undefined;
  for (const m of cast) {
    const own = ownWordOf(m.name).toLowerCase().replace(/[^a-z']/g, "");
    if (!own) continue;
    const re = new RegExp(`\\b(?:${ADDRESS_CUES.join("|")})\\s+${title}${own}(?=[^a-z']|$)`);
    const hit = re.exec(told);
    if (hit && (!best || hit.index < best.at)) best = { m, at: hit.index };
  }
  return best?.m;
}

/**
 * The narrator's turn in a group story (I-W18): told by no card. Saved under this name with no character, which is
 * how the Steward, the Offstage and the voices already call a reply with no one behind it.
 */
export const TELLER_NAME = "The narrator";
export const TELLER = Object.freeze({
  id: null, name: TELLER_NAME, teller: true, avatar: null,
  description: "", personality: "", scenario: "", system_prompt: "", post_history: "", mes_example: "",
}) as any;
export const isTellerTurn = (m: { role?: string; character_id?: string | null; name?: string | null } | null | undefined) =>
  !!m && m.role === "assistant" && !m.character_id && m.name === TELLER_NAME;

/** What the player's character says aloud: the quotes; with none, what is left outside the *told* part. */
function spokenOf(text: string): string {
  const t = String(text ?? "");
  const quotes = t.match(/"[^"]*"|“[^”]*”/g);
  if (quotes) return quotes.join(" ");
  const plain = t.replace(/\*[^*]*\*/g, " ").replace(/\s+/g, " ").trim();
  // No marks at all: it cannot be told which part is said, so none of it is taken for speech.
  return plain && plain !== t.replace(/\s+/g, " ").trim() ? `"${plain.replace(/"/g, "")}"` : "";
}
/** What is told, not said: the quotes blanked by turnedTo itself; written in *marks* with speech outside, the marks. */
function toldOf(text: string): string {
  const t = String(text ?? "");
  if (/"[^"]*"|“[^”]*”/.test(t)) return t;
  const marked = t.match(/\*[^*]*\*/g);
  return marked ? marked.join(" ") : t;
}

/** The running cast with no card in this chat: the people the narrator plays. Not the player, not a card's own row. */
function storyOnlyPeople(chat: any, members: any[]): { id: string; name: string; brief: string }[] {
  const player = (whoAmI(chat.persona_id)?.name ?? "").toLowerCase();
  const ids = new Set(members.map((m) => m.id));
  const names = new Set(members.map((m) => String(m.name).toLowerCase()));
  return (db.query("SELECT name, brief, character_id FROM npcs WHERE chat_id = ? AND deleted_at IS NULL AND parked = 0").all(chat.id) as any[])
    .filter((p) => p.name && p.name.toLowerCase() !== player && !names.has(p.name.toLowerCase()) && !(p.character_id && ids.has(p.character_id)))
    .map((p) => ({ id: `npc:${p.name}`, name: String(p.name), brief: String(p.brief ?? "") }));
}

/**
 * Words someone is called by for what they are, not who: "goodwife", "innkeeper", "the gate captain". Kinship, rank
 * and courtesy ("brother", "ser", "my lady", "friend") are left out: they are as likely a character's.
 */
const ROLE_WORDS = new Set(["goodwife", "goodman", "goody", "innkeeper", "innkeep", "barkeep", "barkeeper", "barman", "barmaid",
  "tapster", "alewife", "landlord", "landlady", "hostess", "serving", "servingman", "servingwoman", "stranger", "traveller", "traveler",
  "crone", "captain", "sergeant", "guard", "guardsman", "guards", "watchman", "gaoler", "jailer", "turnkey", "steward", "cook", "smith",
  "blacksmith", "stableboy", "stablehand", "groom", "ostler", "hostler", "ferryman", "boatman", "outrider", "herald", "messenger",
  "merchant", "peddler", "pedlar", "fishwife", "fisherman", "farmer", "shepherd", "miller", "washerwoman", "laundress", "maid",
  "chambermaid", "potboy", "porter", "gatekeeper", "doorman", "sentry", "courier", "rider", "driver", "carter", "beggar", "urchin",
  "septon", "septa", "maester", "priest", "priestess", "physician", "midwife", "healer", "boatswain", "harbourmaster", "harbormaster"]);
const COMMON_PAIRS = /^(?:good|old)\s+(?:woman|man|wife|mother|father)$/;

/** A word that fits one of the cards — their name, what they are, how they are — and so may mean them. */
function cardWords(members: any[]): Set<string> {
  const out = new Set<string>();
  for (const m of members) {
    for (const w of `${m.name ?? ""} ${String(m.description ?? "").split("\n")[0]} ${m.personality ?? ""}`.toLowerCase().match(/[a-z']+/g) ?? []) {
      out.add(w.replace(/'s$/, ""));
    }
  }
  return out;
}
/** Whether these words, as someone is called, are one of the story's people with no card. */
function meansStoryOnly(words: string[], people: { brief: string }[], cards: Set<string>, byBrief = true): boolean {
  const ws = words.map((w) => w.replace(/'s$/, "")).filter(Boolean);
  if (!ws.length || ws.some((w) => cards.has(w))) return false;
  const pair = ws.slice(-2).join(" ");
  if (COMMON_PAIRS.test(pair)) return true;
  const briefs = people.map((p) => ` ${p.brief.toLowerCase().replace(/[^a-z' ]+/g, " ")} `);
  return ws.some((w) => ROLE_WORDS.has(w) || (byBrief && w.length > 3 && briefs.some((b) => b.includes(` ${w} `))));
}

/**
 * Who the player's message calls on — a card, the narrator (TELLER), or nobody in particular (undefined). Said aloud
 * comes first, then what is told: "Travelling alone enough, goodwife." is said to the innkeeper, so it is the
 * narrator's, Jaime in the room or not; "*Yvenna asks Arys to keep watch with her*" is Arys's.
 */
export function whoIsCalled(text: string, cast: any[], people: { id: string; name: string; brief: string }[], members: any[] = cast): any | undefined {
  const said = spokenOf(text), told = toldOf(text);
  const cards = cardWords(members);
  const card = addressed(said, cast);
  if (card) return card;
  if (people.length && addressed(said, people)) return TELLER;
  const inner = said.replace(/^"|"$/g, "").replace(/"\s+"/g, " ").toLowerCase();
  const called = "((?:(?:good|old|my good|my)\\s+)?[a-z'-]+)";
  for (const re of [new RegExp(`,\\s*${called}\\s*(?:[.!?…]|$)`, "g"), new RegExp(`(?:^|[.!?…]\\s+)${called}\\s*,`, "g")]) {
    for (const m of inner.matchAll(re)) if (meansStoryOnly(m[1].split(/\s+/), people, cards)) return TELLER;
  }
  const turned = turnedTo(told, cast);
  if (turned) return turned;
  if (people.length && turnedTo(told, people)) return TELLER;
  const lowTold = told.replace(/"[^"]*"|“[^”]*”/g, " ").toLowerCase();
  const role = new RegExp(`\\b(?:${ADDRESS_CUES.join("|")})\\s+(?:the|a|an|that|this|one of the)\\s+((?:[a-z'-]+\\s+){0,2}[a-z'-]+)`, "g");
  for (const m of lowTold.matchAll(role)) {
    const words = m[1].split(/\s+/);
    // "asks the gate captain whether…": the words up to the first that is not part of who.
    const cut = words.findIndex((w) => ["whether", "if", "what", "why", "how", "where", "when", "who", "to", "for", "about"].includes(w));
    if (meansStoryOnly(cut >= 0 ? words.slice(0, cut) : words, people, cards)) return TELLER;
  }
  // "*A Tyrell outrider arrives with news. Yvenna asks him…*": asked of someone the message itself brings in, with
  // no character named. Only the words for what someone is count here, not the cast's descriptions: "the ford" is a place.
  if (new RegExp(`\\b(?:${ADDRESS_CUES.join("|")})\\s+(?:him|her|them)\\b`).test(lowTold) && !calledOn(text, members, null)) {
    for (const m of lowTold.matchAll(/\b(?:a|an|the)\s+((?:[a-z'-]+\s+){0,2}[a-z'-]+)/g)) {
      if (meansStoryOnly(m[1].split(/\s+/), people, cards, false)) return TELLER;
    }
  }
  return undefined;
}

/**
 * A question that names nobody and is put to no one in particular: the one she is talking with answers it — "*Yvenna
 * asks whether Lord Tyrell's men will find them*", just after Arys spoke. Put to everyone ("does anyone…") it is open.
 */
/** Put to everyone there by the player's own action: looking around the fire, turning to the room. */
function toTheRoom(text: string): boolean {
  return /\b(?:looks?|looking|looked|glances?|glancing|glanced|gazes?|gazing|turns?|turning|turned)\s+(?:a+round|round|about|at\s+(?:them all|everyone|everybody|the others|each of them|the group|the room)|to\s+(?:the\s+(?:room|group|others|table|fire)|them all|everyone|everybody))|\bto\s+(?:no ?one|nobody)\s+in\s+particular\b|\b(?:asks?|asked|says?|said|calls?|called)\s+to\s+(?:the room|the group|them all|the others|everyone|everybody)\b/i.test(String(text ?? "").replace(/"[^"]*"|“[^”]*”/g, " "));
}

/** A bare question, with no marks at all, naming no one: only ever taken as continuing an exchange (see nextSpeaker). */
function barelyAsks(text: string, members: any[]): boolean {
  const t = String(text ?? "").trim();
  return /\?\s*$/.test(t) && !/[*"“]/.test(t) && !calledOn(t, members, null)
    && !/\b(?:any ?one|any ?body|every ?one|every ?body|all of you|either of you|both of you)\b/i.test(t);
}

function putToWhoeverSpoke(text: string, members: any[]): boolean {
  const said = spokenOf(text), told = toldOf(text);
  // Asked aloud, or told as asking. A bare line with no marks cannot be told apart from narration, and is left open.
  const asks = /\?/.test(said) || /\b(?:asks|asked|asking|wonders aloud|inquires|inquired)\b/i.test(told);
  if (!asks) return false;
  if (/\b(?:any ?one|any ?body|every ?one|every ?body|all of you|either of you|both of you|the others|the party|her companions|his companions|their companions|the group)\b/i.test(text)) return false;
  return !calledOn(text, members, null);
}

export function firstMention(text: string, person: string): number {
  const own = ownWordOf(person);
  if (!own) return -1;
  const m = new RegExp(`(^|[^a-z])${own.toLowerCase().replace(/[^a-z']/g, "")}(?=[^a-z]|$)`).exec(String(text).toLowerCase());
  return m ? m.index + m[1].length : -1;
}

// ---- generation -----------------------------------------------------------

const EFFORTS = ["off", "minimal", "low", "medium", "high"] as const;

function sampling(s: Record<string, string>) {
  const effort = String(s.reasoning_effort ?? "");
  return {
    temperature: Number(s.temperature),
    maxTokens: Number(s.max_tokens),
    topP: Number(s.top_p),
    minP: Number(s.min_p),
    repetitionPenalty: Number(s.repetition_penalty),
    frequencyPenalty: Number(s.frequency_penalty),
    presencePenalty: Number(s.presence_penalty),
    // Anything unrecognised means "say nothing and let the model decide".
    stream: s.stream !== "0",
    reasoningEffort: ((EFFORTS as readonly string[]).includes(effort)
      ? effort
      : "") as "" | (typeof EFFORTS)[number],
  };
}

/**
 * Generations in flight, keyed by chat. Stopping one has to reach the provider
 * call, not just the browser's fetch, or the completion is paid for in full and
 * saved after you thought you had cancelled it.
 */
const running = held_(new Map<string, AbortController>(), (m) => { for (const c of m.values()) c.abort(); });
/** Replies stopped because a newer one began: dropped, not saved, so the newer one is the only one the chat gets. */
const superseded = new WeakSet<AbortController>();

api.post("/chats/:id/stop", (c) => {
  const ac = running.get(c.req.param("id"));
  ac?.abort();
  return c.json({ stopped: !!ac });
});

/**
 * Whether a reply is still being written for this chat.
 *
 * A phone that has been swiped away from comes back with no idea whether the
 * turn it left mid-flight has landed yet. This lets it wait rather than
 * guess.
 */
api.get("/chats/:id/running", (c) =>
  c.json({ running: running.has(c.req.param("id")) }));

/**
 * mode "reply"       — the character answers
 * mode "silent"      — you say nothing and the scene carries on without you
 * mode "continue"    — extend the last character message in place
 * mode "swipe"       — another take on the last reply
 * mode "impersonate" — write the user's next turn for them
 *
 * Everything the model sees comes from assemble(), the same call the inspector
 * uses. Do not rebuild any of it here: an inspector that can disagree with the
 * real prompt is worse than no inspector at all.
 */
/** Where each chat's window of the conversation begins (see windowOf). Kept while the server runs; lost, it is chosen again. */
const windows = held_(new Map<string, string | null>());
/**
 * A smaller budget for a chat whose server proved to hold less than Hearth's settings send: learnt once, kept — for
 * that server only. Moved to a bigger model, the chat has its whole budget back.
 */
const fitBudgets = held_(new Map<string, { server: string; tokens: number }>());
const serverOf = (s: Record<string, string>) => `${s.provider}|${s.provider === "custom" ? s.custom_base ?? "" : ""}|${s.model}`;
/**
 * Whether the conversation's window is held steady (see windowOf): for a model on this device or this network, which
 * keeps what it has read and is slow to read it again. Elsewhere the newest that fits, as it always was.
 */
const steadyWindow = (s: Record<string, string>) => s.provider === "custom" && isLocalBase(String(s.custom_base ?? ""));
/** How much of the conversation a chat may send: the setting, or less if its server has said it holds less. */
function historyBudget(chatId: string, s: Record<string, string>) {
  const set = Number(s.context_tokens) > 0 ? Number(s.context_tokens) : 8000;
  const fit = fitBudgets.get(chatId);
  return fit && fit.server === serverOf(s) ? Math.min(set, fit.tokens) : set;
}

/**
 * A story made to fit a server whose context is smaller than Hearth's settings: the oldest messages left out until
 * what is sent, with room for the whole reply, is inside it. The server said how many tokens it was sent, so
 * characters are counted at its own rate rather than guessed. Never the newest two; never beginning on the
 * narrator's turn, which some chat templates refuse.
 */
export function fitToContext(system: string, messages: ChatMessage[], full: { nPrompt: number; nCtx: number; reply: number }) {
  const text = (m: ChatMessage) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content));
  const chars = system.length + messages.reduce((n, m) => n + text(m).length, 0);
  const perChar = full.nPrompt / Math.max(1, chars);
  let over = full.nPrompt + full.reply + 128 - full.nCtx;
  const out = [...messages];
  let dropped = 0;
  while (over > 0 && out.length > 2) {
    over -= text(out[0]).length * perChar + 4;
    out.shift();
    dropped++;
  }
  while (out.length > 2 && out[0].role === "assistant") { out.shift(); dropped++; }
  return { messages: out, dropped, fits: over <= 0 };
}

api.post("/chats/:id/generate", async (c) => {
  const chatId = c.req.param("id");
  const { content = "", mode = "reply", guide = "", speaker: speakerId = "" } =
    await c.req.json().catch(() => ({}));

  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return c.json({ error: "Chat not found." }, 404);
  if (!membersOf(chat).length) return c.json({ error: "That character no longer exists." }, 404);

  // Continue and swipe both work on the last reply. Check it is there before
  // anything gets written down.
  const last = db
    .query("SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1")
    .get(chatId) as any;
  if ((mode === "continue" || mode === "swipe") && last?.role !== "assistant") {
    return c.json({ error: `There is no reply to ${mode}.` }, 400);
  }
  const swipeTarget = mode === "swipe" ? last : null;
  const continuingId: string | null = mode === "continue" ? last.id : null;

  /*
   * At a table, you do not get to roll the world back.
   *
   * Swiping is the right of a story chat: a reply you did not like is a draft,
   * and there is no cost to asking for another. A game is not that. Half of
   * what makes a fight matter is that the bad outcome stands, and unlimited
   * rerolls quietly turn every roll into "keep going until it goes well" —
   * which is the same thing as not rolling.
   *
   * A few are still allowed, and zero is a choice rather than the default,
   * because the honest reason to swipe at a table is a provider that returned
   * garbage, and being unable to fix that would be its own kind of cruelty.
   */
  if (mode === "swipe" && getSettings().mode === "tabletop") {
    const allowance = swipeAllowance();
    const taken = Math.max(1, swipesOf(swipeTarget).length || 1) - 1;
    if (taken >= allowance) {
      return c.json({
        error: allowance === 0
          ? "This table does not take swipes. What happened, happened."
          : `That is all ${allowance} swipe${allowance === 1 ? "" : "s"} this table allows.`,
      }, 400);
    }
  }

  /*
   * The host waits their turn too, when the table is taking turns. Only their
   * own words: an empty reply is the narrator answering whoever just spoke,
   * which is this machine's job whatever the rotation says.
   */
  if (mode === "reply" && content.trim()) {
    const share = db.query("SELECT * FROM shares WHERE chat_id = ? AND open = 1 LIMIT 1").get(chatId) as any;
    const turn = share ? turnAt(share) : { on: false, player: null };
    if (turn.on && turn.player && turn.player !== HOST_SEAT) {
      const who = seatOrder(share.id).find((p) => p.id === turn.player);
      return c.json({ error: `It is ${who?.name || "somebody else"}'s turn. Together can hand it to you.` }, 409);
    }
  }

  const t = now();
  let userMessageId: string | null = null;
  if (mode === "reply" && content.trim()) {
    userMessageId = uid();
    // Signed with who said it, as it is said: the record keeps it, whatever the chat is played as later. Before,
    // turns were saved unsigned and drawn with whoever was "you" at the time of looking.
    const typed = typedMacros(chat, content.trim());
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at, tokens, st_vars) VALUES (?,?,?,?,?,?,?,?)")
      .run(userMessageId, chatId, "user", whoAmI(chat?.persona_id).name === "You" ? "" : whoAmI(chat?.persona_id).name, typed.text, t, Math.round(typed.text.length / 4), typed.vars ?? "");
    // "Three days later, I ride out…": the player's own time, read as the narrator's opening is, before the reply is
    // written — so the reply, and Story World with it, are on the day the player said, not two readings behind.
    openingTime(chatId, userMessageId, typed.text);
    hostSpoke(chatId);
  }
  db.query("UPDATE chats SET updated_at = ? WHERE id = ?").run(t, chatId);

  /**
   * Whose turn it is. Continue and swipe extend a line that already has an
   * author — recalculating would risk finishing one character's sentence, or
   * rerolling it, in a different character's voice. Reply and silent ask the
   * room: the client may name someone, otherwise the quietest speaks.
   */
  const cast = membersOf(chat);
  let speaker: any;
  if (mode === "continue" || mode === "swipe") {
    // The narrator's turn stays the narrator's: another take on Melda's answer is not Jaime's to give (I-W18).
    speaker = isTellerTurn(last) && !speakerId ? TELLER
      : cast.find((m) => m.id === last?.character_id) ?? cast.find((m) => m.name === last?.name);
  }
  if (!speaker && mode !== "impersonate") speaker = nextSpeaker(chat, speakerId);

  // The turn is already in the database, so nothing is staged here. When it was put together, so news let in after
  // it — while this reply is written — is the next reply's, not counted against this one (D-0047).
  const assembledAt = now();
  const a = assemble(chat, mode, guide, "", speaker);
  const s = getSettings();

  /*
   * Extensions get the prompt before the provider does.
   *
   * Read once here rather than per hook: an extension enabled halfway through
   * a reply should not start applying to the tail of it, and a chat should
   * behave the same for its whole turn.
   */
  const extensions = liveExtensions();
  const shaped = runServerHook(
    extensions,
    "prompt:before",
    { system: a.system, messages: a.messages },
    (where, err) => console.error(`[extension] ${where}`, err ?? ""),
  );

  const ac = new AbortController();
  // One reply per chat at a time. One still going — its page gone, its connection dropped — is stopped and let go,
  // not left to run unseen: a model on a phone answers one request at a time, and the new reply waited behind it.
  const before = running.get(chatId);
  if (before) { superseded.add(before); before.abort(); }
  running.set(chatId, ac);
  /*
   * A dropped connection deliberately does NOT stop the reply.
   *
   * It used to: the reasoning was that a browser which has gone away should
   * not be billed for a completion nobody will read. On a phone that reasoning
   * is wrong. Swiping out of the app is not going away — it is what using a
   * phone looks like — and Android drops the socket the moment the app stops
   * being foreground, so a reply was lost every time you glanced at something
   * else. Worse, the tokens were spent anyway; only the text was thrown away.
   *
   * So the generation runs to the end and is saved, and the page picks it up
   * when it comes back. Stopping is the Stop button's job, which is explicit,
   * reaches /stop, and still works.
   */

  const who = speaker ?? cast[0];

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      let open = true;
      const push = (frame: string) => {
        if (!open) return;
        try { controller.enqueue(enc.encode(frame)); } catch { open = false; }
      };
      /*
       * Every frame goes two places: down this socket to whoever asked, and
       * out to the table if this chat is open to anybody.
       *
       * A tee rather than a refactor. The obvious move is to lift three
       * hundred lines of generation into something that takes an emitter, and
       * the obvious move here would be three hundred lines of risk for one
       * extra call — the frames are already a stream of plain objects, which
       * is exactly what the other people at the table need to see.
       *
       * Guests never call this route. They watch, and their own turns come
       * back to them the same way the narrator's do.
       */
      const openShare = db
        .query("SELECT * FROM shares WHERE chat_id = ? AND open = 1 LIMIT 1")
        .get(chatId) as any;
      /*
       * Not everything the host's screen is sent goes to the table. The model's thinking stays here: a thinking model
       * restates its brief as it goes — the rumours, what someone secretly knows, who means whom harm — which is the
       * Story World the table is never shown, arriving in every guest's browser whether or not their page draws it.
       * Nor does an impersonation: that is the host's own turn, drafted for them to change or throw away, and nobody
       * else's to watch being written.
       */
      const toTable = !!openShare && mode !== "impersonate";
      const send = (o: any) => {
        push(`data: ${JSON.stringify(o)}\n\n`);
        if (toTable && !(o && typeof o === "object" && "reasoning" in o)) publish(openShare.id, "frame", o);
      };
      // Bun drops an idle socket after idleTimeout seconds. A reasoning model
      // can go quiet for longer than that mid-reply, so a comment frame keeps
      // the connection warm. The client ignores anything that is not `data:`.
      const beat = setInterval(() => push(": keep-alive\n\n"), 15_000);

      if (userMessageId) send({ userMessageId });
      // The browser draws the reply's bubble before it knows whose it is, and
      // fell back to the chat's founder — so in a group the wrong face and name
      // sat above the text for the whole stream. Say who this is up front.
      if (who) send({ speaker: { id: who.id, name: who.name, avatar: who.avatar ?? null } });

      let full = "";
      let think = "";
      let tokens = 0;
      // Why the model stopped, when its provider says (I-W19): "length" is Reply length running out mid-telling.
      let stopReason = "";
      let read = 0;
      // The message this reply was saved as: news it brought in is tied to it, and goes back on the road if it is swiped.
      let savedId = "";
      // When the first of the reply came: until then the model was reading what it was sent.
      let firstAt = 0;
      let failed = false;
      const t0 = Date.now();

      try {
        try {
          // Asked once as it is; and if the server's context is too small for it, once more, made to fit — the
          // oldest messages left out before any of the reply's length is given up (see fitToContext).
          let messages = shaped.messages, sampling = a.sampling, fitReply = false;
          let rethought = false;
          for (let attempt = 0; ; attempt++) {
          try {
          for await (const chunk of generate({
            ...connectionFrom(s, a.provider),
            model: a.model,
            system: shaped.system,
            messages,
            sampling,
            prefill: a.prefill,
            signal: ac.signal,
            fitReply,
          })) {
            if (chunk.kind === "usage") { tokens = chunk.tokens; if (chunk.read) read = chunk.read; continue; }
            if (chunk.kind === "stop") { stopReason = chunk.reason; continue; }
            if (!firstAt) firstAt = Date.now();
            if (chunk.kind === "reasoning") {
              think += chunk.text;
              send({ reasoning: chunk.text });
              continue;
            }
            full += chunk.text;
            send({ delta: chunk.text });
          }
          // All thinking and no story: asked once more, before saying so. GLM on NanoGPT, told not to think, mostly
          // does not — and now and then thinks through the whole reply anyway (one in eight, played on the author's
          // own chat). Twice in a row is rare; once is not worth an error.
          if (!full.trim() && think.trim() && !ac.signal.aborted && mode !== "continue" && !rethought) {
            rethought = true;
            // Asked again *differently*: the same request again was the same coin tossed twice, and on an audit
            // table GLM Flash came up empty both times on three replies in six. With its thinking switched off — in
            // whatever words this model hears (see thinkingOffRequest) — the second asking is for the story itself.
            sampling = { ...sampling, reasoningEffort: "off" };
            console.log(`[reply] ${a.model} thought through the whole reply (${tokens || Math.round(think.length / 4)} tokens) and wrote nothing; asking again without thinking.`);
            think = "";
            tokens = 0;
            stopReason = "";
            send({ notice: "The model thought through the whole reply without writing; asking it again." });
            continue;
          }
          break;
          } catch (err: any) {
            if (!(err instanceof ContextFull) || attempt > 0 || full || think || ac.signal.aborted) throw err;
            const fit = fitToContext(shaped.system, messages, err);
            messages = fit.messages;
            // And remembered, so the next turns are sent to fit the first time, from a window that holds still.
            fitBudgets.set(chatId, { server: serverOf(s), tokens: Math.max(500, Math.floor(fit.messages.reduce((n, m) => n + estimateTokens(String(m.content)) + 4, 0) * 0.9)) });
            windows.delete(chatId);
            // Even the newest messages alone are too many: then the reply's room is cut, as for any other asking.
            fitReply = !fit.fits;
            console.log(`[fit] the story was ${err.nPrompt} tokens with ${err.reply} for the reply, in ${err.nCtx}: ${fit.dropped} of the oldest messages left out.`);
          }
          }
        } catch (err: any) {
          // A stop is not a failure. Whatever arrived before it is kept, so the
          // screen and the database still agree afterwards.
          if (ac.signal.aborted) failed = false;
          // Nor is a connection that broke partway through a reply: on a phone that is the commonest way a
          // reply ends early, and throwing away the nine paragraphs that did arrive, already read on screen,
          // for the tenth that did not, is the worst answer. Kept, and said, so Continue can finish it.
          else if (full.trim().length >= 80) {
            failed = false;
            send({ warning: `The reply was cut off (${err?.message ?? "the connection broke"}). What arrived is kept — Continue to finish it.` });
          } else {
            failed = true;
            send({ error: err?.message ?? "Generation failed." });
          }
        }

        if (failed) return;
        if (superseded.has(ac)) { send({ stopped: true }); return; }
        // Nothing for the story: not saved as an empty message with only its numbers on it, and said why. A thinking
        // model can spend the whole reply on thinking, which is kept out of the story and shown nowhere else.
        if (!full.trim() && !ac.signal.aborted && mode !== "continue") {
          send({ error: think.trim()
            ? `The model spent the whole reply thinking and wrote nothing for the story (${tokens || Math.round(think.length / 4)} tokens of thinking). Set Thinking to "No thinking" in generation settings, raise Reply length, or use a model that does not think (Qwen3's Instruct-2507).`
            : "The model sent back nothing for the story. Try again; if it keeps happening, try another model." });
          return;
        }
        // Stopped before any prose arrived — during the thinking phase, say.
        // Saving an empty message would put a blank plate in the thread.
        if (ac.signal.aborted && !full) { send({ stopped: true }); return; }

        // A model that has been reading "Name: …" all through the history tends
        // to write one itself. Saving that would prefix it again next turn.
        if (mode !== "continue" && who?.name) full = stripSpeakerLabel(full, who.name);

        // Stopped by Reply length, not by the model: the telling is cut off mid-way, and looked finished (I-W19). Kept
        // as it is, and said as a broken connection is, so Continue is the player's to choose.
        if (full.trim() && !ac.signal.aborted && /^(?:length|max_tokens|max_output_tokens)$/i.test(stopReason)) {
          send({ warning: "The reply reached Reply length and stopped there. What arrived is kept — Continue to finish it." });
        }

        /*
         * Dice the model asked for, rolled for real.
         *
         * Before the extensions, so an extension reading the reply sees the
         * numbers rather than the request — and before saving, because a model
         * left to write its own outcome writes the one that suits it, which is
         * the single thing dice exist to prevent.
         */
        /*
         * What the narrator threw, in the shape the die on screen reads.
         *
         * The resolution happens here and only the finished sentence was sent
         * on, so a roll the narrator made itself — the commonest kind at a
         * table, since it is the narrator that calls for them — arrived as
         * text with nothing happening, while pressing the die button beside it
         * threw a die you could watch. Same roll, same server, two different
         * experiences depending on who asked for it.
         */
        const thrown: any[] = [];
        {
          const rolled = resolveRolls(full);
          full = rolled.text;
          // Logged here rather than at the die, because this is the branch
          // where the narrator rolls — the one a player has least reason to
          // take on faith and most reason to want written down.
          for (const r of rolled.rolls) {
            logRoll(chatId, "dice", r.notation, describeRoll(r), r.total, who?.name ?? "");
            const dice = r.rolls.reduce((x, y) => x + y, 0);
            thrown.push({
              label: r.notation, total: r.total, die: dice, modifier: r.modifier,
              faces: { min: r.count, max: r.count * r.sides },
              parts: [
                { label: `${r.count}d${r.sides}`, value: dice },
                ...(r.modifier ? [{ label: r.modifier < 0 ? "penalty" : "bonus", value: r.modifier }] : []),
              ],
            });
          }
        }
        // And checks, against the sheet of whoever is playing this chat — the
        // reason a sheet is kept at all rather than described in prose.
        {
          const checked = resolveChecks(full, sheetFor(a.playerId));
          full = checked.text;
          const me = whoAmI(chat.persona_id);
          for (const ch of checked.checks) {
            logRoll(chatId, "check", `${ABILITY_NAMES[ch.ability]} check`,
                    describeCheck(ch), ch.total, me.name);
            thrown.push({
              label: `${ABILITY_NAMES[ch.ability]} check`,
              total: ch.total, die: ch.die, modifier: ch.modifier,
              faces: { min: 1, max: 20 },
              parts: [
                { label: "d20", value: ch.die },
                { label: ABILITY_NAMES[ch.ability], value: ch.modifier },
              ],
            });
          }
        }

        /*
         * And anyone the narrator introduced, and anywhere it moved everyone.
         *
         * Here rather than on the way to the screen because the point is that
         * they persist: a reply that was streamed, read and never saved should
         * still not leave a Marla behind, and a reply that *was* saved must
         * have her, or the next prompt describes a taproom with nobody in it.
         */
        // Not for words written for the player to send, or not: those are a draft, saved nowhere, and what they marked
        // would be tied to no message and outlive every swipe.
        if (getSettings().mode === "tabletop" && mode !== "impersonate") full = applyVerbs(chatId, full, a.playerId);

        // And extensions get the reply before it is saved, so what an
        // extension changes is what the chat keeps rather than a display trick
        // that disappears on reload.
        full = runServerHook(extensions, "reply:after", full,
          (where, err) => console.error(`[extension] ${where}`, err ?? ""));

        const ms = Date.now() - t0;
        // Not every provider reports usage; a rough estimate beats a blank.
        if (!tokens) tokens = Math.round((full.length + think.length) / 4);
        const wait = firstAt ? firstAt - t0 : 0;
        const stats = { tokens, ms, wait, read };

        if (mode === "impersonate") {
          send({ done: true, impersonated: full, ...stats });
        } else if (mode === "continue" && continuingId) {
          // A SillyTavern preset joins the continuation with its own postfix (D-0053); Hearth's own adds nothing.
          const joined = (a.continueFrom ?? a.prefill ?? "") + (a.continueJoin ?? "") + full;
          db.query("UPDATE messages SET content = ?, ms = ?, tokens = ? WHERE id = ?")
            .run(joined, ms, tokens, continuingId);
          keepStVars(a, continuingId);
          savedId = continuingId;
          tieNarration(chatId, continuingId, t0);
          send({ done: true, id: continuingId, text: joined, thrown, ...stats });
        } else if (mode === "swipe" && swipeTarget) {
          const list = swipesOf(swipeTarget);
          if (!list.length) list.push(swipeTarget.content);
          list.push(full);
          db.query(
            "UPDATE messages SET content = ?, swipes = ?, swipe_index = ?, reasoning = ?, tokens = ?, ms = ?, wait_ms = ?, read_tokens = ? WHERE id = ?",
          ).run(full, JSON.stringify(list), list.length - 1, think, tokens, ms, wait, read, swipeTarget.id);
          savedId = swipeTarget.id;
          keepStVars(a, swipeTarget.id);
          // What the Steward made of the reply this one replaced no longer happened.
          forgetSteward([swipeTarget.id], true, true, { from: swipeTarget.swipe_index ?? 0 });
          tieNarration(chatId, swipeTarget.id, t0);
          openingTime(chatId, swipeTarget.id, full);
          send({ done: true, id: swipeTarget.id, text: full, swipes: list.length, index: list.length - 1, thrown, ...stats });
        } else {
          const id = uid();
          db.query(
            `INSERT INTO messages (id, chat_id, role, name, content, created_at, swipes, swipe_index, reasoning, tokens, ms, wait_ms, read_tokens, character_id)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          ).run(id, chatId, "assistant", who.name, full, now(), JSON.stringify([full]), 0,
                think, tokens, ms, wait, read, who.id ?? null);
          savedId = id;
          keepStVars(a, id);
          tieNarration(chatId, id, t0);
          openingTime(chatId, id, full);
          send({ done: true, id, text: full, swipes: 1, index: 0, name: who.name, avatar: who.avatar ?? "", character_id: who.id ?? null, thrown, ...stats });
        }
      } finally {
        clearInterval(beat);
        if (running.get(chatId) === ac) running.delete(chatId);
        if (open) {
          open = false;
          try { controller.close(); } catch {}
        }
        // The chat may now have enough new material to be worth a note. Not
        // awaited and never allowed to throw: a failed note is a missing note,
        // not a broken reply.
        if (!failed && !ac.signal.aborted) takeNote(chatId).catch(() => {});
        // And the Steward, on the same terms: a failed reading is a gap in the
        // records, never a broken reply.
        if (!failed && !ac.signal.aborted) stewardTurn(chatId).catch(() => {});
        // The threat this reply was handed has had its reply; it was a scene to start, not a standing order. Only that
        // one — any other waits its turn — and marked with the reply that played it, so a swipe gives it back.
        // A draft written for the player (impersonate) is saved nowhere: it plays no threat and brings in no news.
        const replied = !failed && !ac.signal.aborted && !!savedId;
        if (replied) {
          const played = threatToPlay(chronicleOf(chatId), t0);
          if (played) db.query("UPDATE chronicle SET undone_at = ?, data = ? WHERE id = ?")
            .run(now(), JSON.stringify({ ...dataOf(played), played_by: savedId }), played.id);
        }
        // News that was due: did this reply bring it in? If not, it is offered again — a few times, then dropped.
        if (replied) { try { noteIgnored(chatId, savedId); settleNews(chatId, full, savedId, assembledAt); } catch (e) { console.error("[news]", e); } }
        // And the Offstage, when a day has turned: what the people nobody is watching do.
        if (!failed && !ac.signal.aborted) offstageTurn(chatId).catch(() => {});
      }
    },
    // Same reasoning as the dropped connection above: the reader going away
    // is not a decision to stop, so the reply is finished and saved.
    cancel() {},
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    },
  });
});

/**
 * A message's alternates, as a list of strings, whatever is stored: a reply imported from elsewhere, or a row
 * half-written when the app was killed, must never make saving the next swipe throw — that loses the reply.
 */
function swipesOf(m: { swipes?: unknown } | null | undefined): string[] {
  try {
    const v = typeof m?.swipes === "string" ? JSON.parse(m.swipes || "[]") : m?.swipes;
    return Array.isArray(v) ? v.map((x) => String(x ?? "")) : [];
  } catch { return []; }
}

api.post("/messages/:id/swipe", async (c) => {
  const { index } = await c.req.json();
  const m = db.query("SELECT * FROM messages WHERE id = ?").get(c.req.param("id")) as any;
  if (!m) return c.json({ error: "Message not found." }, 404);
  const list = swipesOf(m);
  if (!list[index]) return c.json({ error: "No such alternate." }, 400);
  // Back to a take already read: its world is put back as it was, with nothing read again.
  const back = index !== m.swipe_index && takeParked(m.id, index);
  if (index !== m.swipe_index) forgetSteward([m.id], !back, true, { from: m.swipe_index });
  db.query("UPDATE messages SET content = ?, swipe_index = ? WHERE id = ?")
    .run(list[index], index, m.id);
  if (back) { unparkTake(m.id, index); placeReturned(m.chat_id, m.id); worldChanged(m.chat_id); }
  if (index !== m.swipe_index) bringNotesBack(m.id, index);
  // The take chosen opens on its own time — "Two days later" — read as a new reply's is.
  if (index !== m.swipe_index && m.role === "assistant") openingTime(m.chat_id, m.id, String(list[index] ?? ""));
  return c.json({ ok: true, content: list[index] });
});

/**
 * A standalone SillyTavern settings.json. Personas live under power_user in
 * recent versions and at the top level in older ones; descriptions are either
 * plain strings or { description, position } objects. Avatars are separate
 * files in ST, so faces have to be attached afterwards.
 */
api.post("/import/settings", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return c.json({ error: "No file received." }, 400);

  let json: any;
  try {
    json = JSON.parse(await file.text());
  } catch {
    return c.json({ error: "That is not readable JSON." }, 400);
  }
  if (!json || typeof json !== "object" || Array.isArray(json)) return c.json({ error: "That isn't a SillyTavern settings file." }, 400);

  const pu = json.power_user ?? {};
  const names: Record<string, string> = pu.personas ?? json.personas ?? {};
  const descs: Record<string, any> = pu.persona_descriptions ?? json.persona_descriptions ?? {};
  const activeAvatar: string = json.user_avatar ?? "";

  // Only live personas count as duplicates. A soft-deleted row is in the bin,
  // not in the app: matching against it silently skipped every persona on a
  // re-import after a delete, and reported them as "already here".
  const existing = new Set(
    (db.query("SELECT name FROM personas WHERE deleted_at IS NULL").all() as any[])
      .map((r) => r.name.toLowerCase()),
  );

  const personas: string[] = [];
  const skipped: string[] = [];
  let activeId: string | null = null;

  for (const [avatarKey, rawName] of Object.entries(names)) {
    if (typeof rawName !== "string" || !rawName.trim()) continue;
    const name = rawName.trim();
    const d = descs[avatarKey];
    const description = typeof d === "string" ? d : d?.description ?? "";

    // ST allows several avatars to share a name; keep the described one.
    const key = name.toLowerCase();
    if (existing.has(key)) {
      if (description) {
        db.query("UPDATE personas SET description = ? WHERE lower(name) = ? AND description = '' AND deleted_at IS NULL")
          .run(description, key);
      }
      skipped.push(name);
      if (avatarKey === activeAvatar) {
        const row = db.query("SELECT id FROM personas WHERE lower(name) = ? AND deleted_at IS NULL LIMIT 1").get(key) as any;
        if (row) activeId = row.id;
      }
      continue;
    }

    const id = uid();
    db.query("INSERT INTO personas (id, name, description, avatar, is_active, created_at) VALUES (?,?,?,?,?,?)")
      .run(id, name, description, null, 0, now());
    existing.add(key);
    personas.push(name);
    if (avatarKey === activeAvatar) activeId = id;
  }

  if (activeId) {
    db.query("UPDATE personas SET is_active = 0").run();
    db.query("UPDATE personas SET is_active = 1 WHERE id = ?").run(activeId);
  } else if (!(db.query("SELECT id FROM personas WHERE is_active = 1 AND deleted_at IS NULL LIMIT 1").get() as any)) {
    const first = db.query("SELECT id FROM personas WHERE deleted_at IS NULL LIMIT 1").get() as any;
    if (first) db.query("UPDATE personas SET is_active = 1 WHERE id = ?").run(first.id);
  }

  // The live sampler values double as a preset.
  let preset: string | null = null;
  const oai = json.oai_settings;
  if (oai && typeof oai === "object") {
    const { name, data } = fromSillyTavern(oai);
    const label = oai.preset_settings_openai || name;
    if (Object.keys(data).length) {
      const pid = uid();
      db.query("INSERT INTO presets (id, name, data, is_active, created_at) VALUES (?,?,?,?,?)")
        .run(pid, label, JSON.stringify(data), 0, now());
      importScriptsFrom(oai, label, pid);
      preset = label;
    }
  }

  return c.json({
    personas,
    skipped,
    preset,
    active: activeId ? json.username ?? null : null,
    note: "Persona pictures are separate files in SillyTavern. Set faces from the You tab.",
  });
});

api.put("/messages/:id", async (c) => {
  if (editsLocked()) return c.json(LOCKED, 403);
  const { content } = await c.req.json();
  // Checked before anything is taken back: an edit that cannot be saved changes nothing.
  if (typeof content !== "string") return c.json({ error: "An edit needs the new words." }, 400);
  const m = db.query("SELECT chat_id, role, content, swipes, swipe_index FROM messages WHERE id = ?").get(c.req.param("id")) as any;
  if (!m) return c.json({ error: "Message not found." }, 404);
  // An edit is the same take in the author's own words, not another take: that is what a swipe is for. So what
  // happened stays — the threat the reply played is not handed to the next to play again, the day it set off is not
  // decided over with other dice, a death said yes to is not asked about again — and only what the new words no
  // longer say goes. Before, any edit counted as a new take, and a typo fixed did all of that.
  const id = c.req.param("id");
  const was = String(m?.content ?? ""), is = String(content ?? "");
  const settled = m?.role === "assistant" ? newsSettledBy(id) : [];
  // The Steward's reading of the words is taken back, and read again from the new ones.
  forgetSteward([id], true, false);
  // People stay through an edit (R6: a corrected typo must not unmake anyone); the Steward's re-read adds whoever is new.
  // The words changed: a reading of the old ones still under way is not kept, and who is here is read again.
  if (m) { changedAt.set(id, ++storyChanges); worldChanged(m.chat_id); }
  if (m) {
    const before: Passage[] = [{ id, who: "", text: was }], after: Passage[] = [{ id, who: "", text: is }];
    const marks = (t: string) => (t.match(/\[\[[^\]]*\]\]/g) ?? []).join("\n");
    const opening = openingClause(was);
    for (const e of liveEntries(chronicleOf(m.chat_id))) {
      if (e.message_id !== id || e.source !== "narrator") continue;
      // What was quoted from the old words and is not in the new: "Eddard Stark was dead" made "was alive" — gone,
      // with what followed it. Only the story's own quotes: a death's follow-ups say "has died" in their own words.
      if (e.evidence) { if (findEvidence(e.evidence, before) && !findEvidence(e.evidence, after)) undoEntry(e.id, now()); continue; }
      // The time it opens on, when that is what changed: read again below.
      if (e.kind === "time" && opening && e.title === opening) { if (openingClause(is) !== opening) undoEntry(e.id, now()); continue; }
      // What the narrator marked ([[passed: 2 days]], [[event: …]]), when the marks changed: it goes with them, as
      // it always has. A mark is not run again — a rest would heal twice.
      if (marks(was) !== marks(is)) undoEntry(e.id, now());
    }
  }
  // News it brought in, or let go by, read again from the new words.
  editedNews(id, settled, is);
  // The take on screen is the one changed: kept in its place among the swipes too, or moving away from it and back
  // would bring the old words back — and the Story World, which read the new ones, would disagree with the story.
  let swipes = m?.swipes ?? null;
  try {
    const list = JSON.parse(swipes || "null");
    if (Array.isArray(list) && Number.isInteger(m.swipe_index) && m.swipe_index >= 0 && m.swipe_index < list.length) {
      list[m.swipe_index] = content;
      swipes = JSON.stringify(list);
    }
  } catch {}
  db.query("UPDATE messages SET content = ?, swipes = ? WHERE id = ?").run(content, swipes, c.req.param("id"));
  // The time it opens on was taken back with the old words; read again from the new ones, as a new reply's is.
  if (m?.role === "assistant" || m?.role === "user") openingTime(m.chat_id, c.req.param("id"), String(content ?? ""));
  if (m?.role === "user") rereadOpening(m.chat_id, replyAfter(c.req.param("id")));
  return c.json({ ok: true });
});

// ---- avatar packs ---------------------------------------------------------
/**
 * The drawn art the face-maker is built out of.
 *
 * A pack is a manifest and a folder of transparent pictures, all drawn to the
 * same landmarks. It is the only part of the avatar feature the server touches:
 * a made avatar is an ordinary PNG uploaded through the ordinary avatar
 * endpoint, with its recipe written into the file in the browser. See
 * src/avatar.ts for why it is arranged that way.
 *
 * Arrives either as a zip or as loose files, because "export a folder" and
 * "zip a folder" are both things people do, and refusing one of them means
 * explaining which. Loose files carry their relative paths in a parallel field,
 * since a browser does not send them with the file itself.
 */
const PACKS = join(UPLOADS, "avatarpacks");

/** Big enough for a generous pack, small enough that a mistake is not fatal. */
const PACK_MAX_BYTES = 48 * 1024 * 1024;
const PACK_MAX_FILES = 600;

function packList() {
  if (!existsSync(PACKS)) return [];
  const out: any[] = [];
  for (const id of readdirSync(PACKS)) {
    try {
      const raw = JSON.parse(readFileSync(join(PACKS, id, "manifest.json"), "utf8"));
      const { pack } = readPackManifest(raw, id);
      out.push({
        id,
        name: pack.name,
        author: pack.author,
        parts: pack.parts.map((p) => ({
          layer: p.layer,
          id: p.id,
          name: p.name,
          tint: p.tint,
          url: `/uploads/avatarpacks/${id}/${p.file}`,
        })),
      });
    } catch { /* a folder without a readable manifest is not a pack */ }
  }
  return out;
}

api.get("/avatar/packs", (c) => c.json(packList()));

api.post("/avatar/packs", async (c) => {
  const form = await c.req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (!files.length) return c.json({ error: "Nothing arrived." }, 400);

  let paths: string[] = [];
  try { paths = JSON.parse(String(form.get("paths") ?? "[]")); } catch { paths = []; }

  /* Everything, flattened to path -> bytes, whether it came zipped or loose. */
  const entries = new Map<string, Uint8Array>();
  let total = 0;
  const take = (name: string, bytes: Uint8Array) => {
    total += bytes.length;
    if (entries.size >= PACK_MAX_FILES || total > PACK_MAX_BYTES) return false;
    entries.set(String(name).split("\\").join("/").replace(/^\.?\//, ""), bytes);
    return true;
  };

  for (const [i, f] of files.entries()) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (/\.zip$/i.test(f.name)) {
      const { unzipSync } = await import("fflate");
      let unzipped: Record<string, Uint8Array>;
      try { unzipped = unzipSync(bytes); }
      catch { return c.json({ error: "That zip could not be opened." }, 400); }
      for (const [name, data] of Object.entries(unzipped)) {
        if (name.endsWith("/")) continue;
        if (!take(name, data)) return c.json({ error: "That pack is too large." }, 400);
      }
    } else if (!take(paths[i] || f.name, bytes)) {
      return c.json({ error: "That pack is too large." }, 400);
    }
  }

  /*
   * The manifest can be at the root or one folder down, because zipping a
   * folder puts everything under its name and telling somebody their zip has
   * one directory too many is a worse experience than looking one level in.
   */
  const manifestAt = [...entries.keys()]
    .filter((k) => k.split("/").pop() === "manifest.json")
    .sort((a, b) => a.split("/").length - b.split("/").length)[0];
  if (!manifestAt) return c.json({ error: "No manifest.json in that." }, 400);
  const root = manifestAt.slice(0, manifestAt.length - "manifest.json".length);

  let raw: any;
  try { raw = JSON.parse(new TextDecoder().decode(entries.get(manifestAt)!)); }
  catch { return c.json({ error: "That manifest.json is not readable JSON." }, 400); }

  const { pack, skipped } = readPackManifest(raw, "Pack");
  if (!packIsUsable(pack)) {
    return c.json({ error: "Nothing in that manifest described a part we could use." }, 400);
  }

  /* Every part has to actually have its picture, or the maker offers a blank. */
  const missing: string[] = [];
  const kept = pack.parts.filter((p) => {
    if (entries.has(root + p.file)) return true;
    missing.push(p.name);
    return false;
  });
  if (!kept.length) {
    return c.json({ error: "None of the pictures the manifest names were in that." }, 400);
  }

  /* A new id rather than overwriting, so installing twice never destroys the
   * copy somebody is already using. */
  let id = pack.id;
  for (let n = 2; existsSync(join(PACKS, id)); n++) id = `${pack.id}-${n}`;

  for (const p of kept) {
    const dest = join(PACKS, id, p.file);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, entries.get(root + p.file)!);
  }
  mkdirSync(join(PACKS, id), { recursive: true });
  writeFileSync(join(PACKS, id, "manifest.json"),
    JSON.stringify({ ...pack, id, parts: kept }, null, 2));

  return c.json({
    id,
    name: pack.name,
    added: kept.length,
    skipped: [...skipped, ...missing],
  });
});

api.delete("/avatar/packs/:id", (c) => {
  const id = slugId(c.req.param("id"));
  const dir = join(PACKS, id);
  if (!id || !existsSync(dir)) return c.json({ error: "No such pack." }, 404);
  const label = (() => { try { return String(JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")).name || id); } catch { return id; } })();
  const bin = binFile("pack", id, label);
  return c.json({ ok: true, ...(bin ? { undo: { table: "binned_files", ids: [bin] } } : {}) });
});

// ---- music ----------------------------------------------------------------

// Under uploads, so a full backup carries the music and a restore brings it back, as it does the pictures.
const MUSIC = join(UPLOADS, "music");
const MUSIC_MOST = 150 * 1024 * 1024;

/** Every track, by title. */
api.get("/music", (c) =>
  c.json(db.query("SELECT id, title, type, size, created_at FROM tracks WHERE deleted_at IS NULL ORDER BY title COLLATE NOCASE").all()));

/** Files brought in, one or many: each kept, named after its file. What is not audio is said, and left out. */
api.post("/music", async (c) => {
  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: "No files received." }, 400);
  mkdirSync(MUSIC, { recursive: true });
  const added: any[] = [], skipped: string[] = [];
  for (const f of form.getAll("files")) {
    if (!(f instanceof File)) continue;
    const kind = audioKind(f.name);
    if (!kind) { skipped.push(`${f.name} (not a sound file Hearth can play)`); continue; }
    if (f.size > MUSIC_MOST) { skipped.push(`${f.name} (over ${MUSIC_MOST / 1024 / 1024} MB)`); continue; }
    const id = uid();
    const file = `${id}.${kind.ext}`;
    writeFileSync(join(MUSIC, file), new Uint8Array(await f.arrayBuffer()));
    const row = { id, title: titleOf(f.name), file, type: kind.type, size: f.size, created_at: now() };
    db.query("INSERT INTO tracks (id, title, file, type, size, created_at) VALUES (?,?,?,?,?,?)")
      .run(row.id, row.title, row.file, row.type, row.size, row.created_at);
    added.push({ id, title: row.title, type: row.type, size: row.size, created_at: row.created_at });
  }
  return c.json({ added, skipped });
});

api.put("/music/:id", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const title = text(b.title).replace(/\s+/g, " ").trim().slice(0, 120);
  if (!title) return c.json({ error: "A track needs a title." }, 400);
  const r = db.query("UPDATE tracks SET title = ? WHERE id = ?").run(title, c.req.param("id"));
  return r.changes ? c.json({ ok: true }) : c.json({ error: "No such track." }, 404);
});

/** Gone for good, file and all, and out of every chat's playlist. */
api.delete("/music/:id", (c) => {
  const id = c.req.param("id");
  if (!db.query("SELECT 1 FROM tracks WHERE id = ? AND deleted_at IS NULL").get(id)) return c.json({ error: "No such track." }, 404);
  // To the bin (I-D15): the file stays until the bin is emptied, and the playlists keep their place for it.
  return softDelete("tracks", [id]);
});

/** The sound itself: the whole file, or the part a player asks for. */
api.get("/music/:id/play", (c) => {
  const row = db.query("SELECT file, type FROM tracks WHERE id = ? AND deleted_at IS NULL").get(c.req.param("id")) as any;
  return streamTrack(c, row);
});

/** A track's bytes, whole or the range asked for. Shared by the host's player and a guest's (tableMedia). */
function streamTrack(c: any, row: any): Response {
  const path = row ? join(MUSIC, row.file) : "";
  let size = 0;
  try { size = row ? statSync(path).size : 0; } catch {}
  if (!row || !size) return c.json({ error: "That track is not here any more." }, 404);
  const want = rangeOf(c.req.header("range"), size);
  const head = { "content-type": row.type, "accept-ranges": "bytes", "cache-control": "no-store" };
  if (want === "bad") return new Response(null, { status: 416, headers: { ...head, "content-range": `bytes */${size}` } });
  const { start, end } = want ?? { start: 0, end: size - 1 };
  const bytes = new Uint8Array(end - start + 1);
  const fd = openSync(path, "r");
  try { readSync(fd, bytes, 0, bytes.length, start); } finally { closeSync(fd); }
  return new Response(bytes as unknown as BodyInit, {
    status: want ? 206 : 200,
    headers: { ...head, "content-length": String(bytes.length), ...(want ? { "content-range": `bytes ${start}-${end}/${size}` } : {}) },
  });
}

/** A chat's playlist: which of your tracks play under it, and whether shuffled. Tracks that are not yours are left out. */
api.put("/chats/:id/music", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const p = playlistOf(b);
  // A binned track stays in the playlist: put back, it plays there again. The page plays only those it can list.
  const known = new Set((db.query("SELECT id FROM tracks").all() as any[]).map((t) => t.id));
  const kept = { tracks: p.tracks.filter((t) => known.has(t)), shuffle: p.shuffle };
  const r = db.query("UPDATE chats SET music = ? WHERE id = ?").run(JSON.stringify(kept), c.req.param("id"));
  if (r.changes) mediaChanged(c.req.param("id"));
  return r.changes ? c.json(kept) : c.json({ error: "No such chat." }, 404);
});

// ---- wallpapers -----------------------------------------------------------

api.post("/wallpaper", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return c.json({ error: "No image received." }, 400);
  const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase().slice(0, 5);
  const name = `${uid()}.${ext}`;
  await writeFile(join(WALLS, name), await file.arrayBuffer());
  return c.json({ url: `/uploads/wallpapers/${name}` });
});

api.delete("/wallpaper", async (c) => {
  const { url } = await c.req.json();
  const name = String(url ?? "").split("/").pop() ?? "";
  if (!safeName(name)) return c.json({ error: "Bad path." }, 400);
  const bin = binFile("wallpaper", name, name);
  if (getSettings().wallpaper === url) setSettings({ wallpaper: "" });
  return c.json({ ok: true, ...(bin ? { undo: { table: "binned_files", ids: [bin] } } : {}) });
});

/**
 * Several at once. Wallpapers arrive in bulk from a SillyTavern import, and
 * clearing them one confirm at a time is the same chore the other lists had.
 */
api.post("/wallpapers/delete", async (c) => {
  const { urls } = await c.req.json().catch(() => ({ urls: [] }));
  const list: string[] = Array.isArray(urls) ? urls.filter((u) => typeof u === "string") : [];
  if (!list.length) return c.json({ error: "Nothing to delete." }, 400);
  const active = getSettings().wallpaper;
  const binned: string[] = [];
  for (const url of list) {
    const name = String(url).split("/").pop() ?? "";
    // A name that could climb out of the wallpapers folder is not a wallpaper.
    if (!safeName(name)) continue;
    const bin = binFile("wallpaper", name, name);
    if (bin) binned.push(bin);
    if (active === url) setSettings({ wallpaper: "" });
  }
  return c.json({ deleted: binned.length, ...(binned.length ? { undo: { table: "binned_files", ids: binned } } : {}) });
});

api.get("/wallpapers", async () => {
  const { readdirSync } = await import("node:fs");
  let files: string[] = [];
  try {
    files = readdirSync(WALLS).filter((f) => /\.(png|jpe?g|webp|gif|avif)$/i.test(f));
  } catch {}
  return Response.json(files.map((f) => `/uploads/wallpapers/${f}`));
});


// ---- imports --------------------------------------------------------------

/**
 * A card can carry its own lorebook (`character_book`). Brought in as a book of the library's own, bound to the
 * character, the way the SillyTavern folder import always did — the single-card import kept it only inside
 * `raw_card`, where nothing reads it. Returns whether a book was made.
 */
function bringInCardBook(characterId: string, characterName: string, book: any): boolean {
  const entries = book ? normaliseBook(book) : [];
  if (!entries.length) return false;
  const bookId = uid();
  db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES (?,?,?,?)")
    .run(bookId, String(book?.name ?? "").trim() || `${characterName}'s lore`, JSON.stringify(entries), now());
  db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES (?,?,?,?)")
    .run(uid(), bookId, "character", characterId);
  db.query("UPDATE characters SET card_book_at = ? WHERE id = ?").run(now(), characterId);
  return true;
}

/**
 * Whether this character's card book has come in. Marked since level 4; before that, any character-scope link is the
 * only record (the folder import always brought books in). Once in, what becomes of the book is the user's: unbound
 * or deleted, it is neither offered again nor exported in its original form.
 */
function cardBookIn(row: any): boolean {
  if (row?.card_book_at) return true;
  return !!db.query("SELECT 1 FROM lorebook_links WHERE scope = 'character' AND target_id = ? LIMIT 1").get(row.id);
}

/** The book a card arrived with, if it has one that was never brought in. */
function cardBookWaiting(row: any): { name: string; entries: number } | null {
  let raw: any = null;
  try { raw = JSON.parse(row?.raw_card || "null"); } catch {}
  const book = (raw?.data ?? raw)?.character_book;
  const n = book ? normaliseBook(book).length : 0;
  if (!n) return null;
  if (cardBookIn(row)) return null;
  return { name: String(book?.name ?? "").trim() || `${row.name}'s lore`, entries: n };
}

/** Character cards: PNG (V1/V2/V3) or JSON. The PNG itself becomes the avatar. */
api.post("/import/characters", async (c) => {
  const form = await c.req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  if (!files.length) return c.json({ error: "No files received." }, 400);

  const imported: string[] = [];
  const failed: { name: string; reason: string }[] = [];

  for (const file of files) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const card = readCard(bytes, file.name);

      let avatar: string | null = null;
      if (!/\.json$/i.test(file.name)) {
        const name = `${uid()}.png`;
        await writeFile(join(UPLOADS, name), bytes);
        avatar = `/uploads/${name}`;
      }

      const id = uid();
      db.query(
        `INSERT INTO characters
         (id, name, description, personality, scenario, first_message, avatar, created_at,
          mes_example, system_prompt, post_history, alternate_greetings, tags, creator, raw_card,
          world)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(
        id, card.name, card.description, card.personality, card.scenario,
        card.first_message, avatar, now(),
        card.mes_example, card.system_prompt, card.post_history,
        JSON.stringify(card.alternate_greetings), JSON.stringify(card.tags),
        card.creator, JSON.stringify(card.raw),
        // A card brought in at the table belongs to the table.
        currentWorld(),
      );
      bringInCardBook(id, card.name, card.character_book);
      imported.push(card.name);
    } catch (e: any) {
      failed.push({ name: file.name, reason: e?.message ?? "Could not read that file." });
    }
  }
  return c.json({ imported, failed });
});

/** Recent characters for the splash page, each with their latest chat. */
/**
 * Search across every message you have ever written or been sent.
 *
 * There is a lot in a library like this and no way at all to get back to a
 * scene you half remember. SQLite does the whole thing with a LIKE and an
 * index it already has on chat_id, and at this size that is instant — a
 * full-text index would be faster and is not worth the migration until
 * somebody notices.
 *
 * Filtered by world like every other list, since a search that returns a
 * story chat while you are sitting at the table is the same intrusion the
 * separate libraries exist to prevent.
 */
api.get("/search", (c) => {
  const q = String(c.req.query("q") ?? "").trim();
  if (q.length < 2) return c.json([]);
  // LIKE's own wildcards are not the user's to type by accident.
  const needle = `%${q.replace(/[\\%_]/g, (ch) => "\\" + ch)}%`;
  const rows = db.query(
    `SELECT messages.id, messages.chat_id, messages.role, messages.content, messages.created_at,
            chats.title, characters.name AS character_name, characters.avatar
       FROM messages
       JOIN chats ON chats.id = messages.chat_id
       JOIN characters ON characters.id = chats.character_id
      WHERE messages.content LIKE ? ESCAPE '\\'
        AND chats.deleted_at IS NULL AND characters.deleted_at IS NULL
        AND ${worldWhere()}
      ORDER BY messages.created_at DESC
      LIMIT 40`,
  ).all(needle) as any[];

  /*
   * A snippet centred on the hit, so the result says why it matched.
   *
   * Flattened first. A reply is prose with paragraphs, XML blocks and markdown
   * in it, and a hundred and sixty raw characters of that is three ragged
   * lines in a list built for one.
   */
  const at = (text: string) => {
    const flat = String(text ?? "")
      .replace(/<[^>]{1,80}>/g, " ")
      .replace(/[*_`#]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const i = flat.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return flat.slice(0, 120);
    const from = Math.max(0, i - 40);
    return (from ? "…" : "") + flat.slice(from, from + 130).trim() + "…";
  };
  return c.json(rows.map((r) => ({
    id: r.id, chat_id: r.chat_id, role: r.role, created_at: r.created_at,
    title: r.title, character_name: r.character_name, avatar: r.avatar,
    snippet: at(String(r.content ?? "")),
  })));
});

api.get("/recent", (c) =>
  c.json(
    db
      .query(
        `SELECT characters.id, characters.name, characters.avatar, characters.description,
                (SELECT id FROM chats WHERE chats.character_id = characters.id AND deleted_at IS NULL
                  ORDER BY updated_at DESC LIMIT 1) AS last_chat,
                (SELECT MAX(updated_at) FROM chats WHERE chats.character_id = characters.id) AS last_seen
         FROM characters WHERE deleted_at IS NULL AND ${worldWhere()}
         ORDER BY last_seen IS NULL, last_seen DESC, characters.created_at DESC
         LIMIT 24`,
      )
      .all(),
  ),
);


api.get("/models", async (c) => {
  const s = getSettings();
  const provider = c.req.query("provider") ?? s.provider;
  try {
    return c.json({ models: await listModels(provider, s[`key_${provider}`] ?? "",
      { base: s.custom_base, format: s.custom_format }) });
  } catch (e: any) {
    return c.json({ error: e?.message ?? "Could not list models." }, 400);
  }
});


api.post("/characters/delete", async (c) => {
  const { ids } = await c.req.json();
  if (!Array.isArray(ids) || !ids.length) return c.json({ error: "Nothing selected." }, 400);
  const res = softDelete("characters", ids);
  return res;
});

api.post("/personas/delete", async (c) => {
  const { ids } = await c.req.json();
  if (!Array.isArray(ids) || !ids.length) return c.json({ error: "Nothing selected." }, 400);
  const res = softDelete("personas", ids);
  ensureActivePersona();
  return res;
});

api.post("/chats/delete", async (c) => {
  const { ids } = await c.req.json();
  if (!Array.isArray(ids) || !ids.length) return c.json({ error: "Nothing selected." }, 400);
  const res = softDelete("chats", ids);
  return res;
});

/** Chats grouped under the character they belong to. */
api.get("/cast", (c) => {
  // One character by id, whichever room it belongs to: the chat list of the chat you have open. Filtered by the
  // room, a story chat left open after switching to the table listed "No chats yet" for its own character, and
  // read as every chat gone.
  const only = c.req.query("character");
  const cast = (only
    ? db.query("SELECT id, name, avatar, description, world FROM characters WHERE id = ? AND deleted_at IS NULL").all(only)
    : db.query(
      `SELECT id, name, avatar, description, world FROM characters
       WHERE deleted_at IS NULL AND ${worldWhere()} ORDER BY name COLLATE NOCASE`,
    ).all()) as any[];
  const chats = db
    .query(`SELECT id, character_id, title, updated_at,
                   (SELECT COUNT(*) FROM messages WHERE messages.chat_id = chats.id) AS turns,
                   (SELECT substr(content, 1, 140) FROM messages
                     WHERE messages.chat_id = chats.id
                     ORDER BY created_at DESC, rowid DESC LIMIT 1) AS last_message,
                   (SELECT role FROM messages WHERE messages.chat_id = chats.id
                     ORDER BY created_at DESC, rowid DESC LIMIT 1) AS last_role,
                   parent_chat_id
            FROM chats WHERE deleted_at IS NULL ORDER BY updated_at DESC`)
    .all() as any[];
  // A group chat counts for every member as well as its own character (I-R1): someone only ever in groups has chats.
  const members = new Map<string, Set<string>>();
  for (const m of db.query("SELECT chat_id, character_id FROM chat_members").all() as any[]) {
    if (!members.has(m.character_id)) members.set(m.character_id, new Set());
    members.get(m.character_id)!.add(m.chat_id);
  }
  return c.json(
    cast.map((ch) => ({ ...ch, chats: chats.filter((x) => x.character_id === ch.id || members.get(ch.id)?.has(x.id))
      .map((x) => x.character_id === ch.id ? x : { ...x, member: true }) })),
  );
});

/** Copies a chat up to and including a message, leaving the original intact. */
api.post("/messages/:id/branch", (c) => {
  const m = db.query("SELECT * FROM messages WHERE id = ?").get(c.req.param("id")) as any;
  if (!m) return c.json({ error: "Message not found." }, 404);
  const src = db.query("SELECT * FROM chats WHERE id = ?").get(m.chat_id) as any;

  const newId = uid();
  const t = now();
  /*
   * Everything about the chat comes across, the way carrying on already did.
   *
   * This listed a handful of columns and left the rest behind — who is in the
   * scene, which persona you are playing, where everyone is standing, the
   * wallpaper, the sound, the campaign — so switching to a branch quietly
   * switched all of those back to defaults: a group scene became a one-on-one
   * with whoever started it, and the player became somebody else. Branching
   * is "the same story, told again from here"; only what genuinely belongs
   * to the moment is left out.
   *
   * The fight is the exception. It describes the end of the parent, and a
   * branch from three exchanges before the wolves arrived must not open with
   * them already mid-fight.
   */
  db.query(
    `INSERT INTO chats (id, character_id, title, created_at, updated_at, parent_chat_id, branch_note,
                        author_note, note_depth, wallpaper, persona_id, is_group, auto_reply, scenario,
                        location, fight, campaign, campaign_asked, accent, ambience,
                        auto_lore_book_id, auto_lore_asked, auto_lore_at, apocrypha, calendar)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(newId, src.character_id, `${src.title} — branch`, t, t, src.id,
        (m.content ?? "").slice(0, 80), src.author_note ?? "", src.note_depth ?? 2,
        src.wallpaper ?? "", src.persona_id ?? null, src.is_group ?? 0, src.auto_reply ?? 0,
        src.scenario ?? "", src.location ?? "", "", src.campaign ?? "", src.campaign_asked ?? 0,
        src.accent ?? "", src.ambience ?? "",
        // A branch is the same story told again from a fork, so it keeps its
        // parent's record-keeping. Without this, every branch asks where to
        // file its notes all over again — and branching is exactly the moment
        // you least want to be interrupted with a question you have answered.
        // (It is then given a copy of that book to write into: ownNotesBook, below.)
        src.auto_lore_book_id ?? null, src.auto_lore_asked ?? 0, src.auto_lore_at ?? 0,
        // And its place in the plan, as a copy: from here the two go their
        // own ways through the same book.
        src.apocrypha ?? "",
        // The same calendar: the story is still counting the same days.
        src.calendar ?? "");

  // The room — every member of a group, in order — and the people the
  // narrator has introduced, who are part of the story so far.
  const members = db.query(
    "SELECT character_id, position, muted FROM chat_members WHERE chat_id = ? ORDER BY position",
  ).all(src.id) as any[];
  const addMember = db.query(
    "INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES (?,?,?,?,?)",
  );
  db.transaction(() => {
    for (const x of members) addMember.run(uid(), newId, x.character_id, x.position, x.muted ?? 0);
  })();

  /*
   * Lorebooks pinned to the chat come along too.
   *
   * They are linked by chat id, so without this a branch starts with none of
   * them — the same scene, silently missing the material that made it work.
   * The book a chat files its own notes into is one of these, so it would also
   * have been inherited in name and unreadable in practice.
   */
  const pinned = db
    .query("SELECT book_id FROM lorebook_links WHERE scope = 'chat' AND target_id = ?")
    .all(m.chat_id) as any[];
  for (const link of pinned) {
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES (?,?,?,?)")
      .run(uid(), link.book_id, "chat", newId);
  }

  const rows = db
    .query("SELECT * FROM messages WHERE chat_id = ? AND (created_at < ? OR (created_at = ? AND rowid <= (SELECT rowid FROM messages WHERE id = ?))) ORDER BY created_at, rowid")
    .all(m.chat_id, m.created_at, m.created_at, m.id) as any[];

  const ins = db.query(
    `INSERT INTO messages (id, chat_id, role, name, content, created_at, swipes, swipe_index, reasoning, tokens, ms, st_vars)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  // Which copy each message became, so the chronicle can follow them across.
  const kept = new Map<string, string>();
  db.transaction(() => {
    for (const r of rows) {
      const copy = uid();
      kept.set(r.id, copy);
      ins.run(copy, newId, r.role, r.name, r.content, r.created_at, r.swipes, r.swipe_index,
              r.reasoning ?? "", r.tokens ?? 0, r.ms ?? 0, r.st_vars ?? "");
    }
  })();

  // The people met so far — the running cast — as far as the fork: someone a later reply brought in has not been
  // met on this branch. Each keeps where they came from, tied to the copy of the message that brought them, so a
  // swipe here takes back what it brought, as there; and someone the user hid stays hidden.
  // Not those set aside with a take swiped away (parked): the branch has only the takes that were chosen.
  const npcs = (db.query("SELECT name, brief, avatar, created_at, source, message_id, seen, character_id, deleted_at FROM npcs WHERE chat_id = ? AND parked = 0")
    .all(src.id) as any[]).filter((n) => !n.message_id || kept.has(n.message_id));
  const addNpc = db.query("INSERT INTO npcs (id, chat_id, name, brief, avatar, created_at, source, message_id, seen, character_id, deleted_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
  db.transaction(() => {
    for (const n of npcs) addNpc.run(uid(), newId, n.name, n.brief, n.avatar, n.created_at, n.source ?? "narrator",
      n.message_id ? kept.get(n.message_id)! : null, n.seen ?? 1, n.character_id ?? null, n.deleted_at ?? null);
  })();

  // The story so far, exactly as far as the fork and no further.
  copyChronicle(forBranch(chronicleOf(src.id), kept, m.created_at), newId);
  // And where its keepers had got to. The Steward had read the parent as far as it had — never past the fork,
  // which is as far as this one goes — so the copied messages are not all "unread" to be read and paid for again;
  // and the Offstage's day is the day the story stands at here.
  db.query("UPDATE chats SET turn_order = ?, census = ? WHERE id = ?").run(src.turn_order ?? "", src.census ?? "{}", newId);
  db.query("UPDATE chats SET steward_at = ?, offstage_day = ? WHERE id = ?").run(
    Math.min(Number(src.steward_at) || 0, m.created_at),
    (Number(src.offstage_day) ?? -1) >= 0 ? clockOf(calendarOf(newId), chronicleOf(newId)).day : -1, newId);

  /*
   * And a notes book of its own.
   *
   * A branch used to go on writing into its parent's book, so two versions of
   * one story filed contradictory notes in the same place and each was fed
   * the other's. It now writes into a copy, named for what it is. Only for
   * branches made from here on: a branch that already shares a book is left
   * sharing it until somebody asks for it to be split (/own-notes, below).
   */
  const notes = ownNotesBook(newId);
  // The copy as the book stood at the fork. What was added after the story went on past this point — notes on
  // scenes the branch never had, a goal "come to pass" in the parent's later days — is the parent's future, not
  // the branch's. Kept: anything written before the next message after the fork existed, which is what the branch has.
  const next = (db.query("SELECT MIN(created_at) t FROM messages WHERE chat_id = ? AND created_at > ?").get(src.id, m.created_at) as any)?.t;
  if (notes && next) {
    const book = db.query("SELECT entries FROM lorebooks WHERE id = ?").get(notes) as any;
    try {
      const all = JSON.parse(book?.entries || "[]");
      if (Array.isArray(all)) {
        const kept = all.filter((e: any) => !(Number(e?.added_at) >= next));
        if (kept.length !== all.length) db.query("UPDATE lorebooks SET entries = ? WHERE id = ?").run(JSON.stringify(kept), notes);
      }
    } catch {}
  }

  return c.json({ id: newId, copied: rows.length });
});

/**
 * Summing up, and carrying on somewhere fresh.
 *
 * Every turn resends the whole conversation, so an evening that has run long
 * costs more per message than the same evening did at the start — for a
 * transcript whose early half nobody is thinking about any more. The standing
 * advice is "start a new chat sometimes", and nobody does it, because doing it
 * by hand means losing the thread.
 *
 * So this does the losing-nothing part. The recap goes into the memory book as
 * an entry that is always in the prompt, the new chat opens on the last thing
 * that was actually said, and everything that made the old chat what it was —
 * the cast, the books, the notes, the scene, the persona, the campaign — comes
 * across with it. It is filed as a child of the old chat, so the story still
 * reads as one story in the fork view.
 *
 * Nothing is deleted. The old chat is left exactly as it was, which is the
 * only thing that makes this safe to press.
 */
api.post("/chats/:id/carry-on", async (c) => {
  const src = db.query("SELECT * FROM chats WHERE id = ? AND deleted_at IS NULL")
    .get(c.req.param("id")) as any;
  if (!src) return c.json({ error: "Chat not found." }, 404);
  const char = db.query("SELECT * FROM characters WHERE id = ?").get(src.character_id) as any;
  if (!char) return c.json({ error: "That character no longer exists." }, 404);

  const all = db.query(
    "SELECT * FROM messages WHERE chat_id = ? ORDER BY created_at, rowid",
  ).all(src.id) as any[];
  if (all.length < 2) return c.json({ error: "There is not enough here to sum up yet." }, 400);

  const s = getSettings();
  const size = Number(s.summary_size) || 300;
  const picked = recentFor(all, tailBudget(size));

  /*
   * Written before anything is created.
   *
   * A half-made chat with no recap in it is worse than no chat at all — you
   * would have to notice it had failed, and the failure looks exactly like a
   * successful carry-on until you read it. So the model is asked first, and a
   * refusal leaves the library untouched.
   */
  let said = "";
  try {
    for await (const chunk of generate({
      ...connectionFrom(s),
      model: s.model,
      system: CARRY_SYSTEM,
      messages: [{ role: "user", content: carryPrompt(picked, char.name, size) }],
      sampling: {
        // Low, because this reports rather than embroiders — a recap that
        // invents a detail puts it in the prompt of every turn that follows.
        temperature: 0.3, topP: 1, minP: 0,
        /*
         * Room to overshoot, because they do — asked for three hundred tokens
         * a model will happily write seven. There is still a ceiling, since a
         * length slider that can be ignored is not a setting, and `endWhole`
         * tidies the sentence it lands in the middle of.
         */
        maxTokens: Math.min(4000, Math.max(300, Math.round(size * 3.5 + 120))),
        repetitionPenalty: 1, frequencyPenalty: 0, presencePenalty: 0,
        stream: false, reasoningEffort: "off",
      },
    })) {
      if (chunk.kind === "text") said += chunk.text;
      if (said.length > 20000) break;
    }
  } catch (err: any) {
    return c.json({ error: err?.message || "The summary could not be written." }, 502);
  }

  const summary = cleanSummary(said);
  if (!summary) return c.json({ error: "The summary came back empty." }, 502);

  const newId = uid();
  const t = now();
  db.query(
    `INSERT INTO chats (id, character_id, title, created_at, updated_at, parent_chat_id, branch_note,
                        author_note, note_depth, wallpaper, persona_id, is_group, auto_reply, scenario,
                        location, fight, campaign, campaign_asked, accent, ambience,
                        auto_lore_book_id, auto_lore_asked, auto_lore_at, apocrypha, calendar)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    newId, src.character_id, carriedTitle(src.title || char.name), t, t, src.id,
    "Summed up and carried on",
    src.author_note ?? "", src.note_depth ?? 2, src.wallpaper ?? "", src.persona_id ?? null,
    src.is_group ?? 0, src.auto_reply ?? 0, src.scenario ?? "",
    src.location ?? "", src.fight ?? "", src.campaign ?? "", src.campaign_asked ?? 0,
    src.accent ?? "", src.ambience ?? "",
    src.auto_lore_book_id ?? null, src.auto_lore_asked ?? 0,
    // The note-taker starts fresh here rather than inheriting a mark from a
    // transcript this chat does not have: with the old timestamp every message
    // in the new chat would read as already covered.
    0,
    // Still in the same scene of the same plan: carrying on is not starting over.
    src.apocrypha ?? "",
    src.calendar ?? "",
  );

  /*
   * The room, not just the founder.
   *
   * `character_id` is only whoever the chat was started with. In a group the
   * cast lives in chat_members, and a carry-on that dropped it would open a
   * scene with everybody but one person missing — the failure hardest to spot
   * in exactly the chats this feature is for, since a long evening is usually
   * a full one.
   */
  const members = db.query(
    "SELECT character_id, position, muted FROM chat_members WHERE chat_id = ? ORDER BY position",
  ).all(src.id) as any[];
  const addMember = db.query(
    "INSERT INTO chat_members (id, chat_id, character_id, position, muted) VALUES (?,?,?,?,?)",
  );
  db.transaction(() => {
    for (const m of members) addMember.run(uid(), newId, m.character_id, m.position, m.muted ?? 0);
  })();

  // The same story, so all of what has happened in it so far.
  copyChronicle(forCarryOn(chronicleOf(src.id)), newId);
  // Who answers when the player sends goes on as it was.
  db.query("UPDATE chats SET turn_order = ? WHERE id = ?").run(src.turn_order ?? "", newId);

  // The books pinned to the old chat, exactly as a branch inherits them.
  const pinned = db
    .query("SELECT book_id FROM lorebook_links WHERE scope = 'chat' AND target_id = ?")
    .all(src.id) as any[];
  for (const link of pinned) {
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES (?,?,?,?)")
      .run(uid(), link.book_id, "chat", newId);
  }

  /*
   * Where the recap goes.
   *
   * The chat's own memory book if it has one — that is the thing the recap
   * *is*, and putting it there means it is applied by the ordinary lore
   * machinery rather than by something new. A chat that never picked a book
   * gets one made for it: refusing to carry on because of a question nobody
   * answered would be a strange place to stop.
   */
  // Including a book that was replaced by a re-imported copy of itself.
  let bookId: string | null = notesBookOf(src.id);
  if (!bookId) {
    bookId = uid();
    db.query("INSERT INTO lorebooks (id, name, entries, created_at, world) VALUES (?,?,?,?,?)")
      .run(bookId, freeBookName(`${char.name} — notes`), "[]", t, currentWorld());
    db.query("UPDATE chats SET auto_lore_book_id = ?, auto_lore_asked = 1 WHERE id = ?")
      .run(bookId, newId);
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES (?,?,?,?)")
      .run(uid(), bookId, "chat", newId);
  } else if (!pinned.some((l) => l.book_id === bookId)) {
    // Named as the chat's book but never actually attached to it, which is
    // possible for chats older than that link. Attach it, or the recap is
    // written somewhere nothing reads.
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES (?,?,?,?)")
      .run(uid(), bookId, "chat", newId);
  }

  const book = db.query("SELECT * FROM lorebooks WHERE id = ?").get(bookId) as any;
  const entries = readEntries(book);
  db.query("UPDATE lorebooks SET entries = ? WHERE id = ?")
    .run(JSON.stringify(stampEntries(entries, [...entries, normaliseEntry(carryEntry(summary, src.title || char.name))], now())), bookId);

  /*
   * And the last thing that was said, word for word.
   *
   * A recap tells you what happened; it does not give you the sentence you
   * were about to answer. Copied as a row rather than quoted into the summary,
   * so it keeps its speaker and draws as whoever actually said it — and so the
   * recap does not spend its budget repeating it.
   */
  const last = all[all.length - 1];
  // It also carries the SillyTavern preset's chat variables as the story stands (the latest take that left any),
  // so the new chat's first reply starts where this one ended rather than from nothing. Globals are not the chat's.
  const carried = baseVars(all);
  db.query(
    `INSERT INTO messages (id, chat_id, role, name, content, created_at, swipes, swipe_index,
                           reasoning, tokens, ms, character_id, st_vars)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(uid(), newId, last.role, last.name ?? "", last.content, t,
        "[]", 0, "", last.tokens ?? 0, last.ms ?? 0, last.character_id ?? null,
        Object.keys(carried).length ? withTake(null, 0, carried) : "");

  return c.json({ id: newId, summary, book_id: bookId, members: members.length });
});


// ---- the bin --------------------------------------------------------------

/**
 * Everything that goes to the bin rather than away (R9). Lorebooks, regex scripts, classes and races, and extensions
 * were always only hidden (`deleted_at`), but outside this list, so nothing showed them or could put them back.
 */
const BIN_TABLES = ["characters", "chats", "personas", "presets", "lorebooks", "regex_scripts", "kits", "extensions",
  "apocrypha", "tracks", "sheets", "binned_files"] as const;
type BinTable = (typeof BIN_TABLES)[number];
/** The key a bin row goes by: a sheet is its owner's. */
const binKey = (t: BinTable) => (t === "sheets" ? "owner_id" : "id");
/** What a bin row is called. A sheet by its own name, else whose it is. */
const binLabel = (t: BinTable) => t === "binned_files" ? "label" : t === "chats" || t === "tracks" ? "title"
  : t === "sheets" ? `COALESCE(NULLIF(json_extract(CASE WHEN json_valid(sheet) THEN sheet ELSE '{}' END, '$.name'), ''),
      (SELECT name FROM personas WHERE id = sheets.owner_id), (SELECT name FROM characters WHERE id = sheets.owner_id), 'A character sheet')`
  : "name";

/**
 * A built-in class or race deleted for good. Its row stays as a marker with `deleted_at` of -1, out of the bin and of
 * every list: seedKits brings back any built-in this database has never seen, so without the row it would return at
 * the next start. Reset-to-built-in is the way back.
 */
const KIT_GONE = -1;

/* ---- files in the bin (I-D15) ------------------------------------------------
   A wallpaper, an avatar pack or an emblem of your own is a file, not a row. Deleting one moves it into
   uploads/.bin and records it in binned_files; putting it back moves it home; emptying the bin removes it. */
const FILE_BIN = join(UPLOADS, ".bin");
const fileHome = (kind: string) => kind === "wallpaper" ? WALLS : kind === "pack" ? PACKS : kind === "charge" ? OWN_CHARGES : null;
const safeName = (n: string) => !!n && !n.includes("..") && !n.includes("/") && !n.includes("\\");

/** Moves a file (or a pack's folder) into the bin. Returns its bin id, or null if there was nothing to move. */
function binFile(kind: string, name: string, label: string, meta: Record<string, unknown> = {}): string | null {
  const home = fileHome(kind);
  if (!home || !safeName(name) || !existsSync(join(home, name))) return null;
  mkdirSync(FILE_BIN, { recursive: true });
  const id = uid();
  renameSync(join(home, name), join(FILE_BIN, `${id}-${name}`));
  db.query("INSERT INTO binned_files (id, kind, name, label, meta, deleted_at) VALUES (?,?,?,?,?,?)")
    .run(id, kind, name, label, JSON.stringify(meta), now());
  return id;
}

/** Puts a binned file back where it was. Something new by the same name there since is not overwritten. */
function unbinFile(id: string): boolean {
  const row = db.query("SELECT * FROM binned_files WHERE id = ?").get(id) as any;
  const home = row ? fileHome(row.kind) : null;
  if (!row || !home || !safeName(row.name)) return false;
  const from = join(FILE_BIN, `${id}-${row.name}`);
  if (!existsSync(from)) { db.query("DELETE FROM binned_files WHERE id = ?").run(id); return false; }
  let name = row.name as string;
  if (existsSync(join(home, name))) name = `${id.slice(0, 6)}-${name}`;
  mkdirSync(home, { recursive: true });
  renameSync(from, join(home, name));
  if (row.kind === "charge") {
    const meta = (() => { try { return JSON.parse(row.meta); } catch { return {}; } })();
    writeFileSync(join(OWN_CHARGES, "index.json"), JSON.stringify([...ownCharges(), { id: meta.id ?? id, name: meta.name ?? row.label, file: name }], null, 2));
  }
  db.query("DELETE FROM binned_files WHERE id = ?").run(id);
  return true;
}

/** Hides rows and hands back a ticket the caller can undo with. */
function softDelete(table: BinTable, ids: string[]) {
  const at = now();
  const stmt = db.query(`UPDATE ${table} SET deleted_at = ? WHERE ${binKey(table)} = ?`);
  db.transaction((list: string[]) => { for (const id of list) stmt.run(at, id); })(ids);
  return Response.json({ ok: true, deleted: ids.length, undo: { table, ids } });
}

/**
 * Puts the starter character in an empty library, once.
 *
 * Called by each entry point once its database is actually usable — NOT at
 * import time. On the desktop bun:sqlite is ready the moment it is
 * constructed, but the phone's database is sql.js and has a WASM module to
 * compile first: serve.mobile.ts awaits `dbReady` inside main(), long after
 * `import { app } from "../../src/index"` has run. Seeding from this module's
 * body therefore worked everywhere except the one place it ran first, and took
 * the whole app down on launch.
 *
 * See src/starter.ts for why it is a narrator and why a deleted one stays
 * deleted.
 */
/**
 * Rows whose parent is gone for good — a chat's chronicle after the chat was emptied out of the bin. Deleting the
 * parent takes them with it, by the database's own rule; on the phone that rule was switched off after the first
 * save of every session (see flush in mobile/server/db.mobile.ts), and what it should have taken stayed, out of
 * reach of anything. Parents first, so a chat whose character went takes its own with it.
 */
export function dropOrphans(): number {
  const gone: [string, string, string][] = [
    ["chats", "character_id", "characters"],
    ["messages", "chat_id", "chats"], ["npcs", "chat_id", "chats"], ["rolls", "chat_id", "chats"],
    ["chronicle", "chat_id", "chats"], ["steward_runs", "chat_id", "chats"], ["offstage_runs", "chat_id", "chats"],
    ["shares", "chat_id", "chats"], ["chat_members", "chat_id", "chats"], ["chat_members", "character_id", "characters"],
    ["lorebook_links", "book_id", "lorebooks"], ["players", "share_id", "shares"],
  ];
  let n = 0;
  db.transaction(() => {
    for (const [t, col, parent] of gone) {
      try { n += db.query(`DELETE FROM ${t} WHERE ${col} IS NOT NULL AND ${col} NOT IN (SELECT id FROM ${parent})`).run().changes; } catch { /* a table this copy does not have */ }
    }
  })();
  if (n) console.log(`[tidy] ${n} row(s) left behind by something deleted for good were cleared.`);
  return n;
}

/**
 * Books that came in before `card_book_at` was kept (level 4): the folder import always brought a card's book in,
 * bound with a character link, and that link was the only record. Marked, so unbinding one later does not bring the
 * offer back or let the original slip out on export. Safe to run every start, which also covers a library restored
 * from an older backup. Only a card that carries a book, and only one bound to a book now.
 */
export function markCardBooksIn(): number {
  return db.query(
    `UPDATE characters SET card_book_at = created_at
      WHERE card_book_at IS NULL AND raw_card LIKE '%character_book%'
        AND id IN (SELECT target_id FROM lorebook_links WHERE scope = 'character')`,
  ).run().changes;
}

export function ensureStarterCharacter() {
  dropOrphans();
  repairBranchReading();
  repairBranchLinks();
  markCardBooksIn();
  if (!libraryIsEmpty(db)) return;
  db.query(
    `INSERT INTO characters
     (id, name, description, personality, scenario, first_message, avatar, created_at,
      mes_example, system_prompt, post_history, alternate_greetings, tags, creator, raw_card,
      world)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(uid(), STARTER.name, STARTER.description, STARTER.personality, STARTER.scenario,
        STARTER.first_message, "", now(), "", STARTER.system_prompt, "",
        JSON.stringify(STARTER.alternate_greetings), JSON.stringify(STARTER.tags),
        STARTER.creator, "",
        // The one character at home in both rooms: it is the narrator, and
        // the first thing an empty copy of Hearth has to offer either way.
        "both");
}


function ensureActivePersona() {
  // The table's is a setting and is cleared rather than reassigned when its
  // persona goes: being handed somebody else to play without asking is worse
  // than being nobody in particular for a moment.
  const mine = getSettings().tabletop_persona;
  if (mine && !db.query("SELECT id FROM personas WHERE id = ? AND deleted_at IS NULL").get(mine)) {
    setSettings({ tabletop_persona: "" });
  }

  const live = db.query(
    `SELECT id FROM personas WHERE is_active = 1 AND deleted_at IS NULL
     AND (world = 'story' OR world = 'both') LIMIT 1`,
  ).get();
  if (live) return;
  const first = db.query(
    `SELECT id FROM personas WHERE deleted_at IS NULL
     AND (world = 'story' OR world = 'both') LIMIT 1`,
  ).get() as any;
  if (first) {
    db.query("UPDATE personas SET is_active = 0").run();
    db.query("UPDATE personas SET is_active = 1 WHERE id = ?").run(first.id);
  }
}

api.post("/undo", async (c) => {
  const { table, ids } = await c.req.json();
  if (!BIN_TABLES.includes(table)) return c.json({ error: "Unknown table." }, 400);
  if (!Array.isArray(ids) || !ids.length) return c.json({ error: "Nothing to restore." }, 400);
  if (table === "binned_files") {
    for (const id of ids) unbinFile(String(id));
    return c.json({ restored: ids.length });
  }
  const stmt = db.query(`UPDATE ${table} SET deleted_at = NULL WHERE ${binKey(table as BinTable)} = ? AND deleted_at > 0`);
  db.transaction((list: string[]) => { for (const id of list) stmt.run(id); })(ids);
  ensureActivePersona();
  return c.json({ restored: ids.length });
});

api.get("/bin", (c) => {
  const out: any[] = [];
  for (const t of BIN_TABLES) {
    const extra = t === "kits" || t === "binned_files" ? ", kind" : "";
    const rows = db
      .query(`SELECT ${binKey(t)} AS id, ${binLabel(t)} AS label, deleted_at${extra} FROM ${t} WHERE deleted_at > 0 ORDER BY deleted_at DESC`)
      .all() as any[];
    // A class or race that came with Hearth can also be put back as it came.
    for (const r of rows) out.push({ ...r, table: t, ...(t === "kits" && builtinKit(r.id) ? { resettable: true } : {}) });
  }
  out.sort((a, b) => b.deleted_at - a.deleted_at);
  return c.json(out);
});

/** Actually destroys the row. Cascades apply here, so chats and messages go. */
api.post("/bin/purge", async (c) => {
  const { all, table, ids } = await c.req.json();
  const { rmSync } = await import("node:fs");
  let n = 0;

  /** Uploaded pictures are only referenced by their row, so remove both. */
  const dropFiles = (rows: any[]) => {
    for (const r of rows) {
      const url: string = r?.avatar ?? "";
      if (!url.startsWith("/uploads/")) continue;
      const rel = url.replace("/uploads/", "");
      if (rel.includes("..")) continue;
      try { rmSync(join(UPLOADS, rel)); } catch {}
    }
  };
  for (const t of ["characters", "personas"] as const) {
    if (all || table === t) {
      const where = all ? "" : ` AND id IN (${(ids ?? []).map(() => "?").join(",") || "NULL"})`;
      dropFiles(db.query(`SELECT avatar FROM ${t} WHERE deleted_at IS NOT NULL${where}`)
        .all(...(all ? [] : ids ?? [])) as any[]);
    }
  }

  /*
   * A built-in class or race is kept as a marker rather than deleted (KIT_GONE); everything else goes. Links to a
   * lorebook go with it (the database's own rule, and dropOrphans where that rule is off, on the phone).
   */
  const gone = (t: BinTable, id: string): number => {
    if (t === "kits" && builtinKit(id)) {
      return db.query("UPDATE kits SET deleted_at = ?, data = '{}' WHERE id = ? AND deleted_at > 0").run(KIT_GONE, id).changes;
    }
    if (t === "binned_files") {
      const row = db.query("SELECT name FROM binned_files WHERE id = ?").get(id) as any;
      if (row && safeName(row.name)) rmSync(join(FILE_BIN, `${id}-${row.name}`), { recursive: true, force: true });
    }
    // A track's sound goes with it, only now: in the bin it was still there to come back.
    if (t === "tracks") {
      const row = db.query("SELECT file FROM tracks WHERE id = ? AND deleted_at > 0").get(id) as any;
      if (row?.file && !String(row.file).includes("..")) { try { rmSync(join(MUSIC, row.file)); } catch {} }
    }
    return db.query(`DELETE FROM ${t} WHERE ${binKey(t)} = ? AND deleted_at > 0`).run(id).changes;
  };
  if (all) {
    db.transaction(() => {
      for (const t of BIN_TABLES) {
        for (const r of db.query(`SELECT ${binKey(t)} AS id FROM ${t} WHERE deleted_at > 0`).all() as { id: string }[]) n += gone(t, r.id);
      }
    })();
  } else {
    if (!BIN_TABLES.includes(table)) return c.json({ error: "Unknown table." }, 400);
    db.transaction((list: string[]) => { for (const id of list) n += gone(table, id); })(Array.isArray(ids) ? ids : []);
  }
  if (n) dropOrphans();
  return c.json({ purged: n });
});

/**
 * Everything except your settings. Characters, chats, messages, personas,
 * presets, lorebooks and every uploaded picture go for good — the bin included,
 * since a wipe that left a bin full of what you just wiped would be a lie.
 *
 * API keys and appearance live in `settings` and are deliberately kept, so the
 * app is usable the moment it comes back up. Requires { confirm: "delete" } so
 * a stray POST cannot do this.
 */
api.post("/wipe", async (c) => {
  const { confirm } = await c.req.json().catch(() => ({}));
  if (confirm !== "delete") return c.json({ error: "Not confirmed." }, 400);

  const counts: Record<string, number> = {};
  // messages and lorebook_links cascade, but naming them keeps the count honest.
  for (const t of ["messages", "chats", "lorebook_links", "lorebooks",
                   "characters", "personas", "presets"]) {
    counts[t] = db.query(`DELETE FROM ${t}`).run().changes;
  }

  const { rmSync, readdirSync } = await import("node:fs");
  let files = 0;
  const sweep = (dir: string) => {
    let entries: string[] = [];
    try { entries = readdirSync(dir, { withFileTypes: true }).map((e) => e.name); } catch { return; }
    for (const e of entries) {
      if (e === "wallpapers" && dir === UPLOADS) continue;   // handled on its own
      try { rmSync(join(dir, e), { recursive: true, force: true }); files++; } catch {}
    }
  };
  sweep(WALLS);
  sweep(UPLOADS);
  // Nothing points at a wallpaper any more.
  setSettings({ wallpaper: "" });

  try { db.exec("VACUUM"); } catch {}
  return c.json({ ok: true, counts, files });
});

// ---- export ---------------------------------------------------------------

/**
 * The database plus every uploaded image, as one downloadable archive.
 *
 * Streamed, a megabyte at a time, and stored rather than compressed. It used
 * to build the whole zip in memory before sending a byte — every picture, the
 * database, and the compressed copy of all of it at once. A 190 MB library
 * took the server to 770 MB to export, which a desktop shrugs at and a phone
 * does not: Android kills the app, or the zip takes so long to build on a
 * phone's processor that the download gives up waiting for its first byte.
 * Either way "export" did nothing at all, on exactly the device where a
 * backup matters most. Now the first bytes leave at once and memory stays
 * around one chunk, whatever the library weighs. The pictures are already
 * compressed, so storing them costs nothing; the database is the only thing
 * that would shrink, and it is not worth a phone's minute of CPU.
 */
api.get("/backup/export", async (c) => {
  const { Zip, ZipPassThrough } = await import("fflate");
  const { closeSync, openSync, readSync, readdirSync, statSync } = await import("node:fs");

  /*
   * Without your keys unless you ask (R11). A backup is the file people copy to a new phone, a cloud folder, a
   * friend's machine; the keys in it spend money and the seat tokens open this machine's tables. With
   * ?credentials=1 it is the whole library as it stands, for moving house with nothing to re-enter.
   */
  const withCredentials = c.req.query("credentials") === "1";

  // Everything still in memory or in a write-ahead log, onto disk first.
  settle();

  const files: [name: string, path: string][] = [];
  const add = (name: string, path: string) => {
    try { if (statSync(path).isFile()) files.push([name, path]); } catch {}
  };

  let scrubbed: string | null = null;
  if (withCredentials) {
    add("hearth.db", join(DATA, "hearth.db"));
    for (const extra of SECRET_FILES) add(extra, join(DATA, extra));
  } else {
    try {
      scrubbed = scrubbedCopy(SCRUB_SECRETS);
    } catch (e: any) {
      return c.json({ error: `Could not make a copy without your keys: ${e?.message ?? e}` }, 500);
    }
    add("hearth.db", scrubbed);
  }
  const tidy = () => { if (scrubbed) { try { rmSync(scrubbed, { force: true }); } catch {} scrubbed = null; } };
  // A phone that had to rebuild a damaged database keeps the original beside
  // it, with a report (mobile/server/db.mobile.ts). The phone's storage is
  // out of reach without a cable, so a backup is how that file gets to a
  // computer, where better tools can have another go at it.
  try {
    for (const f of readdirSync(DATA)) {
      if (/^hearth\.db\.damaged-|^recovery-.*\.txt$/.test(f)) add(`recovery/${f}`, join(DATA, f));
    }
  } catch {}

  const walk = (dir: string, prefix: string) => {
    let entries: string[] = [];
    try { entries = readdirSync(dir); } catch { return; }
    for (const e of entries) {
      const full = join(dir, e);
      try {
        if (statSync(full).isDirectory()) walk(full, `${prefix}${e}/`);
        else add(`${prefix}${e}`, full);
      } catch {}
    }
  };
  walk(UPLOADS, "uploads/");

  // fflate hands over finished zip bytes here; pull() below passes them on.
  const ready: Uint8Array[] = [];
  let done = false;
  let failed: Error | null = null;
  const zip = new Zip((err, chunk, final) => {
    if (err) { failed = err; return; }
    ready.push(chunk);
    if (final) done = true;
  });

  let next = 0;
  let open: { entry: InstanceType<typeof ZipPassThrough>; fd: number } | null = null;
  const buf = new Uint8Array(1 << 20);

  const body = new ReadableStream<Uint8Array>({
    // Called only when the reader wants more, so nothing piles up: each call
    // reads until it has something to hand over, and no further.
    pull(controller) {
      try {
        while (!ready.length && !done && !failed) {
          if (!open) {
            if (next >= files.length) { zip.end(); continue; }
            const [name, path] = files[next++];
            let fd: number;
            try { fd = openSync(path, "r"); } catch { continue; }
            const entry = new ZipPassThrough(name);
            zip.add(entry);
            open = { entry, fd };
          }
          const n = readSync(open.fd, buf, 0, buf.length, null);
          if (n > 0) open.entry.push(buf.slice(0, n), false);
          else {
            closeSync(open.fd);
            open.entry.push(new Uint8Array(0), true);
            open = null;
          }
        }
        if (failed) { tidy(); return controller.error(failed); }
        while (ready.length) controller.enqueue(ready.shift()!);
        if (done) { controller.close(); tidy(); }
      } catch (e) {
        if (open) { try { closeSync(open.fd); } catch {} open = null; }
        tidy();
        controller.error(e);
      }
    },
    cancel() {
      if (open) { try { closeSync(open.fd); } catch {} open = null; }
      tidy();
    },
  });

  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  return new Response(body, {
    headers: {
      "content-type": "application/zip",
      // Said in the name, so a copy with keys in it is never mistaken for one without.
      "content-disposition": `attachment; filename="hearth-backup-${stamp}${withCredentials ? "-WITH-KEYS" : ""}.zip"`,
    },
  });
});


// ---- prompt assembly ------------------------------------------------------

/** What the inspector calls each assembled piece. */
const PART_LABEL: Record<string, string> = {
  main: "Framing",
  worldInfoBefore: "Lore, before the character",
  charDescription: "Character",
  charPersonality: "Personality",
  scenario: "Scene",
  personaDescription: "Your persona",
  dialogueExamples: "Example dialogue",
  worldInfoAfter: "Lore, after the character",
};

export type Assembled = {
  system: string;
  /** Whose sheet this chat plays with, in tabletop mode. Null without one. */
  playerId: string | null;
  /** With a SillyTavern preset, system messages and names appear among them (D-0052); otherwise user and assistant. */
  messages: { role: "user" | "assistant" | "system"; content: string; name?: string }[];
  /** Seeds the reply for Continue. Providers append it, so it is not in messages. */
  prefill?: string;
  /** Continue in a SillyTavern layout: the message being continued, and what joins it to the continuation. */
  continueFrom?: string;
  continueJoin?: string;
  sections: { label: string; content: string; chars: number }[];
  lore: { id: string; comment: string; keys: string[]; via: string; position: string; chars: number }[];
  remembered: ReturnType<typeof recall> | null;
  sampling: ReturnType<typeof sampling>;
  model: string;
  provider: string;
  /** How much of it, roughly, is the conversation itself: the part that gives way when everything is too much. */
  historyTokens: number;
  /** A SillyTavern preset's variables after this take, and what its macros could not do. Stored only by a reply. */
  st?: { locals: Vars; globals: Vars; warnings: (StWarning & { block: string })[] };
};

/**
 * Builds exactly what will be sent, and records where each piece came from so
 * the same call can drive both a generation and the inspector.
 *
 * This is the only prompt assembly in Hearth. POST /chats/:id/generate and
 * POST /chats/:id/inspect both come through here; there is no second copy to
 * fall out of step with. Anything added below shows up in both at once.
 *
 * `stagedUser` is a turn the caller has not written to the database yet. The
 * inspector passes the text sitting in the composer so lore fires against it
 * exactly as it will on send; generate saves the turn first and stages nothing.
 */
/**
 * Everything the model sees, within the context the settings give it — the card, the preset, the lorebook, Story
 * World, the plan, the chronicle, the conversation, and room for the reply — not the conversation alone, with the
 * rest piled on top of it: a context of 9,000 sent 13,000 and more. Built once to measure what everything but the
 * conversation takes, and, if it is all too much, once more with the conversation given what is left. Worked out
 * from the rest, not from what the conversation came to, so its window still holds still from turn to turn.
 */
/**
 * A reply keeps the SillyTavern variables its take left, on that take (stpreset.ts), and the global ones go to the
 * settings. Called only once a reply is saved, so an inspection, an impersonation or a failed generation changes nothing.
 */
/**
 * A typed message's macros, as SillyTavern evaluates them at send (I-W28, requirement 5): on the variables the story
 * stands at, before the card and the preset, and stored as evaluated, with the state it left kept on the message as a
 * take's is. Only where the engine is in use for this chat (a SillyTavern preset, or a preset or card with macros) and
 * the text has macros beyond {{char}}/{{user}}; otherwise the text is kept as typed, as before.
 */
/** Whether the macro engine is in use for this card and persona: a SillyTavern preset, or a preset or card with macros. */
function engineOn(char: any, persona: string): boolean {
  if (!tablePresetOn(getSettings()) && stKind(readActivePreset()) !== "none") return true;
  if (needsEngine(allBlocks().filter((b) => b.enabled))) return true;
  return cardNeedsEngine({ system_prompt: char?.system_prompt, mes_example: char?.mes_example, description: char?.description,
    personality: char?.personality, persona, scenario: char?.scenario, post_history: char?.post_history });
}

/**
 * A new chat's greeting and its alternates, as SillyTavern evaluates the first message when it is shown: each from an
 * empty chat store, stored as evaluated, with the state each left kept on its swipe. Without the engine, as before.
 */
function greetingMacros(char: any, personaId: string | null, greetings: string[]): { texts: string[]; vars: string } {
  const me = whoAmI(personaId);
  if (!greetings.some((g) => usesMacros(g)) || !engineOn(char, me.description)) return { texts: greetings.map((g) => macros(g, char.name, me.name)), vars: "" };
  let globals: Vars = {};
  try { globals = JSON.parse(getSettings().st_globals || "{}") ?? {}; } catch {}
  let vars = "";
  const texts = greetings.map((g, i) => {
    const locals: Vars = {};
    const r = evaluateMacros(g, { locals, globals, values: stValues(char, me, [], withPreset(getSettings()), "reply"), pickKey: `${char.id}:greeting:${i}`, lastMessageAt: null });
    vars = withTake(vars, i, locals);
    return r.text;
  });
  setSettings({ st_globals: JSON.stringify(globals) });
  return { texts, vars };
}

function typedMacros(chat: any, text: string): { text: string; vars?: string } {
  if (!usesMacros(text)) return { text };
  const char = (membersOf(chat).find((m: any) => m.id === chat.character_id) ?? membersOf(chat)[0]) as any;
  const me = whoAmI(chat.persona_id);
  if (!engineOn(char, me.description)) return { text };
  const history = db.query("SELECT id, role, content, swipe_index, st_vars, created_at FROM messages WHERE chat_id = ? ORDER BY created_at, rowid")
    .all(chat.id) as any[];
  let globals: Vars = {};
  try { globals = JSON.parse(getSettings().st_globals || "{}") ?? {}; } catch {}
  const locals = baseVars(history);
  const lastAt = history.at(-1)?.created_at;
  const r = evaluateMacros(text, { locals, globals, values: stValues(char ?? { name: "" }, me, history, withPreset(getSettings()), "reply"),
    pickKey: `${chat.id}:typed`, lastMessageAt: lastAt ? new Date(lastAt) : null });
  setSettings({ st_globals: JSON.stringify(globals) });
  return { text: r.text, vars: withTake("", 0, locals) };
}

function keepStVars(a: Assembled, messageId: string) {
  if (!a.st) return;
  const row = db.query("SELECT st_vars, swipe_index FROM messages WHERE id = ?").get(messageId) as { st_vars: string; swipe_index: number } | null;
  if (!row) return;
  db.query("UPDATE messages SET st_vars = ? WHERE id = ?").run(withTake(row.st_vars, Number(row.swipe_index ?? 0), a.st.locals), messageId);
  setSettings({ st_globals: JSON.stringify(a.st.globals) });
}

export function assemble(chat: any, mode: string, guide: string, stagedUser = "", speaker?: any): Assembled {
  // The first build only measures. Where the window starts is the build that is sent's to say: let the measuring
  // one move it and the two would pull it back and forth every turn, and a local server would read it all again.
  const held = windows.get(chat.id);
  const first = assembleWith(chat, mode, guide, stagedUser, speaker);
  const s = withPreset(getSettings());
  const context = Number(s.context_tokens) > 0 ? Number(s.context_tokens) : 8000;
  const reply = Number(first.sampling.maxTokens) > 0 ? Number(first.sampling.maxTokens) : 0;
  const sent = estimateTokens(first.system) + first.messages.reduce((n, m) => n + estimateTokens(m.content) + 4, 0) + estimateTokens(first.prefill ?? "");
  if (sent + reply <= context) return first;
  const rest = sent - first.historyTokens;
  // The conversation's share: what the rest and the reply leave, and never so little it is not a conversation.
  const share = Math.max(600, context - reply - rest - 64);
  if (held === undefined) windows.delete(chat.id); else windows.set(chat.id, held);
  return assembleWith(chat, mode, guide, stagedUser, speaker, share);
}

function assembleWith(
  chat: any,
  mode: string,
  guide: string,
  stagedUser = "",
  speaker?: any,
  /** The conversation's share of the context, when everything else has been measured. */
  conversation?: number,
): Assembled {
  const staged = String(stagedUser ?? "").trim();
  let s = withPreset(getSettings());
  if (conversation) s = { ...s, context_tokens: String(conversation) };
  const cast = membersOf(chat);
  // Whose reply this is. Everyone else in the room is described, not written.
  let char = (speaker ??
    cast.find((m) => m.id === chat.character_id) ??
    cast[0] ??
    db.query("SELECT * FROM characters WHERE id = ?").get(chat.character_id)) as Character & { id?: string };
  const others = cast.filter((m) => m.id !== (char as any).id);
  let me = whoAmI(chat.persona_id);
  const sections: Assembled["sections"] = [];
  /** `from`: whose text a section is, where that can differ (the framing, the instructions after the history). */
  const note = (label: string, content: string, from?: FromWhere) => {
    if (content?.trim()) sections.push({ label, content, chars: content.length, ...(from ? { from } : {}) });
  };

  let history = db
    .query("SELECT id, role, content, name, swipe_index, st_vars, created_at FROM messages WHERE chat_id = ? ORDER BY created_at, rowid")
    .all(chat.id) as { id: string; role: string; content: string; name: string; swipe_index?: number; st_vars?: string; created_at?: number }[];
  if (staged) history = [...history, { id: "", role: "user", content: staged, name: "" }];

  // Continue resumes the last reply and swipe replaces it. Either way that
  // message leaves the history, or the model is asked to write it twice.
  let prefill: string | undefined;
  let replacing: string | null = null;
  if ((mode === "continue" || mode === "swipe") && history[history.length - 1]?.role === "assistant") {
    if (mode === "continue") prefill = history[history.length - 1].content;
    else replacing = history[history.length - 1].id ?? null;
    history = history.slice(0, -1);
  }

  // Old tracker sheets leave what is sent after the latest few messages: each was the state as it was then,
  // and a stack of them is tokens spent on telling the model something no longer true. The chat keeps them.
  // A SillyTavern preset has its own count, all of them by default, as SillyTavern sends them.
  // A recognised Hearth copy of one counts as one (requirement 1): it is the same preset, less the file.
  const fromSt = !tablePresetOn(getSettings()) && stKind(readActivePreset()) !== "none";
  const keepSheets = Number(fromSt ? s.tracker_keep_st ?? "31" : s.tracker_keep);
  if (Number.isFinite(keepSheets) && keepSheets > 0 && keepSheets <= 30) {
    const cut = history.length - keepSheets;
    history = history.map((h, i) => (i < cut ? { ...h, content: withoutSheets(h.content) } : h));
  }

  // The card's and the persona's macros (I-W28, requirement 5): evaluated before the preset's prompts, in upstream's
  // order, on the variables the take before this one left, whenever the preset or the card uses the engine. What they
  // set is where the preset's prompts start from below; nothing is stored here.
  let groupScenario: string = chat.is_group && chat.scenario?.trim() ? chat.scenario : "";
  const scripts = liveScripts().filter((r) => r.active);
  const scriptsNeedEngine = scripts.some((r) => r.enabled && r.prompt && scriptUsesMacros(r));
  let cardSt: ReturnType<typeof renderCard> | null = null;
  const lastAt = history.filter((h) => h.id).at(-1)?.created_at;
  {
    const fields: CardFields = {
      system_prompt: char.system_prompt, mes_example: char.mes_example, description: char.description,
      personality: char.personality, persona: me.description, scenario: groupScenario || char.scenario,
      post_history: char.post_history, creator_notes: (char as any).creator_notes,
    };
    if (needsEngine(allBlocks().filter((b) => b.enabled)) || cardNeedsEngine(fields) || scriptsNeedEngine) {
      let globals: Vars = {};
      try { globals = JSON.parse(getSettings().st_globals || "{}") ?? {}; } catch {}
      cardSt = renderCard(fields, { locals: baseVars(history), globals }, stValues(char, me, history, s, mode),
        chat.id, lastAt ? new Date(lastAt) : null);
      const f = cardSt.fields;
      char = { ...char, system_prompt: f.system_prompt ?? char.system_prompt, mes_example: f.mes_example ?? char.mes_example,
        description: f.description ?? char.description, personality: f.personality ?? char.personality,
        post_history: f.post_history ?? char.post_history, creator_notes: f.creator_notes ?? (char as any).creator_notes,
        ...(groupScenario ? {} : { scenario: f.scenario ?? char.scenario }) } as typeof char;
      if (groupScenario) groupScenario = f.scenario ?? groupScenario;
      me = { ...me, description: f.persona ?? me.description };
    }
  }
  /*
   * Prompt-side regex scripts, applied per message with its depth from the end
   * of the transcript — the newest is 0. A preset's "remove older <status> from
   * context" scripts stop every state block the scene has ever produced from
   * being resent on every turn. Display-side scripts are the browser's business;
   * this never touches the stored rows.
   *
   * Where the macro engine is in use, a script's find (when it asks) and its
   * replacement are evaluated on the chat's variables, before the preset's own
   * prompts, as upstream runs them (D-0057, probe s_regex): what a script sets —
   * DEUS's "Reset last-turn checks" — is what the preset's Warning System reads.
   */
  {
    const names = {
      char: char.name, user: me.name,
      ...(cardSt ? { macro: (t: string) => evaluateMacros(t, { locals: cardSt!.locals, globals: cardSt!.globals,
        values: stValues(char, me, history, s, mode), pickKey: `${chat.id}:regex`, lastMessageAt: lastAt ? new Date(lastAt) : null }).text } : {}),
    };
    if (scripts.some((r) => r.enabled && r.prompt)) {
      const last = history.length - 1;
      history = history.map((h, i) => ({
        ...h,
        content: applyScripts(h.content, scripts, "prompt", h.role === "user" ? PLACEMENT.userInput : PLACEMENT.aiOutput, last - i, names),
      }));
    }
  }
  const parts = buildParts(char, me.name, me.description);
  // A group's shared premise belongs to the room, not to whichever character
  // is currently answering — it replaces each speaker's own scenario line.
  if (groupScenario) {
    parts.scenario = `# Scene\n${macros(groupScenario, char.name, me.name).trim()}`;
  }
  // In a group the model still writes one character. The rest are scenery it is
  // allowed to move — without this it either ignores them or speaks for them.
  if (others.length) {
    const who = (o: any) => `**${o.name}** — ${(o.description || "no description").split("\n")[0].slice(0, 240)}`;
    // Who of them is in the scene, as Story World tells it (see inScene): the rest of the cast are kept, in case
    // the story brings them in, but not under "in the scene" — Tywin at his desk and Emeric at the Eyrie were, and
    // in the same request Story World said they were elsewhere.
    const isHere = s.story_world === "0" ? () => true : presentAtReply(chat, asIfUnsaid(chronicleOf(chat.id), replacing), replacing).here;
    const here = others.filter((o: any) => isHere(o.name)), away = others.filter((o: any) => !isHere(o.name));
    parts.charDescription = [
      parts.charDescription,
      (here.length ? `# Also in the scene\n${here.map(who).join("\n")}\n\n` : "") +
        (away.length ? `# Elsewhere now, or not known to be here — not in this scene unless the story brings them\n${away.map(who).join("\n")}\n\n` : "") +
        ((char as any).teller
          ? `This turn is the narrator's: ${me.name} is speaking with someone who has no part of their own ` +
            `here — answer as them, and tell what the world does around ${me.name}. The characters above have turns of ` +
            `their own: they may be referred to, reacted to and spoken about, but never spoken *for* — do not write ` +
            `their dialogue or their actions. Begin with the telling itself, not with anyone's name.`
          : `You are writing ${char.name} only. The others may be referred to, reacted to and ` +
            `spoken about, but never spoken *for* — do not write their dialogue or their actions.`),
    ].filter(Boolean).join("\n\n");
  }

  const active = activate(loreInPlay(chat), history, {
    scanDepth: Number(s.lore_scan_depth),
    maxChars: Number(s.lore_budget),
  });
  const lore = place(active);
  // The same entries as a SillyTavern preset's layout places them (D-0054); Hearth's own layout uses `lore`.
  const loreSt = placeSt(active);
  parts.worldInfoBefore = lore.beforeChar;
  parts.worldInfoAfter = lore.afterChar ? `# What is known\n${lore.afterChar}` : "";

  // Author's notes. `note_depth` 0 keeps them in the standing brief; anything
  // higher splices them into the transcript that many turns from the end.
  const notes: string[] = [];
  if (s.use_default_note !== "0" && s.default_author_note?.trim()) notes.push(s.default_author_note.trim());
  if (chat.author_note?.trim()) notes.push(chat.author_note.trim());
  const noteText = notes.length ? macros(notes.join("\n\n"), char.name, me.name).trim() : "";
  const noteDepth = Number.isFinite(+chat.note_depth)
    ? Math.max(0, Math.min(20, Math.trunc(+chat.note_depth)))
    : 0;
  // In a SillyTavern layout, entries at the author's note's top and bottom (positions 2, 3) wrap it, a newline
  // between each, as upstream sends them: even an empty note is then the pair.
  const noteWrapped = loreSt.noteTop.length || loreSt.noteBottom.length
    ? [...loreSt.noteTop, noteText, ...loreSt.noteBottom].join("\n") : noteText;

  /**
   * The active preset's block list decides the order of the whole prompt, not
   * just of any extra text — that is what makes it a preset rather than a pile
   * of paragraphs. A marker stands in for a piece Hearth assembles; a plain
   * block is text you typed. Anything the list leaves out is left out, and
   * `chatHistory` is the seam: blocks before it build the system prompt, blocks
   * after it become turns appended to the conversation.
   */
  const declared = allBlocks();
  const cardMay = cardMayOverride();
  /**
   * Card markers the preset never mentions at all are put back.
   *
   * Not mentioning one is different from switching it off: SillyTavern
   * expresses "no character description" as a block that is present and
   * disabled, so a marker that is simply absent from the list was never a
   * choice. It is what every preset imported before the marker fix looks
   * like — ST writes `marker: true` with the name in `identifier`, that was
   * read as the string "true", and those blocks were dropped for having no
   * content of their own. (`main` and `jailbreak` survived, because ST writes
   * no marker field on them at all, which is why such a preset does not look
   * marker-less and has to be checked one marker at a time.)
   *
   * The stored lists cannot be repaired — the markers were never written
   * down — so the missing pieces are laid back in front of whatever text the
   * preset does have. Re-importing still gives a better result, because only
   * the original file knows which blocks belonged *after* the transcript.
   *
   * `chatHistory` and `jailbreak` are deliberately not restored: a list with
   * no transcript marker falls through to the role seam below, which is how a
   * hand-written list is meant to work, and adding one would quietly move
   * every user and assistant block to the wrong side of the conversation.
   */
  const CARD_MARKERS = [
    "main", "worldInfoBefore", "charDescription", "charPersonality",
    "scenario", "personaDescription", "dialogueExamples", "worldInfoAfter",
  ];
  const mentioned = new Set(declared.map((b) => b.marker).filter(Boolean));
  /**
   * The signature of the damage, and it has to be a signature rather than any
   * single absence: leaving one piece out on purpose is a real feature (see
   * the tests), so only a combination no working preset would ever choose
   * counts. A preset that positions neither the character nor the transcript
   * is not making a choice about either — it lost them.
   */
  const damaged = declared.length &&
    !mentioned.has("charDescription") && !mentioned.has("chatHistory");
  const missing = damaged
    ? DEFAULT_BLOCKS.filter((b) => CARD_MARKERS.includes(b.marker!) && !mentioned.has(b.marker))
    : [];
  const salvaged = missing.length ? [...missing, ...declared] : declared;
  const listed = salvaged.length ? salvaged : DEFAULT_BLOCKS;
  /**
   * Who the model is playing and who it is talking to are not a preset's
   * business. A preset orders the prompt; it does not get to leave out the
   * character card, the personality or the persona, whether by never listing
   * them or by switching them off. Everything else here is still the preset's
   * to arrange or drop — scenario, example dialogue, the framing text, the
   * post-history instructions — but a reply written by something that does not
   * know who it is has no value to anybody, and there is no version of "I
   * chose this preset" that means "and now forget the character".
   *
   * This is also what makes the app robust against its own history: every
   * preset imported before the marker fix lost these blocks at import time and
   * cannot be repaired, because the markers were never written down. With this
   * rule it does not matter when a preset was imported.
   *
   * A preset that *does* position one of these keeps its position; only the
   * missing ones are put back, and in the default order.
   */
  const ALWAYS_SENT = [
    "worldInfoBefore", "charDescription", "charPersonality",
    "personaDescription", "worldInfoAfter",
  ];
  const enabledMarkers = new Set(listed.filter((b) => b.enabled).map((b) => b.marker));
  const forced = DEFAULT_BLOCKS.filter(
    (b) => ALWAYS_SENT.includes(b.marker!) && !enabledMarkers.has(b.marker),
  );
  // Each one missing goes where the default order puts it among what the preset kept — after the nearest block that
  // comes before it, else before the nearest that comes after — not all of them in front of everything (I-D14).
  // A SillyTavern prompt limited to some generation types (`injection_trigger`) is left out of the others (D-0055).
  const triggers = tablePresetOn(getSettings()) ? new Map<string, string[]>() : triggersOf(readActivePreset()?.st);
  const genType = GENERATION[mode] ?? "normal";
  const on = listed.filter((b) => b.enabled && !(triggers.get(b.id) && !triggers.get(b.id)!.includes(genType)));
  const order = DEFAULT_BLOCKS.map((b) => b.marker);
  for (const f of forced) {
    const at = order.indexOf(f.marker);
    const before = order.slice(0, at).reverse().map((m) => on.findIndex((b) => b.marker === m)).find((i) => i !== -1);
    const after = order.slice(at + 1).map((m) => on.findIndex((b) => b.marker === m)).find((i) => i !== -1);
    on.splice(before !== undefined ? before + 1 : after !== undefined ? after : 0, 0, f);
  }
  // A SillyTavern preset's macros, in its own order, on the variables the take before this one left (I-W28). What is
  // switched off by a condition is gone before anything below reads it, so an empty block is dropped as any is.
  let st: Assembled["st"];
  if (cardSt) {
    // From where the card left the variables; {{description}} and the like read the card as evaluated.
    const r = renderBlocks(on, { locals: cardSt.locals, globals: cardSt.globals }, stValues(char, me, history, s, mode),
      chat.id, lastAt ? new Date(lastAt) : null);
    on.splice(0, on.length, ...r.blocks);
    st = { locals: r.locals, globals: r.globals, warnings: [...cardSt.warnings, ...r.warnings] };
  }
  /*
   * A SillyTavern preset's own layout (requirement 6, D-0052): every prompt its own message with its own role, the
   * card's fields as written (through the file's formats), example dialogue and "[Start a new Chat]" as upstream sends
   * them, in-chat prompts at their depth, squash and names as the file says. Hearth's own parts (Story World, the
   * table, the notes, the steer, dice) keep their places. A Hearth preset is laid out as it always was.
   */
  const stPreset = tablePresetOn(getSettings()) ? null : readActivePreset();
  const stLay = stKind(stPreset) !== "none";
  const lay = layoutSettings(stPreset?.st);
  const inj = stLay ? injectionsOf(stPreset?.st) : new Map<string, { depth: number; order: number }>();
  const injected = on.filter((b) => !b.marker && inj.has(b.id));
  const laid = injected.length ? on.filter((b) => !injected.includes(b)) : on;
  // A hand-made list need not mention the transcript at all; there the role is
  // the seam instead, which is the simpler thing to reason about.
  const seam = laid.findIndex((b) => b.marker === "chatHistory");
  const head = seam === -1 ? laid.filter((b) => b.role === "system") : laid.slice(0, seam);
  const after = seam === -1 ? laid.filter((b) => b.role !== "system") : laid.slice(seam + 1);

  const pieces: string[] = [];
  /** The head as messages, in the SillyTavern layout; empty otherwise, when `pieces` is the system prompt. */
  const headMsgs: StMessage[] = [];
  const putHead = (role: string, text: string, extra: Partial<StMessage> = {}) => {
    if (stLay) headMsgs.push({ role: (role === "user" || role === "assistant" ? role : "system") as StRole, content: text, ...extra });
    else pieces.push(text);
  };
  /** A card part as SillyTavern sends it: the field alone, through the file's format, without Hearth's heading. */
  const fmt = (format: string, key: string, value: string) => value?.trim()
    ? evaluateMacros(format, { locals: {}, globals: {}, values: { ...stValues(char, me, history, s, mode), [key]: value.trim() }, pickKey: `${chat.id}:fmt`, lastMessageAt: null }).text.trim()
    : "";
  const stPart = (marker: string): string => {
    const m = (t: string | undefined) => macros(t ?? "", char.name, me.name).trim();
    switch (marker) {
      case "charDescription": {
        const t = parts.charDescription ?? "";
        const h = `# ${char.name}\n`;
        return (t.startsWith(h) ? t.slice(h.length) : t).replace(/^\n+/, "");
      }
      case "charPersonality": return fmt(lay.personalityFormat, "personality", m(char.personality));
      case "scenario": return fmt(lay.scenarioFormat, "scenario", m(groupScenario || char.scenario));
      case "personaDescription": return m(me.description);
      case "worldInfoBefore": return wiFormatted(lay.wiFormat, loreSt.before);
      case "worldInfoAfter": return wiFormatted(lay.wiFormat, loreSt.after);
      default: return (parts as Record<string, string>)[marker] ?? "";
    }
  };
  let notePlaced = false;
  // Hearth's optional markers a preset placed before the transcript: a hold for each, filled once the part is built.
  const hearthPlaced = new Set<string>();
  for (const b of head) {
    if (b.marker === "chatHistory") continue;
    if ((HEARTH_MARKERS as readonly string[]).includes(b.marker ?? "")) {
      if (!hearthPlaced.has(b.marker!)) { hearthPlaced.add(b.marker!); putHead("system", `\u0000${b.marker}\u0000`); }
      continue;
    }
    if (b.marker === "jailbreak") {                    // handled after the history; where the list puts it, laid out
      if (stLay) putHead(b.role, "\u0000tail\u0000");
      continue;
    }
    if (b.marker === "authorsNote") {
      if (stLay ? noteWrapped && noteDepth === 0 : noteText && noteDepth === 0) {
        putHead("system", stLay ? noteWrapped : `# Standing notes\n${noteText}`);
        note("Author's notes", stLay ? noteWrapped : noteText);
      }
      notePlaced = true;
      continue;
    }
    // The framing is the preset's text, the card's, or Hearth's own: mainOf decides, as SillyTavern would.
    if (b.marker === "main") {
      const f = mainOf(char, me.name, b.content, cardMay.main);
      if (f.text) { putHead(b.role, f.text); note(PART_LABEL.main, f.text, f.from); }
      continue;
    }
    if (b.marker === "dialogueExamples" && stLay) {
      // Entries at the examples' top and bottom (positions 5, 6) are example blocks of their own, as upstream adds them.
      const blocks = [...loreSt.examplesTop.map((t) => `<START>\n${t}`), char.mes_example ?? "", ...loreSt.examplesBottom.map((t) => `<START>\n${t}`)];
      const ex = exampleMessages(macros(blocks.filter((t) => t.trim()).join("\n"), char.name, me.name), char.name, me.name, lay.newExampleChat);
      for (const x of ex) headMsgs.push(x);
      if (ex.length) note(PART_LABEL.dialogueExamples ?? "Example dialogue", ex.map((x) => x.content).join("\n"));
      continue;
    }
    if (b.marker) {
      const t = stLay ? stPart(b.marker) : (parts as Record<string, string>)[b.marker] ?? "";
      if (t) { putHead(b.role, t); note(PART_LABEL[b.marker] ?? b.marker, t); }
      continue;
    }
    const t = macros(b.content, char.name, me.name).trim();
    if (t) { putHead(b.role, stLay ? t : `# ${b.name}\n${t}`); note(`Preset block — ${b.name}${stLay && b.role !== "system" ? `, as ${b.role}` : ""}`, t); }
  }
  let system = pieces.join("\n\n");
  /** A Hearth part into the place the preset gave it, if it gave one; false leaves it to the default placement. */
  const placeHearth = (marker: string, text: string, label: string): boolean => {
    if (!hearthPlaced.has(marker)) return false;
    if (stLay) {
      const m = headMsgs.find((x) => x.content === `\u0000${marker}\u0000`);
      if (!m) return false;
      m.content = text;
    } else {
      if (!system.includes(`\u0000${marker}\u0000`)) return false;
      system = system.replace(`\u0000${marker}\u0000`, () => text);
    }
    note(`${label} (where the preset put it)`, text);
    return true;
  };

  if (mode === "silent") {
    const silent = `${me.name} stays quiet this turn. Let the scene move on without them — ` +
      `time passes, ${char.name} acts, thinks, or speaks into the silence. ` +
      `You may let ${char.name} notice the silence and react to it. ` +
      `Never put words or actions in ${me.name}'s mouth.`;
    system += `\n\n# ${me.name} has said nothing\n${silent}`;
    note("Silent turn", silent);
  }
  if (mode === "impersonate" && !stLay) {
    const imp = `You are writing for ${me.name} in a roleplay with ${char.name}. ` +
      `Write only ${me.name}'s next turn — their dialogue, actions and thoughts. Never write for ${char.name}.`;
    system = `${imp}\n\n${system}`;
    note("Writing your turn", imp);
  }

  // A preset with no authorsNote marker still gets its note, at the end.
  if ((stLay ? noteWrapped : noteText) && noteDepth === 0 && !notePlaced) {
    system += stLay ? `\n\n${noteWrapped}` : `\n\n# Standing notes\n${noteText}`;
    note("Author's notes", noteText);
  }

  /**
   * Prompt-side regex scripts, applied per message with its depth from the end
   * of the transcript — the newest is 0. This is the half of the feature that
   * pays for itself: a preset's "remove older <status> from context" scripts
   * stop every state block the scene has ever produced from being resent on
   * every turn. Display-side scripts are the browser's business; the model
   * never sees them, and this never touches the stored rows.
   */

  /*
   * Everybody at this table, named, whichever mode it is being played in.
   *
   * Without it a shared chat is a narrator running a story for one person
   * while somebody else types into it: the other turns arrive signed with a
   * name it has never been told, attached to a person it does not know exists,
   * and it writes around them or invents them from scratch.
   *
   * Two things this used to get wrong.
   *
   * It only existed in tabletop mode, so a shared *story* chat had nothing at
   * all — the guests were invisible and the narrator answered the host for
   * every turn anybody took. A story told by three people is as shared as a
   * game played by three, and the narrator needs the same list either way.
   *
   * And it listed the guests and not the host. The `players` table is seats at
   * the share; the person running it has a persona instead, described further
   * up under a heading of its own. So the narrator was told "more than one
   * person is playing" and then handed exactly one name, with the host's
   * persona floating unattached somewhere above — which reads as one player
   * and one narrator, not two players. Whoever owns the chat is at the table
   * too, and goes first. Their turns are signed like everyone's now; the oldest
   * ones, from before that, arrive with no name, and those are theirs too.
   */
  const openTable = db
    .query("SELECT * FROM shares WHERE chat_id = ? AND open = 1 LIMIT 1")
    .get(chat.id) as any;
  let roster = "";
  if (openTable) {
    const seats = db.query("SELECT * FROM players WHERE share_id = ? ORDER BY created_at, rowid")
      .all(openTable.id) as any[];
    if (seats.length) {
      const mine = sheetFor(me.id);
      const party = [
        mine
          ? sheetForPrompt(me.name, mine)
          : `${me.name} — whose chat this is. A turn with no name in front of it is theirs as well.`,
        ...seats.map((p) => {
          const sh = sheetFor(p.id);
          return sh ? sheetForPrompt(p.name, sh) : `${p.name} — at the table, no character sheet yet.`;
        }),
      ];
      roster =
        `# Who is playing\nThis is being played by more than one person: ` +
        `${[me.name, ...seats.map((p) => p.name)].join(", ")}. Their turns are signed with their ` +
        `names — those names are who acted, and they are different people.\n\n` +
        `Answer whoever has just acted, by name. If two of them acted before you replied, ` +
        `answer both in the one turn rather than picking one and leaving the other standing ` +
        `there. Never write a turn, a line of speech or a decision for any of them, and never ` +
        `attribute what one of them did to another.\n\n${party.join("\n\n")}`;
    }
  }

  /*
   * Whether the human turns need names on them: only when more than one person
   * is writing them. See buildMessages.
   */
  const sharedWith = db
    .query("SELECT COUNT(*) n FROM players p JOIN shares sh ON sh.id = p.share_id"
         + " WHERE sh.chat_id = ? AND sh.open = 1")
    .get(chat.id) as any;
  const manyHands = (sharedWith?.n ?? 0) > 0;
  // The conversation's window: steady from turn to turn, so a server that keeps what it has read reads only what is
  // new (see windowOf). Already within the budget, so buildMessages is given no further one to apply.
  const win = steadyWindow(s) ? windowOf(history, historyBudget(chat.id, s), windows.get(chat.id))
    : windowOf(history, historyBudget(chat.id, s), null, 1);
  windows.set(chat.id, win.from);
  const historyTokens = win.kept.reduce((n, m) => n + estimateTokens(m.content) + 4, 0);
  const messages: StMessage[] = buildMessages(
    win.kept, char, me.name, Number.MAX_SAFE_INTEGER, others.length > 0, manyHands);
  // Upstream opens on the greeting itself after "[Start a new Chat]"; Hearth's opening nudge is its own layout's.
  // (An Anthropic request, which must open on a user turn, gets one back in forAnthropic.)
  if (stLay && win.kept.length && messages[0]?.role === "user" && messages[0].content === "(begin the scene)") messages.shift();
  // The file's names on the transcript, where Hearth's own labels for a group or a shared table are not already there.
  if (stLay && !others.length && !manyHands && lay.names) {
    const who = win.kept.map((h: any) => (h.role === "user" ? me.name : h.name?.trim() || char.name));
    messages.splice(0, messages.length, ...withNames(messages, who, lay.names));
  }
  if (mode === "silent" && messages[messages.length - 1]?.role === "assistant") {
    messages.push({ role: "user", content: `(${me.name} says nothing.)` });
  } else if (stLay && lay.sendIfEmpty && mode === "reply" && messages[messages.length - 1]?.role === "assistant") {
    // The file's line for a turn sent with nothing typed (send_if_empty).
    messages.push({ role: "user", content: macros(lay.sendIfEmpty, char.name, me.name) });
    note("Sent for an empty turn", lay.sendIfEmpty);
  }
  // The file's in-chat prompts, at their depth, as upstream places them; before Hearth's own depth-placed lore and notes.
  // In a SillyTavern layout the author's note and at-depth lore join them, as upstream's (reference, 21 Dec): at a
  // depth, one message per role, the prompts' text first, then the note, then the lore, lowest order first.
  if (stLay) {
    const items = injected.map((b) => ({ id: b.id, ...inj.get(b.id)!, role: (b.role as StRole) ?? "system", content: macros(b.content, char.name, me.name).trim() }));
    for (const x of items) if (x.content) note(`Preset block — ${injected.find((b) => b.id === x.id)!.name}, in the chat ${x.depth} back, as ${x.role}`, x.content);
    if (noteWrapped && noteDepth > 0) {
      items.push({ id: "\u0000note", depth: noteDepth, order: 100, role: "system", content: noteWrapped });
      note(`Author's notes, ${noteDepth} back`, noteWrapped);
    }
    for (const [i, x] of loreSt.atDepth.entries()) {
      items.push({ id: `\u0000lore${i}`, depth: x.depth, order: 100, role: x.role as StRole, content: macros(x.content, char.name, me.name) });
      note(`Lore in the conversation, ${x.depth} back, as ${x.role}`, x.content);
    }
    messages.splice(0, messages.length, ...injectAtDepth(messages, items));
  }
  // Depth-positioned lore is spliced into the transcript itself, so it reads as
  // recent context rather than as a standing brief.
  if (!stLay) for (const item of lore.atDepth) {
    const at = Math.max(0, messages.length - Math.max(1, item.depth));
    messages.splice(at, 0, { role: "user", content: `[${item.content}]` });
    note(`Lore in the conversation, ${item.depth} back`, item.content);
  }
  if (!stLay && noteText && noteDepth > 0) {
    const at = Math.max(0, messages.length - noteDepth);
    messages.splice(at, 0, { role: "user", content: `[${noteText}]` });
    note(`Author's notes, ${noteDepth} back`, noteText);
  }

  // Post-history instructions land last, where they hold most sway. A preset
  // that lists `jailbreak` and turns it off is asking for them to be dropped.
  const suppressTail =
    declared.some((b) => b.marker === "jailbreak") && !on.some((b) => b.marker === "jailbreak");
  // Whose they are — the preset's, or the card's in their place — is postHistoryOf's call, as for the framing.
  const after_ = suppressTail ? { text: "", from: "" as FromWhere }
    : postHistoryOf(char, me.name, on.find((b) => b.marker === "jailbreak")?.content ?? "", cardMay.jailbreak);
  const tail = after_.text;
  let tailPlaced = false;
  if (stLay && tail) {
    // Where the list put it, before the transcript: as its own message there.
    const m = headMsgs.find((x) => x.content === "\u0000tail\u0000");
    if (m) { m.content = tail; tailPlaced = true; note("Instructions after the history (where the preset put it)", tail, after_.from); }
  }

  // Blocks the preset put after the transcript become turns of their own. In Hearth's layout there is no system
  // role mid-conversation, so those arrive as user turns; in a SillyTavern preset's, each keeps its role, and the
  // post-history instructions keep their place among them.
  for (const b of after) {
    if (b.marker === "jailbreak") {
      if (stLay && tail && !tailPlaced) {
        messages.push({ role: (b.role as StRole) ?? "system", content: tail });
        tailPlaced = true;
        note("Instructions after the history", tail, after_.from);
      }
      continue;
    }
    if (b.marker) continue;
    const t = macros(b.content, char.name, me.name).trim();
    if (!t) continue;
    messages.push({ role: stLay ? (b.role as StRole) : b.role === "assistant" ? "assistant" : "user", content: t });
    note(`Preset block — ${b.name}, as ${b.role}`, t);
  }

  if (tail && !tailPlaced) {
    if (stLay) messages.push({ role: "system", content: tail });
    else {
      const last = messages[messages.length - 1];
      if (last?.role === "user") last.content += `\n\n[${tail}]`;
      else messages.push({ role: "user", content: `[${tail}]` });
    }
    note("Instructions after the history", tail, after_.from);
  }

  /*
   * The dice notation, told to the model once, if this copy wants dice.
   *
   * Off by default in story mode. It is one sentence, but it is one sentence in
   * every system prompt in every chat, and a model that has just been taught to
   * roll will find reasons to — a delight in a dungeon and an intrusion in a
   * conversation.
   *
   * In tabletop mode it is simply on. That mode is a table, and a table has
   * dice on it; having to find a setting before anyone could roll would make
   * the door lead nowhere.
   */
  if (s.dice_enabled === "1" && s.mode !== "tabletop") {
    system = system ? `${system}

${DICE_BRIEF}` : DICE_BRIEF;
    note("Dice", DICE_BRIEF);
  }

  /*
   * Everything the table itself needs, put after the transcript.
   *
   * The sheet, the notations, where everyone is, who they have met. This
   * started life in the system prompt, which is the tidier place for it and
   * the wrong one: a preset like DEUS EX MACHINA is fifty thousand characters
   * of formatting law, and a paragraph appended underneath it is a paragraph
   * the model reads once and then spends the rest of its attention obeying
   * something else. Measured rather than guessed — it wrote no verbs at all
   * from there, and the same words after the history work.
   *
   * So this goes where the card's own post-history instructions go, for the
   * same reason they do: last is where an instruction holds.
   *
   * The order inside it is deliberate. Who the character is, then how to test
   * them, then where they are and who is with them, then how to change either
   * — facts before the notation that uses them, so a sheet that does not exist
   * takes its instruction with it instead of teaching a roll against nothing.
   */
  // The plan this chat follows, if any: only ever the scene being played.
  const tale = taleBrief(chat.id);
  // And the record of what is so: the date, and how everyone is.
  const remembered: { value?: ReturnType<typeof recall> } = {};
  // Whose own aims are played this turn (D-0038): the speaking card's, wherever it is — not the storyteller's, and at
  // the table not the founding card's, whose reply is the narrator's.
  const played = (char as any)?.id && !(s.mode === "tabletop" && (char as any).id === chat.character_id) ? String(char.name ?? "") : "";
  const storyWorld = worldBrief(chat, s, history, remembered, replacing, played);

  if (s.mode === "tabletop") {
    const table: string[] = [];

    /*
     * What the game is, first of everything.
     *
     * Before the dice and before the sheet, because it is the only part that
     * says what this evening is for; a narrator that reads the notations first
     * has learnt how to roll before it has learnt what it is running.
     *
     * The opening line comes with it exactly once. It describes the first
     * scene, so from the second exchange onwards it would be an instruction to
     * introduce a town that was introduced twenty minutes ago.
     */
    const game = campaignIn(chat.id);
    if (game) {
      /*
       * "Not started" means the player has not spoken, not that the chat is
       * empty. A new chat already holds the card's greeting — which for the
       * narrator is "what are you in the mood for?", asked before the campaign
       * was chosen — so counting the narrator's own turns hid this exactly
       * when it was needed. Measured: it never appeared once.
       */
      const started = (db.query(
        "SELECT COUNT(*) AS n FROM messages WHERE chat_id = ? AND role = 'user'",
      ).get(chat.id) as any)?.n ?? 0;
      table.push(started ? campaignForPrompt(game) : `${campaignForPrompt(game)}\n\n${openingBrief(game)}`);
    }
    // A plan of the player's own sits beside the campaign: what the game is,
    // then the scene of it being played.
    if (tale && !placeHearth("hearthScene", tale, "The planned scene")) table.push(tale);
    if (storyWorld && !placeHearth("hearthWorld", storyWorld, "Story World")) table.push(storyWorld);

    table.push(DICE_BRIEF);

    const mySheet = sheetFor(me.id);
    if (mySheet) table.push(`${sheetForPrompt(me.name, mySheet)}\n\n${CHECK_BRIEF}`);

    /*
     * How hard the table is, next to the sheet the numbers get rolled against.
     *
     * Here rather than in the system prompt for the same reason everything
     * else at the table is: a stated target the narrator can apply the same
     * way twice is worth more than an adjective it reads once and forgets.
     */
    table.push(difficultyForPrompt(s.tabletop_difficulty));

    // Who is playing, built above and shared with story mode — see whoIsPlaying.
    if (roster && !placeHearth("hearthTable", roster, "Who is playing")) table.push(roster);

    /*
     * Where everyone is, and who is standing there.
     *
     * This is the whole reason the verbs write anything down. A narrator that
     * moved the party to the mill forty messages ago has long since lost the
     * mill out of its context window, and will cheerfully put them back in the
     * taproom; a narrator handed one line saying where they are cannot. Same
     * for the people: Marla stays Marla, with the same job and the same lie,
     * instead of becoming whoever the model needs behind a bar today.
     *
     * Bounded, because it goes in every prompt. The most recent dozen, which
     * in practice is everyone still in the scene plus a few who wandered off.
     */
    const here = db.query("SELECT location FROM chats WHERE id = ?").get(chat.id) as any;
    const cast = npcsIn(chat.id);
    const world: string[] = [];
    if (here?.location) world.push(`Where everyone is: ${here.location}`);
    // Bounded each on its own: the people met are never pushed out by a crowd only known of (the census finds many).
    const met = cast.filter((n) => n.seen !== 0).slice(-10), heardOf = cast.filter((n) => n.seen === 0).slice(-6);
    if (met.length) {
      world.push("People met so far — keep them consistent:");
      for (const n of met) world.push(`- ${n.name}${n.brief ? ` — ${n.brief}` : ""}`);
    }
    // Spoken of, written to, but not yet met: part of the world, not in the room unless the story brings them.
    if (heardOf.length) {
      world.push("Known of but not yet met — not here unless the story brings them:");
      for (const n of heardOf) world.push(`- ${n.name}${n.brief ? ` — ${n.brief}` : ""}`);
    }
    if (world.length) table.push(world.join("\n"));
    table.push(VERB_BRIEF);

    /*
     * And the fight, if there is one, last of all.
     *
     * Last because while a fight is happening it is the only thing that
     * matters, and because the hit points have to sit next to the instruction
     * that says they are the real ones — a narrator handed the numbers and
     * then three paragraphs of other business will narrate around them.
     */
    const fight = fightIn(chat.id);
    if (fight) table.push(`${fightForPrompt(fight)}\n\n${FIGHT_BRIEF}`);

    const block = table.join("\n\n");
    const last = messages[messages.length - 1];
    if (last?.role === "user") last.content += `\n\n[${block}]`;
    else messages.push({ role: "user", content: `[${block}]` });
    note("The table", block);
  } else if (roster || tale || storyWorld) {
    /*
     * A shared story chat gets the roster on its own, in the same place the
     * table's block goes: after the transcript, where an instruction is read
     * rather than skimmed past. There is no table to fold it into here, but
     * the reason for it is identical — somebody else is typing.
     *
     * The scene from an apocryphon goes here too, for the same reason: it is
     * the instruction about this part of the story, and last is where an
     * instruction holds.
     */
    // What is so, then who is here, then where it is going.
    const w = storyWorld && !placeHearth("hearthWorld", storyWorld, "Story World") ? storyWorld : "";
    const r = roster && !placeHearth("hearthTable", roster, "Who is playing") ? roster : "";
    const tl = tale && !placeHearth("hearthScene", tale, "The planned scene") ? tale : "";
    const block = [w, r, tl].filter(Boolean).join("\n\n");
    const last = messages[messages.length - 1];
    if (block) {
      if (last?.role === "user") last.content += `\n\n[${block}]`;
      else messages.push({ role: "user", content: `[${block}]` });
    }
    if (w) note("Story World", w);
    if (r) note("Who is playing", r);
    if (tl) note("Where the story is headed", tl);
  }

  /*
   * Hands off the players, said where it is obeyed.
   *
   * The rule was already in the prompt — in the roster, at the top of the
   * table's block, and in a preset tail that said "the player" in the singular
   * and only existed when the table's own preset was on. A model reads the
   * end of a long prompt as the instruction and the rest as background, so at
   * a table with real people in it the narrator kept writing their lines and
   * their moves, and the only thing that stopped it was a guided swipe — which
   * lands exactly here. So this lands here every time, naming everybody, and
   * the steer below still has the last word.
   *
   * Not when impersonating: that is the player asking to be written.
   */
  const players = (() => {
    const names = [me.name];
    if (openTable) {
      for (const p of db.query("SELECT name FROM players WHERE share_id = ? ORDER BY created_at, rowid").all(openTable.id) as any[]) {
        if (p.name && !names.includes(p.name)) names.push(p.name);
      }
    }
    return names;
  })();
  if (mode !== "impersonate" && (s.mode === "tabletop" || players.length > 1)) {
    const who = players.length > 1
      ? `${players.slice(0, -1).join(", ")} and ${players[players.length - 1]} are played by real people`
      : `${players[0]} is played by a real person`;
    const handsOff =
      `[${who}. Write only the narration and the people of the world. Never write what ` +
      `${players.length > 1 ? "any of them" : "they"} say, do, decide, think or feel — not a line, ` +
      `not a small action, not a reaction. When it comes to one of their moments, stop there and ` +
      `leave it to them.]`;
    const lastMsg = messages[messages.length - 1];
    if (lastMsg?.role === "user") lastMsg.content += `\n\n${handsOff}`;
    else messages.push({ role: "user", content: handsOff });
    note("Hands off the players", handsOff);
  }

  /*
   * The steer, last of all — after the transcript, after the table.
   *
   * It used to be appended to the system prompt, which is the tidier place and
   * the wrong one, for exactly the reason the table's own block had to move: a
   * preset like DEUS EX MACHINA is fifty thousand characters of formatting
   * law, and one sentence underneath it is one sentence the model reads once
   * and then spends the rest of its attention obeying something else. Which is
   * what "the guided line does not seem to insert anything" looks like from
   * the outside — it was in the prompt the whole time, in the one place where
   * a preset could drown it.
   *
   * And last full stop, after the table too: a steer is the one instruction
   * the person is giving by hand, about this reply, right now.
   */
  if (guide?.trim()) {
    const subject = mode === "impersonate" ? me.name : char.name;
    const g = `${guide.trim()}\nFollow this direction when writing ${subject}. Do not mention it or acknowledge it in the text.`;
    const lastMsg = messages[messages.length - 1];
    const block = `[Direction for this response only:\n${g}]`;
    if (lastMsg?.role === "user") lastMsg.content += `\n\n${block}`;
    else messages.push({ role: "user", content: block });
    note("Guidance for this reply", g);
  }

  if (staged) note("Your message", staged);
  note("Conversation", messages.map((m) => `${m.role}: ${m.content}`).join("\n\n"));
  if (prefill) note("Continuing this reply", prefill);

  // The SillyTavern layout, put together: the head's messages, Hearth's own system text after them, the file's
  // "[Start a new Chat]", then the conversation as built above; squashed if the file says so.
  let sent: StMessage[] = messages;
  const continueFrom = mode === "continue" ? prefill : undefined;
  let systemOut = system.replace(/\n*\u0000hearth[A-Za-z]+\u0000\n*/g, "\n\n").replace(/^\n+|\n+$/g, "");
  if (stLay) {
    const headOut = headMsgs.filter((x) => !/^\u0000(hearth[A-Za-z]+|tail)\u0000$/.test(x.content) && x.content.trim());
    sent = [
      ...headOut,
      ...(systemOut ? [{ role: "system" as const, content: systemOut }] : []),
      ...(lay.newChat ? [{ role: "system" as const, content: macros(lay.newChat, char.name, me.name), keep: true }] : []),
      ...messages,
    ];
    // Continue and impersonate as upstream sends them (reference, 21 Dec): the message being continued after
    // everything else, then the nudge, or as the last turn alone when the file continues by prefill; the
    // impersonation instruction last. Both through the macros, with the continued message as the last one.
    const nudge = (text: string) => evaluateMacros(text, { locals: st?.locals ?? {}, globals: st?.globals ?? {},
      values: stValues(char, me, continueFrom !== undefined ? [...history, { role: "assistant", content: continueFrom }] : history, s, mode),
      pickKey: `${chat.id}:nudge`, lastMessageAt: null }).text.trim();
    if (continueFrom !== undefined && !lay.continuePrefill) {
      sent.push({ role: "assistant", content: continueFrom });
      // {{lastChatMessage}} is the continue nudge's own (it is no macro elsewhere upstream): the message continued.
      const n = nudge(lay.continueNudge.replace(/\{\{lastChatMessage\}\}/gi, () => continueFrom));
      if (n) sent.push({ role: "system", content: n });
      note("SillyTavern continue nudge", n);
    }
    if (mode === "impersonate") {
      const n = nudge(lay.impersonation);
      if (n) sent.push({ role: "system", content: n });
      note("SillyTavern impersonation prompt", n);
    }
    if (lay.squash) sent = squash(sent);
    sent = sent.map(({ keep: _k, ...m }) => m);
    systemOut = "";
  }

  return {
    // A hold whose part was empty this turn leaves nothing behind, not even a blank line.
    system: systemOut, messages: sent, prefill: stLay && continueFrom !== undefined && !lay.continuePrefill ? undefined : prefill, sections,
    ...(stLay && continueFrom !== undefined ? { continueFrom, continueJoin: lay.continuePostfix } : {}),
    /** Whose sheet this chat plays with; see resolveChecks in generate. */
    playerId: me.id,
    lore: active.map((a) => ({
      id: a.entry.id, comment: a.entry.comment, keys: a.entry.keys,
      via: a.via, position: a.entry.position, chars: a.entry.content.length,
    })),
    // What the narrator was reminded of from earlier, and why — so it can be checked, not assumed.
    remembered: remembered.value ?? null,
    sampling: sampling(s), model: s.model, provider: s.provider,
    historyTokens,
    st,
  };
}

api.post("/chats/:id/inspect", async (c) => {
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(c.req.param("id")) as any;
  if (!chat) return c.json({ error: "Chat not found." }, 404);
  if (!db.query("SELECT id FROM characters WHERE id = ?").get(chat.character_id))
    return c.json({ error: "That character no longer exists." }, 404);
  const { mode = "reply", guide = "", content = "", speaker: speakerId = "" } =
    await c.req.json().catch(() => ({}));

  /**
   * Whose reply this would be. Without this the inspector always described the
   * founder of the chat, so in a group it showed "You are <first character>"
   * while a send would have written someone else entirely — the one thing an
   * inspector must never do. Resolved exactly as POST /generate resolves it.
   */
  const speaker = mode === "impersonate" ? undefined : nextSpeaker(chat, speakerId);

  // Show what a send would look like without writing anything down. The typed
  // message is threaded through assembly rather than tacked on afterwards, so
  // lore fires against it here the same way it will on send.
  const a = assemble(chat, mode, guide, mode === "reply" ? content : "", speaker);

  /*
   * And whatever the extensions do to it, because they do it on the way out.
   *
   * The inspector ran assemble() and stopped, so an extension's prompt:before
   * was invisible here and present in every real send — an inspector that can
   * disagree with the thing it inspects, which is the one thing it must never
   * be. Same call, same order, same payload as generate.
   */
  const shapedForView = runServerHook(
    liveExtensions(),
    "prompt:before",
    { system: a.system, messages: a.messages },
    (where, err) => console.error(`[extension] ${where}`, err ?? ""),
  );
  /*
   * And it has to be *visible*, not merely applied. The inspector reports
   * `sections`, which assemble() fills in as it goes and which therefore knows
   * nothing about anything that happens afterwards — so applying the hook and
   * stopping would have left the numbers right and the reading wrong, which is
   * the same lie in quieter clothes.
   */
  if (shapedForView.system !== a.system) {
    a.sections.push({
      label: "Extensions changed the system prompt",
      content: shapedForView.system,
      chars: shapedForView.system.length,
    });
  }
  a.system = shapedForView.system;
  a.messages = shapedForView.messages;

  const chars =
    a.system.length +
    a.messages.reduce((n, m) => n + m.content.length, 0) +
    (a.prefill?.length ?? 0);
  return c.json({
    provider: a.provider, model: a.model, sampling: a.sampling,
    speaker: speaker ? { id: speaker.id, name: speaker.name } : null,
    sections: a.sections, lore: a.lore, remembered: a.remembered,
    // What a SillyTavern preset's macros could not do here; null when the preset has none to evaluate.
    compat: a.st ? a.st.warnings : null,
    // A SillyTavern preset is sent in its own layout, message by message (D-0052); the messages show it.
    layout: a.messages.some((m) => m.role === "system") ? "sillytavern" : "hearth",
    messages: a.messages,
    turns: a.messages.length,
    chars,
    estTokens: Math.round(chars / 4),
    system: a.system,
  });
});

// ---- prompt assembly ends -------------------------------------------------

// ---- exports --------------------------------------------------------------

const download = (name: string, body: any, type = "application/json") =>
  new Response(
    body instanceof Uint8Array
      ? (body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer)
      : typeof body === "string" ? body : JSON.stringify(body, null, 2),
    {
    headers: {
      "content-type": type,
      "content-disposition": `attachment; filename="${name.replace(/[^\w.-]+/g, "_")}"`,
    },
  },
);

/** A character leaves as a real V2 card when it has a picture, JSON otherwise. */
api.get("/characters/:id/export", async (c) => {
  const row = db.query("SELECT * FROM characters WHERE id = ?").get(c.req.param("id")) as any;
  if (!row) return c.json({ error: "Character not found." }, 404);
  /*
   * The card's book as it stands in Hearth: every live book bound to this character, edits and all, as one (a card
   * holds one). None bound: if the card's book came in and was since let go, none; if it never came in, the original.
   */
  const books = db.query(
    `SELECT lorebooks.name, lorebooks.entries FROM lorebook_links JOIN lorebooks ON lorebooks.id = lorebook_links.book_id
     WHERE lorebook_links.scope = 'character' AND lorebook_links.target_id = ? AND lorebooks.deleted_at IS NULL
     ORDER BY lorebooks.created_at`,
  ).all(row.id) as { name: string; entries: string }[];
  const entries = books.flatMap((b) => { try { return normaliseBook(JSON.parse(b.entries || "[]")); } catch { return []; } });
  const card = toCard(row, books.length ? toCharacterBook(books[0].name, entries) : cardBookIn(row) ? null : undefined);

  if (c.req.query("format") !== "json" && row.avatar?.startsWith("/uploads/")) {
    try {
      const { readFileSync } = await import("node:fs");
      const png = new Uint8Array(readFileSync(join(UPLOADS, row.avatar.replace("/uploads/", ""))));
      if (png[0] === 0x89 && png[1] === 0x50) {
        return download(`${row.name}.png`, writeCardPng(png, card), "image/png");
      }
    } catch {}
  }
  return download(`${row.name}.json`, card);
});

api.get("/personas/:id/export", async (c) => {
  const p = db.query("SELECT * FROM personas WHERE id = ?").get(c.req.param("id")) as any;
  if (!p) return c.json({ error: "Persona not found." }, 404);

  let avatar: string | null = null;
  if (p.avatar?.startsWith("/uploads/")) {
    try {
      const { readFileSync } = await import("node:fs");
      const bytes = readFileSync(join(UPLOADS, p.avatar.replace("/uploads/", "")));
      avatar = `data:image/png;base64,${bytes.toString("base64")}`;
    } catch {}
  }
  return download(`${p.name}.persona.json`,
    { hearth_persona: 1, name: p.name, description: p.description, avatar });
});

/**
 * Personas, from a Hearth export or from SillyTavern.
 *
 * SillyTavern keeps them in two halves that arrive separately: the names and
 * descriptions live in settings.json — or in a standalone export of the same
 * three fields, personas / persona_descriptions / default_persona — while the
 * pictures are loose files in "User Avatars", tied to them only by filename.
 * So this takes both at once: hand it the JSON and the avatar images together
 * and they are matched up by name. Either half works alone; the pictures are
 * simply missing without the other.
 */
api.post("/import/persona-files", async (c) => {
  const form = await c.req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  const imported: string[] = [];

  const pictures = new Map<string, File>();
  const jsons: File[] = [];
  for (const f of files) {
    if (/\.(png|jpe?g|webp|gif)$/i.test(f.name)) pictures.set(f.name, f);
    else jsons.push(f);
  }

  /** Copies a "User Avatars" picture in, if it came along with the JSON. */
  const avatarFor = async (file: string | null | undefined) => {
    const pic = file ? pictures.get(file) : null;
    if (!pic) return null;
    const n = `${uid()}${(pic.name.match(/\.[a-z0-9]+$/i) ?? [".png"])[0]}`;
    await writeFile(join(UPLOADS, n), new Uint8Array(await pic.arrayBuffer()));
    return `/uploads/${n}`;
  };

  const add = (name: string, description: string, avatar: string | null, active: boolean) => {
    db.query("INSERT INTO personas (id, name, description, avatar, is_active, created_at) VALUES (?,?,?,?,?,?)")
      .run(uid(), name, description, avatar, active ? 1 : 0, now());
    imported.push(name);
  };

  for (const f of jsons) {
    try {
      const j = JSON.parse(await f.text());

      // A whole set: { personas: { file: name }, persona_descriptions: {...} }
      if (j?.personas && typeof j.personas === "object" && !Array.isArray(j.personas)) {
        const descs: Record<string, any> = j.persona_descriptions ?? {};
        const active: string = j.default_persona ?? j.user_avatar ?? "";
        if (active) db.query("UPDATE personas SET is_active = 0").run();
        for (const [file, pname] of Object.entries(j.personas)) {
          const name = String(pname ?? "").trim();
          if (!name) continue;
          const d = descs[file];
          add(name, typeof d === "string" ? d : String(d?.description ?? ""),
              await avatarFor(file), file === active);
        }
        continue;
      }

      // Or one persona on its own, the way Hearth exports them.
      const name = String(j.name ?? f.name.replace(/\.(persona\.)?json$/i, "")).trim();
      if (!name) continue;
      let avatar: string | null = null;
      if (typeof j.avatar === "string" && j.avatar.startsWith("data:")) {
        const b64 = j.avatar.split(",")[1] ?? "";
        const n = `${uid()}.png`;
        await writeFile(join(UPLOADS, n), Buffer.from(b64, "base64"));
        avatar = `/uploads/${n}`;
      }
      add(name, String(j.description ?? ""), avatar ?? (await avatarFor(j.avatar)), false);
    } catch {}
  }
  ensureActivePersona();
  if (!imported.length) return c.json({ error: "No readable personas in those files." }, 400);
  return c.json({ imported });
});

api.get("/presets/:id/export", (c) => {
  const p = db.query("SELECT * FROM presets WHERE id = ?").get(c.req.param("id")) as any;
  if (!p) return c.json({ error: "Preset not found." }, 404);
  let data: PresetData = {};
  try { data = JSON.parse(p.data); } catch {}
  // SillyTavern's shape by default, so the file opens where most presets are
  // made; ?format=hearth for Hearth's own, which is what a Hearth backup reads.
  if (c.req.query("format") === "hearth") {
    return download(`${p.name}.preset.json`, { hearth_preset: 1, name: p.name, ...data });
  }
  return download(`${p.name}.json`, toSillyTavernPreset(data, presetScripts(p.id)));
});

api.get("/lorebooks/:id/export", (c) => {
  const b = db.query("SELECT * FROM lorebooks WHERE id = ?").get(c.req.param("id")) as any;
  if (!b) return c.json({ error: "Lorebook not found." }, 404);
  const entries = readEntries(b);

  // Written back in SillyTavern's shape so the file is portable: with its exact position, the role and the fields
  // Hearth keeps without using (D-0054), so a SillyTavern book comes back as it went in.
  const ST_LOGIC: Record<string, number> = { and_any: 0, not_all: 1, not_any: 2, and_all: 3 };
  const out: Record<string, any> = {};
  entries.forEach((e, i) => {
    out[String(i)] = {
      ...(e.st ?? {}),
      ...(e.role ? { role: roleNumber(e) } : {}),
      uid: i, key: e.keys ?? [], keysecondary: e.secondary ?? [],
      comment: e.comment ?? "", content: e.content ?? "",
      constant: !!e.constant, selective: !!(e.secondary?.length),
      selectiveLogic: ST_LOGIC[e.logic] ?? 0,
      order: e.order ?? 100, position: stPositionOf(e), depth: e.depth ?? 4,
      probability: e.probability ?? 100, useProbability: true,
      disable: !e.enabled, caseSensitive: !!e.caseSensitive,
      matchWholeWords: !!e.wholeWords, scanDepth: e.scanDepth,
      excludeRecursion: !!e.excludeRecursion, preventRecursion: !!e.preventRecursion,
    };
  });
  return download(`${b.name}.json`, { name: b.name, entries: out });
});

// ---- apocrypha --------------------------------------------------------------
//
// The other half of the bookshelf: plans for a story rather than facts about a
// world. See src/apocrypha.ts for why the two are kept apart, and why a chat
// holds its own place in a book instead of the book holding one for everyone.

const apocryphonFrom = (r: any): Apocryphon & { created_at: number; updated_at: number } => {
  let chapters: unknown = [];
  try { chapters = JSON.parse(r.chapters || "[]"); } catch {}
  return { id: r.id, name: r.name, premise: r.premise, chapters: normaliseChapters(chapters),
           steering: steeringOf(r.steering), created_at: r.created_at, updated_at: r.updated_at };
};

const apocryphon = (id: string) => {
  const r = db.query("SELECT * FROM apocrypha WHERE id = ? AND deleted_at IS NULL").get(id);
  return r ? apocryphonFrom(r) : null;
};

/**
 * A chat's book and its place in it, or nulls.
 *
 * Mended on the way out: a scene that has since been deleted from the book
 * cannot be the one being played, so the chat moves on to the first open
 * scene rather than sitting on a bookmark that points at nothing.
 */
function taleOf(chatId: string): { book: Apocryphon | null; mark: Bookmark | null } {
  const row = db.query("SELECT apocrypha FROM chats WHERE id = ?").get(chatId) as { apocrypha?: string } | undefined;
  const mark = readBookmark(row?.apocrypha);
  if (!mark) return { book: null, mark: null };
  const book = apocryphon(mark.book);
  if (!book) return { book: null, mark: null };
  const ids = new Set(scenesOf(book).map(({ scene }) => scene.id));
  if (mark.scene && !ids.has(mark.scene)) {
    const done = mark.done.filter((x) => ids.has(x));
    const skipped = mark.skipped.filter((x) => ids.has(x));
    const scene = [...ids].find((x) => !done.includes(x) && !skipped.includes(x)) ?? "";
    const fixed = { book: book.id, scene, done, skipped };
    setTale(chatId, fixed);
    return { book, mark: fixed };
  }
  return { book, mark };
}

const setTale = (chatId: string, mark: Bookmark | null) =>
  db.query("UPDATE chats SET apocrypha = ? WHERE id = ?").run(mark ? JSON.stringify(mark) : "", chatId);

/** What the model is told about the plan this chat follows, if it follows one. */
function taleBrief(chatId: string): string | null {
  const { book, mark } = taleOf(chatId);
  const brief = book ? briefFor(book, mark) : null;
  if (!brief || getSettings().story_world === "0") return brief;
  // The open threads this scene touches — its people, its place, what it is about — so the plan and
  // what the story has left hanging know about each other. Only the story's own, public threads.
  const scene = scenesOf(book!).find(({ scene }) => scene.id === mark!.scene)?.scene;
  if (!scene) return brief;
  const about = [scene.title, scene.setting, scene.cast, scene.purpose, scene.beats, scene.ending].join(" ");
  const touching = threadsOf(chronicleOf(chatId)).filter((t) => t.open && related(`${t.title} ${t.evidence}`, about)).slice(0, 4);
  return touching.length
    ? `${brief}\nMatters still open in the story that this scene could pick up, if it fits: ${touching.map((t) => t.title).join("; ")}.`
    : brief;
}

api.get("/apocrypha", (c) => {
  const rows = db.query("SELECT * FROM apocrypha WHERE deleted_at IS NULL ORDER BY updated_at DESC").all();
  return c.json(rows.map(apocryphonFrom));
});

api.post("/apocrypha", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const id = uid();
  const t = now();
  db.query("INSERT INTO apocrypha (id, name, premise, chapters, created_at, updated_at) VALUES (?,?,?,?,?,?)")
    .run(id, String(b.name ?? "").trim().slice(0, 200) || "An untold story",
         String(b.premise ?? "").slice(0, 20000), JSON.stringify(normaliseChapters(b.chapters)), t, t);
  return c.json({ id });
});

api.put("/apocrypha/:id", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const r = db.query("UPDATE apocrypha SET name = ?, premise = ?, chapters = ?, steering = ?, updated_at = ? WHERE id = ?").run(
    String(b.name ?? "").trim().slice(0, 200) || "An untold story",
    String(b.premise ?? "").slice(0, 20000),
    JSON.stringify(normaliseChapters(b.chapters)), steeringOf(b.steering), now(), c.req.param("id"));
  if (!r.changes) return c.json({ error: "That book is not on the shelf any more." }, 404);
  return c.json({ ok: true });
});

api.delete("/apocrypha/:id", (c) => {
  // To the bin (I-D15). Chats following it keep their place: while it is binned they read it as no book (taleOf
  // finds none), and put back, they are where they were.
  return softDelete("apocrypha", [c.req.param("id")]);
});

/** Stories from a file: Hearth's own export, or the outline text (see src/apocrypha.ts). */
api.post("/apocrypha/import", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const books = readImport(String(b.text ?? "").slice(0, 2_000_000));
  if (!books.length) {
    return c.json({ error: "Nothing in that file reads as a story. Hearth takes its own export, or an outline: \"# Name\", then \"## Chapter\" and \"### Scene\" headings." }, 400);
  }
  const fallback = String(b.filename ?? "").replace(/\.[a-z0-9]+$/i, "").trim();
  const ins = db.query("INSERT INTO apocrypha (id, name, premise, chapters, steering, created_at, updated_at) VALUES (?,?,?,?,?,?,?)");
  const made: { id: string; name: string }[] = [];
  db.transaction(() => {
    for (const book of books) {
      const id = uid();
      const t = now();
      const name = book.name || fallback || "An untold story";
      ins.run(id, name.slice(0, 200), book.premise, JSON.stringify(book.chapters), book.steering ?? "gentle", t, t);
      made.push({ id, name });
    }
  })();
  return c.json({ books: made });
});

/** One story, as Hearth's own JSON or as the outline text. */
/**
 * A file the page made, handed back as a download. The page builds some files itself — a story, a calendar, the
 * classes and races, the face template — and saved them through a blob: link. A browser saves that; the phone does
 * not: Android's WebView hands every download to the app (MainActivity.saveDownload), which fetches it over HTTP,
 * and a blob: address is not something it can fetch — so each of those exports said it would not save. Given here
 * and taken back by an ordinary address, it is saved the way every other export is. Held a few minutes, then let go.
 */
const handed = held_(new Map<string, { name: string; type: string; bytes: Uint8Array; at: number }>());
const HANDED_MS = 10 * 60_000;
api.post("/download", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const name = text(b.name, "hearth-export").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").slice(0, 120) || "hearth-export";
  const type = /^[\w.+-]+\/[\w.+-]+$/.test(text(b.type)) ? text(b.type) : "application/octet-stream";
  let bytes: Uint8Array;
  if (typeof b.base64 === "string") bytes = new Uint8Array(Buffer.from(b.base64, "base64"));
  else if (typeof b.text === "string") bytes = new TextEncoder().encode(b.text);
  else return c.json({ error: "Nothing to save." }, 400);
  if (bytes.length > 50 * 1024 * 1024) return c.json({ error: "That is too big to save this way." }, 413);
  const t = now();
  for (const [k, v] of handed) if (t - v.at > HANDED_MS) handed.delete(k);
  const token = uid();
  handed.set(token, { name, type, bytes, at: t });
  return c.json({ url: `/api/download/${token}` });
});

api.get("/download/:token", (c) => {
  const f = handed.get(c.req.param("token"));
  if (!f || now() - f.at > HANDED_MS) return c.json({ error: "That download has expired. Export it again." }, 404);
  return new Response(f.bytes as unknown as BodyInit, { headers: {
    "content-type": f.type,
    "content-disposition": `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    "cache-control": "no-store",
  } });
});

api.get("/apocrypha/:id/export", (c) => {
  const book = apocryphon(c.req.param("id"));
  if (!book) return c.json({ error: "That book is not on the shelf any more." }, 404);
  const { created_at, updated_at, ...plain } = book;
  return c.req.query("format") === "md"
    ? c.json({ filename: `${book.name}.md`, text: toOutline(book) })
    : c.json({ filename: `${book.name}.json`, text: JSON.stringify({ hearth: "apocrypha", version: 1, ...plain }, null, 2) });
});

/**
 * A model writing part of a story's plan, when asked: the premise, the next
 * chapters, or the blanks in one scene. It writes in the outline text and the
 * same reader as an import takes it in, so a cheap model's untidy answer still
 * lands as fields — and nothing is saved here. The editor puts what came back
 * into the draft, where the person can keep it, change it, or not save it.
 */
api.post("/apocrypha/write", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const what = b.what === "premise" || b.what === "scene" ? b.what : "outline";
  const book = {
    name: String(b.book?.name ?? "").slice(0, 200),
    premise: String(b.book?.premise ?? "").slice(0, 20000),
    chapters: normaliseChapters(b.book?.chapters),
  };
  const s = getSettings();
  const model = s.model;
  // One field, from its randomize button.
  const target = b.what === "field" ? { field: String(b.field ?? ""), chapter: Number(b.chapter), scene: Number(b.scene) } : null;
  const fieldPrompt = target ? apocFieldPrompt(book, target as any) : null;
  if (target && !fieldPrompt) return c.json({ error: "That is not a field Hearth can fill." }, 400);
  const prompt = fieldPrompt ?? apocWritePrompt(what, book, { idea: b.idea, chapter: Number(b.chapter), scene: Number(b.scene), chapters: Number(b.chapters) });
  const fold = needsFoldedSystem(model);
  let text = "";
  try {
    for await (const chunk of generate({
      ...connectionFrom(s),
      model,
      system: fold ? "" : WRITE_APOC_SYSTEM,
      messages: [{ role: "user", content: fold ? `${WRITE_APOC_SYSTEM}\n\n${prompt}` : prompt }],
      sampling: { temperature: target ? 1 : 0.9, maxTokens: target ? 500 : what === "outline" ? 3000 : what === "scene" ? 900 : 500, topP: 1, minP: 0,
                  repetitionPenalty: 1, frequencyPenalty: 0, presencePenalty: 0,
                  stream: false, reasoningEffort: "off" },
    })) {
      if (chunk.kind === "text") text += chunk.text;
      if (text.length > 40000) break;
    }
  } catch (err: any) {
    return c.json({ error: err?.message ?? "The model could not be reached." }, 502);
  }
  text = withoutThinking(text).replace(/^```[a-z]*\n?|```\s*$/gim, "").trim();

  if (target) {
    const value = cleanField(target.field, text);
    if (!value) return c.json({ error: "The model did not write anything usable. Try again." }, 502);
    return c.json({ value });
  }

  if (what === "premise") {
    const premise = text.replace(/^#+.*$/gm, "").replace(/^\s*(?:premise|the story)\s*:\s*/i, "").trim().replace(/^["“]|["”]$/g, "");
    if (premise.length < 20) return c.json({ error: "The model did not write a premise. Try again, or say a little more." }, 502);
    return c.json({ premise: premise.slice(0, 4000) });
  }
  const read = readOutline(text);
  const scenes = (read?.chapters ?? []).flatMap((ch) => ch.scenes);
  if (what === "scene") {
    const sc = scenes[0];
    if (!sc || !(sc.setting || sc.cast || sc.purpose || sc.beats || sc.ending)) {
      return c.json({ error: "The model did not fill in the scene. Try again." }, 502);
    }
    return c.json({ scene: sc });
  }
  const chapters = (read?.chapters ?? []).filter((ch) => ch.scenes.length);
  if (!chapters.length) return c.json({ error: "The model did not write any chapters. Try again, or say a little more." }, 502);
  return c.json({ chapters });
});

/** Which book this chat follows, and where it has got to. */
api.get("/chats/:id/apocrypha", (c) => c.json(taleOf(c.req.param("id"))));

// ---- the chronicle ---------------------------------------------------------
//
// What has happened in one chat, and when. See src/chronicle.ts for why it is
// a list that is only ever added to, and src/calendar.ts for why a date is a
// number. Host only for now: none of these routes is on the guests' list in
// src/share.ts, so a seat at a shared table cannot reach them.

/** The calendar a chat counts in — its own copy, or Undated. */
function calendarOf(chatId: string): Calendar {
  const row = db.query("SELECT calendar FROM chats WHERE id = ?").get(chatId) as any;
  return (row?.calendar && normaliseCalendar(row.calendar)) || UNDATED;
}

function chronicleOf(chatId: string): ChronicleEntry[] {
  return (db.query("SELECT * FROM chronicle WHERE chat_id = ? ORDER BY created_at, rowid").all(chatId) as any[])
    .map(normaliseChronicleEntry);
}

/** Writes entries into a chat as they are — a copy keeps its times and its undone marks. */
function copyChronicle(entries: ChronicleEntry[], chatId: string) {
  const ins = db.query(
    `INSERT INTO chronicle (id, chat_id, message_id, kind, day, minute, span, title, body, visibility,
                            source, evidence, scene_id, subject, field, object, amount, data, created_at, undone_at, proposed)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  );
  // A copy into a branch is a copy from the same library, so its ids are taken and every entry gets a new one —
  // and the entries that point at others by id ("this ends that goal", "this is a rumour of that clue", "this news
  // is of that plot") are pointed at the new ones too. Without that, every branch kept the ends of its goals but
  // not which goals they ended: everything achieved or given up was wanted again, and every rumour was of nothing.
  const fresh = new Map<string, string>();
  for (const e of entries) fresh.set(e.id, e.id && !db.query("SELECT 1 FROM chronicle WHERE id = ?").get(e.id) ? e.id : uid());
  const relink = <T,>(v: T): T => {
    if (v === null || v === undefined || v === "") return v;
    const text = typeof v === "string" ? v : JSON.stringify(v);
    const out = text.replace(UUID, (id) => fresh.get(id) ?? id);
    return (typeof v === "string" ? out : JSON.parse(out)) as T;
  };
  db.transaction(() => {
    for (const e of entries) {
      ins.run(fresh.get(e.id)!,
              chatId, e.message_id, e.kind, e.day, e.minute, e.span, e.title, e.body, e.visibility,
              e.source, e.evidence, relink(e.scene_id), relink(e.subject), e.field, relink(e.object), e.amount,
              typeof e.data === "string" || e.data == null ? relink(e.data) : relink(JSON.stringify(e.data)),
              e.created_at, e.undone_at, e.proposed ? 1 : 0);
    }
  })();
  if (entries.length) worldChanged(chatId);
}
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Anyone sitting at this chat's table is told the world moved on — only the
 * small summary, so a phone on a slow tunnel is not sent the whole chronicle
 * every time somebody's mood changes. The rest is fetched when they look.
 */
function worldChanged(chatId: string) {
  const share = db.query("SELECT id FROM shares WHERE chat_id = ? AND open = 1 LIMIT 1").get(chatId) as any;
  if (share) publish(share.id, "world", { world: worldSummary(chatId) });
}

/** The few words a guest's screen shows without opening Story World: the date, and the latest thing that happened. */
function worldSummary(chatId: string) {
  const cal = calendarOf(chatId);
  const entries = chronicleOf(chatId).filter((e) => e.visibility === "table");
  const at = clockOf(cal, entries);
  const last = liveEntries(entries).filter((e) => e.kind === "event").pop();
  return { today: formatDate(cal, at), latest: last?.title ?? "" };
}

/**
 * Story World as a guest sees it. Built from what the table may read and
 * nothing else — a hidden entry is left out before anything is worked out
 * from it, so no date, status, bond or faction can give it away. No
 * proposals, which are the host's to decide; no evidence, which quotes the
 * transcript in ways a secret could ride along with. Bonds come seen from
 * the guest's own character, theirs first.
 */
function tableWorld(chatId: string, seenFrom: string) {
  const cal = calendarOf(chatId);
  const entries = chronicleOf(chatId).filter((e) => e.visibility === "table");
  const at = clockOf(cal, entries);
  const bonds = bondsOf(entries).map((b) => ({ from: b.from, to: b.to, score: b.score, label: b.label }));
  const mine = (b: { from: string; to: string }) => (b.from === seenFrom || b.to === seenFrom ? 0 : 1);
  return {
    calendar: cal.name,
    now: { ...at, text: formatDate(cal, at) },
    seenFrom,
    events: liveEntries(entries).filter((e) => e.kind === "event")
      .map((e) => ({ id: e.id, title: e.title, body: e.body, day: e.day, minute: e.minute,
        when: e.day === null ? "" : formatDate(cal, { day: e.day, minute: e.minute ?? 0 }) })),
    status: Object.fromEntries(Object.entries(statusOf(entries)).map(([who, fields]) => [who,
      Object.fromEntries(Object.entries(fields).map(([f, e]) => [f, e!.title]))])),
    bonds: bonds.sort((a, b) => mine(a) - mine(b)),
    factions: factionsOf(entries).map((f) => ({ key: f.key, name: f.name, description: f.description, members: f.members, standing: f.standing })),
    threads: threadsOf(entries).map((t) => ({ key: t.key, title: t.title, open: t.open })),
  };
}

/**
 * Something happened, now: stamped with the story's current moment and tied to
 * the chat's latest message, which is the one it happened after.
 */
function recordEvent(chatId: string, fields: Partial<ChronicleEntry>) {
  const at = clockOf(calendarOf(chatId), chronicleOf(chatId));
  const last = db.query("SELECT id FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1")
    .get(chatId) as any;
  copyChronicle([normaliseChronicleEntry({
    ...fields, id: uid(), kind: "event", message_id: last?.id ?? null, day: at.day, minute: at.minute, created_at: now(),
  })], chatId);
}

/**
 * What the story model is told about the world, after the transcript where it
 * is read: what day it is, once the story has a calendar or has let time pass
 * — a chat that never has is not told "Day 1" for nothing — and, when Hearth
 * keeps the tracker, how everyone in the scene is right now. When a preset
 * keeps it, Hearth's own is left out entirely, so the model is never handed
 * two versions of one person.
 */
/**
 * What from earlier matters now — see src/recall.ts. The scene is the last few
 * messages; what is already in the conversation being sent is not remembered
 * twice, so the cut-off is worked out the way buildMessages makes it.
 */
function rememberFor(chat: any, s: Record<string, string>, entries: ChronicleEntry[], cal: Calendar, threads: string[],
  history?: { id: string; content: string }[]) {
  // The conversation as this reply will see it — without a reply being swiped away, with words not yet sent — and
  // the same window of it the reply is sent (see windowOf), so what counts as out of view agrees with what is.
  const rows = history ?? db.query("SELECT id, content FROM messages WHERE chat_id = ? ORDER BY created_at, rowid").all(chat.id) as any[];
  const inContext = new Set<string>((steadyWindow(s) ? windowOf(rows, historyBudget(chat.id, s), windows.get(chat.id))
    : windowOf(rows, historyBudget(chat.id, s), null, 1)).kept.map((r: any) => r.id));
  const people = peopleOf(chat);
  const when = (e: ChronicleEntry) => (e.day !== null ? formatDate(cal, { day: e.day, minute: e.minute ?? 0 }) : "");
  return recall({
    entries: liveEntries(entries),
    bonds: bondsOf(entries),
    // Who is there to remember with: those in the scene (see inScene), not every member of the chat.
    present: ((here) => people.filter((p) => p.present && here(p.name)).map((p) => p.name))(inScene(chat, entries)),
    everyone: [...new Set([...people.map((p) => p.name), ...peopleOfChat(chat.id)])],
    // The scene now: the newest six, newest first.
    recent: rows.slice(-6).reverse().map((r: any) => r.content).join("\n"),
    inContext,
    threads,
    when,
  });
}

function worldBrief(chat: any, s: Record<string, string>, history?: { id: string; content: string }[],
  /** Filled with what was remembered and why, for the prompt inspector. */
  remembered?: { value?: ReturnType<typeof recall> },
  /** A swipe: the take it replaces, whose world is not this take's to be written from. */
  replacing: string | null = null,
  /** The character being played this turn, whose own aims are given wherever they are (D-0038). */
  played = ""): string | null {
  // Story World off: a plain story, with nothing of it in the prompt.
  if (s.story_world === "0") return null;
  const cal = calendarOf(chat.id);
  const entries = asIfUnsaid(chronicleOf(chat.id), replacing);
  // Each part with how much it matters, so that when there is not room for all of it, what goes first is what the
  // next reply can most do without: rumours before the people in the room, never the date or a threat at the door.
  const lines: { text: string; keep: number }[] = [];
  const add = (keep: number, ...text: string[]) => { for (const t of text) lines.push({ text: t, keep }); };
  const dated = cal.kind !== "undated" || liveEntries(entries).some((e) => e.kind === "time" || e.kind === "set");
  if (dated) {
    const at = clockOf(cal, entries);
    add(0, `Today in the story: ${formatDate(cal, at)}${at.minute ? `, ${partOf(cal, at.minute)}` : ""}.`);
  }
  if (s.tracker_source !== "preset") {
    const status = statusOf(entries);
    const tracked = peopleOf(chat).filter((p) => p.present && status[p.name]);
    const isHere = inScene(chat, entries);
    const line = (name: string) => `- ${name} — ${STATUS_FIELDS.filter((f) => status[name]![f]).map((f) => `${f}: ${status[name]![f]!.title}`).join("; ")}`;
    const here = tracked.filter((p) => isHere(p.name)), away = tracked.filter((p) => !isHere(p.name));
    if (here.length) add(2, "How everyone here is right now — keep to this unless the story changes it:", ...here.map((p) => line(p.name)));
    // Those of the cast somewhere else: under "here", Tywin at his desk in the Tower and Emeric at the Eyrie were told
    // to a narrator as people in the room, and a narrator told so brings them in.
    if (away.length) add(6, "Elsewhere, as far as the record shows — where they are and how, for reference; not in this scene unless the story has them here:", ...away.map((p) => line(p.name)));
  }
  // Where the scene is, in Story (at the table the table's block says it): the one place the Steward's PLACE and the
  // narrator's [[scene:]] both set (R1, one state).
  if (s.mode !== "tabletop" && chat.location) add(1, `Where the scene is: ${String(chat.location).slice(0, 200)}`);
  // How freely the people here share what they know, where the author has said (D-0034). Where they have not, nothing
  // is added: who they are, as written, decides. The unnamed locals of this place count, by how they are called.
  {
    const freely = candours(chat, entries), isHere = inScene(chat, entries), place = String(chat.location ?? "").trim();
    const here = [...peopleOf(chat).filter((p) => p.present && p.note !== "the player" && isHere(p.name)).map((p) => p.name),
      ...knowingsOf(entries, clockOf(calendarOf(chat.id), entries).day).filter((k) => isRole(k.holder) && !!place && !!k.at && samePlace(k.at, place)).map((k) => k.holder)];
    const set = [...new Set(here)].map((n) => [n, freely(n)] as const).filter(([, v]) => v !== "follow");
    if (set.length) add(4, `How freely some of the people here share what they know — the author's setting for each; their loyalties, whom they trust and the moment decide which details: ${set.map(([n, v]) => `${n} — ${CANDOUR_SAID[v as Exclude<Candour, "follow">]}`).join("; ")}.`);
  }
  // How the factions regard the player, where it has moved: in both modes, from the one record of standing.
  const stood = factionsOf(entries).filter((f) => f.standing);
  if (stood.length) add(4, `How the factions regard ${whoAmI(chat.persona_id)?.name || "the player"} (-100 to 100):`,
    ...stood.slice(0, 6).map((f) => `- ${f.name}: ${f.standing > 0 ? "+" : ""}${f.standing}`));
  // Loose ends the story has left open, so they are not forgotten — a handful,
  // newest first; each a possibility to return to, not something to force.
  const open = threadsOf(entries).filter((t) => t.open).slice(0, 8);
  if (open.length) add(3, `Threads still open, to pick up when it fits: ${open.map((t) => t.title).join("; ")}.`);
  const memory = rememberFor(chat, s, entries, cal, open.map((t) => t.title), history);
  if (remembered) remembered.value = memory;
  add(5, ...recallBrief(memory));
  for (const line of offstageBrief(chat.id, entries, played)) {
    add(line.startsWith("Bring this into the story now") ? 0 : line.startsWith("News reaches") ? 1
      : line.startsWith("What drives") || line.startsWith("What the people here have privately") || line.startsWith("What some of the people here") ? 4 : 6, line);
  }
  return fitWorld(lines, worldRoom());
}

/**
 * How much of the request Story World may take: a quarter of what the context leaves once the reply has its room —
 * the whole Context size, not the conversation's share of it, so it is the same in both of assemble's builds.
 */
/** In the scene with the player now, by the one reading of presence (A17, `presenceOf`): confirmed here only. */
function inScene(chat: any, entries: ChronicleEntry[]): (name: string) => boolean {
  const where = presenceOf(chat, entries);
  return (name: string) => where(name) === "here";
}

function worldRoom() {
  const all = withPreset(getSettings());
  const context = Number(all.context_tokens) > 0 ? Number(all.context_tokens) : 8000;
  const reply = Number(all.max_tokens) > 0 ? Number(all.max_tokens) : 0;
  return Math.max(300, Math.floor((context - reply) / 4)) * 4;
}

/**
 * Story World within its room, in characters: everything, when it fits; otherwise the least needed lines go first —
 * the last of the least needed kind first — and a heading left with nothing under it goes with them.
 */
export function fitWorld(lines: { text: string; keep: number }[], room: number): string | null {
  const kept = [...lines];
  const size = () => kept.reduce((n, l) => n + l.text.length + 1, 0);
  while (kept.length && size() > room) {
    const worst = Math.max(...kept.map((l) => l.keep));
    if (worst === 0) break;
    let i = -1;
    for (let j = kept.length - 1; j >= 0; j--) if (kept[j].keep === worst) { i = j; break; }
    kept.splice(i, 1);
    // A heading ("…right now — keep to this…:") with its list gone says nothing.
    for (let j = kept.length - 1; j >= 0; j--) {
      if (kept[j].text.endsWith(":") && kept[j + 1]?.keep !== kept[j].keep) kept.splice(j, 1);
    }
  }
  return kept.length ? kept.map((l) => l.text).join("\n") : null;
}

/** Whether anybody else is sitting at this chat, which is when secrets start to matter. */
const isShared = (chatId: string) =>
  !!db.query("SELECT 1 FROM shares WHERE chat_id = ? AND open = 1 LIMIT 1").get(chatId);

function chronicleState(chatId: string) {
  const cal = calendarOf(chatId);
  const entries = chronicleOf(chatId);
  const at = clockOf(cal, entries);
  return {
    calendar: cal,
    now: { ...at, text: formatDate(cal, at) },
    // Whether anyone else is sitting at this chat: when secrets, the players'
    // view and hiding things start to mean something.
    shared: isShared(chatId),
    // The Offstage's ledger and what it hands the narrator are not part of
    // these pages: the ledger has its own, sealed one (GET /chats/:id/offstage).
    entries: chronicleView(entries.filter(onStage), { shared: isShared(chatId), host: true }),
    // How everyone is now, by the tracker — whichever field has a word on it.
    status: Object.fromEntries(Object.entries(statusOf(entries)).map(([who, fields]) => [who,
      Object.fromEntries(Object.entries(fields).map(([f, e]) => [f, { value: e!.title, evidence: e!.evidence, source: e!.source, id: e!.id }]))])),
    // How each person feels about each other one, one way round.
    bonds: bondsOf(entries).map((b) => ({ from: b.from, to: b.to, score: b.score, label: b.label, memory: b.memory,
      changes: b.history.length })),
    // The groups in the story, with their arms and the party's standing with them.
    factions: factionsOf(entries).map(({ entry, ...f }) => f),
    // Loose ends: open first, then the settled.
    threads: threadsOf(entries),
    // What the host took back by hand, newest first, to put back (I-R2). Not swiped-away takes (a swipe back restores
    // those), nor questions answered no.
    takenBack: (db.query(`SELECT id, kind, title, subject, undone_at FROM chronicle WHERE chat_id = ? AND undone_at IS NOT NULL
        AND parked = 0 AND proposed = 0 AND json_valid(data) AND json_extract(data, '$.byHand') = 1
        AND visibility != 'private' ORDER BY undone_at DESC LIMIT 30`).all(chatId) as any[])
      .filter((e) => !OFFSTAGE_KINDS.has(e.kind)),
    // How the Steward is doing here: on or off, whether its last reading failed, and when it reads next —
    // so a calendar that is not moving says why instead of just not moving.
    steward: stewardHealth(chatId),
    // Waiting on the host. A hidden one is still hidden here: accepting it is
    // not the same as reading it.
    proposals: [
      ...chronicleView(pending(entries).filter(onStage).map((e) => ({ ...e, proposed: false })), { shared: isShared(chatId), host: true }),
      // A threat is asked about without being told: who is coming, and how, stays in the ledger.
      // Only when the author has asked to be asked: otherwise one waiting from before simply comes in, like a new one.
      ...(threatsAsk(getSettings()) ? pending(entries).filter((e) => e.kind === "threat") : [])
        .map((e) => ({ id: e.id, kind: "threat", title: "", data: e.data })),
      // So is a conflict with the plan: which scene, and nothing of what happened. A scene not yet reached
      // in a book read blind is not named either.
      ...pending(entries).filter((e) => e.kind === "conflict").map((e) => ({ id: e.id, kind: "conflict", scene_id: e.scene_id,
        title: blindAhead(chatId, e.scene_id) ? "" : e.title })),
    ],
    // Something from offstage due to reach the scene now — asked about above the writing line, and never said:
    // what it is, and whose doing, stay the story's and the ledger's. Unanswered, it stays offstage (D-0047): only
    // let in does it reach the narrator, from the next reply on.
    // Which development is asked about is apart from which are available (D-0048): one ignored for a while gives
    // way to another, and rests before it is asked about again — still due, still there to be let in from the ledger.
    arriving: (() => {
      const n = invitationOf(entries, at.day, chatId);
      return n ? { id: n.id, mode: dataOf(n).mode === "scene" ? "scene" : "word", first: false } : null;
    })(),
  };
}

/** Not the Offstage's: its ledger is private, and what it hands the narrator is the narrator's alone. */
const OFFSTAGE_KINDS = new Set(["agenda", "offstage", "hook", "consequence", "threat", "trait", "knows", "conflict", "rumour"]);
const onStage = (e: ChronicleEntry) => e.visibility !== "private" && !OFFSTAGE_KINDS.has(e.kind);

api.get("/calendars", (c) => c.json(BUILTINS));

api.get("/chats/:id/chronicle", (c) => {
  const id = c.req.param("id");
  const chat = db.query("SELECT persona_id FROM chats WHERE id = ?").get(id) as any;
  if (!chat) return c.json({ error: "No such chat." }, 404);
  // The players' view: exactly what a seat at the table is shown, so the host
  // can check what is visible before revealing anything — or after.
  if (c.req.query("as") === "players") return c.json(tableWorld(id, whoAmI(chat.persona_id)?.name ?? ""));
  return c.json(chronicleState(id));
});

/**
 * Adding to it by hand: an event, time passing, or the clock set to a date.
 *
 * Time passing takes either a number of minutes or words ("three days",
 * "until dawn"), read by the same function the steward's answers will go
 * through — so the person and the model are held to one rule, and words it
 * cannot read are refused rather than guessed at.
 */
api.post("/chats/:id/chronicle", async (c) => {
  const chatId = c.req.param("id");
  if (!db.query("SELECT 1 FROM chats WHERE id = ?").get(chatId)) return c.json({ error: "No such chat." }, 404);
  const b = await c.req.json().catch(() => ({}));
  const cal = calendarOf(chatId);
  const at = clockOf(cal, chronicleOf(chatId));
  const kind = ["event", "time", "set", "status", "bond", "faction", "standing", "thread"].includes(b.kind) ? b.kind : "event";
  const lastMessage = () =>
    (db.query("SELECT id FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1").get(chatId) as any)?.id ?? null;
  const add = (fields: Record<string, unknown>) => {
    copyChronicle([normaliseChronicleEntry({ ...fields, id: uid(), kind, message_id: lastMessage(), day: at.day, minute: at.minute,
      visibility: b.visibility, source: "user", created_at: now() })], chatId);
    return c.json(chronicleState(chatId));
  };
  if (kind === "bond") {
    const from = String(b.from ?? "").trim().slice(0, 120);
    const to = String(b.to ?? "").trim().slice(0, 120);
    if (!from || !to || from === to) return c.json({ error: "A bond needs two different people." }, 400);
    // A person may set it outright: the step is whatever gets it there.
    const current = bondsOf(chronicleOf(chatId)).find((x) => x.from === from && x.to === to)?.score ?? BOND_START;
    const amount = Number.isFinite(Number(b.score)) && b.score !== null && b.score !== ""
      ? Math.max(0, Math.min(100, Math.round(Number(b.score)))) - current
      : Math.round(Number(b.amount) || 0);
    return add({ subject: from, object: to, amount, title: b.label, body: b.memory });
  }
  if (kind === "faction") {
    const set = await charges();
    const name = String(b.name ?? "").trim().slice(0, 80);
    const existing = b.key ? factionsOf(chronicleOf(chatId)).find((f) => f.key === b.key) : null;
    if (b.key && !existing) return c.json({ error: "No such faction in this chat." }, 404);
    if (b.gone) return add({ subject: existing!.key, title: existing!.name, data: { gone: true } });
    if (!name && !existing) return c.json({ error: "A faction needs a name." }, 400);
    let arms: Blazon | null = b.arms === undefined ? (existing?.arms as Blazon) ?? null : normaliseBlazon(b.arms, choosableCharges(set));
    if (!arms) arms = armsFromName(name || existing!.name, set.ids);
    if (getSettings().heraldry_contrast !== "0") arms = withContrast(arms);
    const members = Array.isArray(b.members) ? b.members.map((m: unknown) => String(m).slice(0, 120)).slice(0, 100) : existing?.members ?? [];
    return add({ subject: existing?.key ?? uid(), title: name || existing!.name,
      body: b.description === undefined ? existing?.description ?? "" : b.description, data: { arms, members } });
  }
  if (kind === "thread") {
    // Opened by name, or an existing one settled or reopened by its key.
    const name = String(b.name ?? b.title ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    const known = b.key ? threadsOf(chronicleOf(chatId)).find((t) => t.key === b.key) : null;
    if (b.key && !known) return c.json({ error: "No such thread in this chat." }, 404);
    if (!known && !name) return c.json({ error: "A thread needs a name." }, 400);
    const subject = known?.key ?? groupKey(name);
    if (!subject) return c.json({ error: "A thread needs a name." }, 400);
    const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
    const everyone = chat ? peopleOf(chat).map((p) => p.name) : [];
    return add({ subject, title: name || known!.title, amount: b.open === false || b.settled ? -1 : 1,
      data: { people: Array.isArray(b.people) ? b.people.map((p: unknown) => String(p).slice(0, 120)).slice(0, 20) : namedIn(name, everyone) } });
  }
  if (kind === "standing") {
    if (!factionsOf(chronicleOf(chatId)).some((f) => f.key === b.key)) return c.json({ error: "No such faction in this chat." }, 404);
    return add({ subject: b.key, amount: Math.round(Number(b.amount) || 0), title: b.title, body: b.body });
  }
  if (kind === "status") {
    const field = fieldOf(b.field);
    const subject = String(b.subject ?? "").trim().slice(0, 120);
    const value = String(b.value ?? "").trim().slice(0, 160);
    if (!field || !subject || !value) return c.json({ error: "A status needs who, which part of them, and how they are." }, 400);
    const last = db.query("SELECT id FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1").get(chatId) as any;
    copyChronicle([normaliseChronicleEntry({
      // A home the author gives belongs to no reply: undoing a message does not take it away (I-W27).
      id: uid(), kind, subject, field, title: value, message_id: field === "home" ? null : last?.id ?? null, day: at.day, minute: at.minute,
      visibility: b.visibility, source: "user", created_at: now(),
    })], chatId);
    return c.json(chronicleState(chatId));
  }

  let span = 0;
  let day: number | null = at.day;
  let minute: number | null = at.minute;
  if (kind === "time") {
    const read = Number.isFinite(Number(b.span)) && Number(b.span) > 0 ? Math.round(Number(b.span)) : readSpan(cal, b.text, at);
    if (!read) return c.json({ error: "Hearth could not tell how long that is. Try \"3 days\" or \"until dawn\"." }, 400);
    span = read;
    day = minute = null;
  } else if (kind === "set") {
    const d = b.date && typeof b.date === "object"
      ? fromParts(cal, Number(b.date.year), Number(b.date.month), Number(b.date.day))
      : Number.isInteger(Number(b.day)) && b.day !== null && b.day !== "" ? Number(b.day) : null;
    if (d === null) return c.json({ error: "That is not a date in this chat's calendar." }, 400);
    day = d;
    minute = Number.isFinite(Number(b.minute)) ? Math.round(Number(b.minute)) : 0;
  }

  const last = db.query("SELECT id FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1")
    .get(chatId) as any;
  const e = normaliseChronicleEntry({
    id: uid(), kind, message_id: last?.id ?? null, day, minute, span,
    title: b.title, body: b.body, visibility: b.visibility, source: "user",
    scene_id: b.scene_id, created_at: now(),
  });
  if (kind === "event" && !e.title) return c.json({ error: "An event needs a name." }, 400);
  copyChronicle([e], chatId);
  return c.json(chronicleState(chatId));
});

/** Taking an entry back, and changing your mind about that. Nothing is ever deleted. */
function markUndone(c: any, undone: number | null) {
  const chat = undoEntry(c.req.param("id"), undone);
  if (!chat) return c.json({ error: "That entry is not in the chronicle." }, 404);
  return c.json(chronicleState(chat));
}

/** An entry taken back (or put back, with null), and what followed from it with it. The chat it is in, if it is. */
function undoEntry(id: string, undone: number | null): string | null {
  const row = db.query("SELECT chat_id, kind, title, subject, proposed, evidence, message_id, undone_at FROM chronicle WHERE id = ?").get(id) as any;
  if (!row) return null;
  // Whether it had fallen with what it followed from, before this: only then is putting it back a word that it holds
  // on its own. Put back after being taken back by hand, it is simply as it was, and falls with its grounds again.
  const hadFallen = DEPENDENT_KINDS.has(row.kind) && !row.undone_at && fallen(chronicleOf(row.chat_id)).has(id);
  db.query("UPDATE chronicle SET undone_at = ? WHERE id = ?").run(undone, id);
  // Put back by hand, something that had fallen with what it followed from stands on its own from now: the author
  // has said it still holds. Taken back by hand, that word is withdrawn.
  if (DEPENDENT_KINDS.has(row.kind) && (hadFallen || undone !== null)) {
    const d = (() => { try { return JSON.parse((db.query("SELECT data FROM chronicle WHERE id = ?").get(id) as any)?.data || "{}"); } catch { return {}; } })();
    if (undone === null) d.stands = true; else delete d.stands;
    db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify(d), id);
  }
  // A death that was said yes to, taken back: what followed it goes with it — the goals it ended, and what the world
  // came to want because of it. Put back, it follows again. A question still waiting has had nothing follow it.
  if (row.kind === "status" && row.title === "dead" && row.subject && !row.proposed) {
    if (undone && !row.undone_at) {
      const who = String(row.subject);
      for (const e of liveEntries(chronicleOf(row.chat_id))) {
        const d = dataOf(e);
        const follows = (e.kind === "agenda" && e.subject === who && d.status === "died")
          || (e.kind === "agenda" && String(d.stirred ?? "").startsWith(`${who} has died`))
          || (e.kind === "status" && e.title === "dead" && String(e.evidence ?? "").startsWith(`${who} has died`));
        if (follows) db.query("UPDATE chronicle SET undone_at = ? WHERE id = ?").run(undone, e.id);
      }
      // Questions it raised, still waiting, go too.
      for (const e of pending(chronicleOf(row.chat_id))) {
        if (e.kind === "status" && e.title === "dead" && String(e.evidence ?? "").startsWith(`${who} has died`)) db.query("UPDATE chronicle SET undone_at = ? WHERE id = ?").run(undone, e.id);
      }
    } else if (!undone && row.undone_at) {
      afterDeaths(row.chat_id, [{ who: row.subject, evidence: row.evidence || row.subject, message_id: row.message_id ?? null }]);
    }
  }
  // Taken back by hand, it is listed under "Taken back" so it can be put back (I-R2); readings the Steward replaces
  // itself are not, or the list would fill with every superseded reading.
  {
    const d = (() => { try { return JSON.parse((db.query("SELECT data FROM chronicle WHERE id = ?").get(id) as any)?.data || "{}"); } catch { return {}; } })();
    if (undone !== null) d.byHand = 1; else delete d.byHand;
    db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify(d), id);
  }
  worldChanged(row.chat_id);
  return row.chat_id;
}
/**
 * A date set by hand that was a correction, not a leap: the story had been told on the wrong date, and setting the
 * right one left everything before it on the old — a story set in 298 telling of last week as thirteen years gone,
 * the narrator remembering it so and the people offstage knowing it so. Everything written before it is moved by
 * as far as the clock was, so the story runs on unbroken into the date that was set. Once.
 */
api.post("/chronicle/:id/correct", (c) => {
  const row = db.query("SELECT * FROM chronicle WHERE id = ?").get(c.req.param("id")) as any;
  if (!row || row.kind !== "set" || row.undone_at) return c.json({ error: "Only a date that was set can be a correction." }, 400);
  const d = dataOf(row);
  // Taken back: everything before it moves back by as far as it was moved, and the date reads as a leap again.
  if (c.req.query("undo") === "1") {
    const by = Number(d.corrected);
    if (!by) return c.json({ error: "It was not moved." }, 400);
    const entries = chronicleOf(row.chat_id);
    const at = entries.findIndex((e) => e.id === row.id);
    const move = db.query("UPDATE chronicle SET day = ?, data = ? WHERE id = ?");
    db.transaction(() => {
      for (const e of entries.slice(0, Math.max(0, at))) {
        const ed = dataOf(e);
        for (const k of ["due", "until", "day", "since"]) if (Number.isFinite(Number(ed[k])) && ed[k] !== null && ed[k] !== "") ed[k] = Number(ed[k]) - by;
        move.run(e.day === null ? null : e.day - by, JSON.stringify(ed), e.id);
      }
      const { corrected: _, ...rest } = d;
      db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify(rest), row.id);
    })();
    worldChanged(row.chat_id);
    return c.json(chronicleState(row.chat_id));
  }
  if (d.corrected) return c.json({ error: "Already moved." }, 400);
  const cal = calendarOf(row.chat_id);
  const entries = chronicleOf(row.chat_id);
  // Where the clock stood just before this was set, and so how far it moved. "Before" is the ledger's own order —
  // not the time each was written, which entries written in the same moment share.
  const at = entries.findIndex((e) => e.id === row.id);
  const earlier = new Set(entries.slice(0, Math.max(0, at)).map((e) => e.id));
  const before = liveEntries(entries).filter((e) => earlier.has(e.id));
  const was = clockOf(cal, before);
  const shift = Number(row.day) - was.day;
  if (!shift) return c.json({ error: "It did not move the date." }, 400);
  // Asked first, what it would do: how many entries, and from what date to what — so the right one is chosen.
  if (c.req.query("preview") === "1") {
    const dated = entries.filter((e) => earlier.has(e.id) && e.day !== null);
    return c.json({ shift, count: dated.length, from: formatDate(cal, was), to: formatDate(cal, { day: Number(row.day), minute: row.minute ?? 0 }) });
  }
  const move = db.query("UPDATE chronicle SET day = ?, data = ? WHERE id = ?");
  db.transaction(() => {
    for (const e of entries) {
      if (!earlier.has(e.id)) continue;
      const ed = dataOf(e);
      for (const k of ["due", "until", "day", "since"]) if (Number.isFinite(Number(ed[k])) && ed[k] !== null && ed[k] !== "") ed[k] = Number(ed[k]) + shift;
      // An earlier set is moved with the rest: it was on the wrong date too.
      move.run(e.day === null ? null : e.day + shift, JSON.stringify(ed), e.id);
    }
    db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify({ ...d, corrected: shift }), row.id);
  })();
  worldChanged(row.chat_id);
  return c.json(chronicleState(row.chat_id));
});
api.post("/chronicle/:id/undo", (c) => markUndone(c, now()));
api.post("/chronicle/:id/restore", (c) => markUndone(c, null));

/** Saying yes to something the Steward proposed: it counts from now on. Saying no is undo. */
api.post("/chronicle/:id/accept", (c) => {
  const row = db.query("SELECT chat_id, kind, scene_id FROM chronicle WHERE id = ?").get(c.req.param("id")) as any;
  if (!row) return c.json({ error: "That entry is not in the chronicle." }, 404);
  if (row.kind === "scene") {
    // "Move on": the scene is done, exactly as the tray's button does it — if
    // the chat is still in that scene. "Jump there": the story is already in a
    // later one, so it catches up to it. The question itself is then closed.
    const { book, mark } = taleOf(row.chat_id);
    let to = "";
    try { to = JSON.parse(String((db.query("SELECT data FROM chronicle WHERE id = ?").get(c.req.param("id")) as any)?.data || "{}")).to ?? ""; } catch {}
    if (to && book && mark) {
      setTale(row.chat_id, catchUpTo(book, mark, to));
      db.query("UPDATE chronicle SET undone_at = ? WHERE chat_id = ? AND kind = 'scene' AND proposed = 1 AND undone_at IS NULL").run(now(), row.chat_id);
    } else if (mark?.scene === row.scene_id) advanceTale(row.chat_id, "done");
    db.query("UPDATE chronicle SET proposed = 0, undone_at = ? WHERE id = ?").run(now(), c.req.param("id"));
    worldChanged(row.chat_id);
    return c.json(chronicleState(row.chat_id));
  }
  // Yes is the person's word, and kept as theirs: the Steward reading the same words again takes back only its own
  // guesses, so it never asks again what was already answered. Still tied to the words — swiped, edited or
  // deleted, it goes with them, as anything the narrator marked does.
  const full = db.query("SELECT * FROM chronicle WHERE id = ?").get(c.req.param("id")) as any;
  db.query("UPDATE chronicle SET proposed = 0, source = CASE WHEN source = 'steward' THEN 'narrator' ELSE source END WHERE id = ?").run(c.req.param("id"));
  // A death, accepted: their goals end with them, and the world answers it.
  if (full?.kind === "status" && full.title === "dead" && full.subject) {
    afterDeaths(row.chat_id, [{ who: full.subject, evidence: full.evidence || full.subject, message_id: full.message_id ?? null }]);
  }
  worldChanged(row.chat_id);
  return c.json(chronicleState(row.chat_id));
});

/**
 * A secret, told: everybody at the table may read it from now on. And the
 * other way, for the host: something the table should not see yet.
 */
function setVisibility(c: any, visibility: "table" | "hidden") {
  const row = db.query("SELECT chat_id FROM chronicle WHERE id = ?").get(c.req.param("id")) as any;
  if (!row) return c.json({ error: "That entry is not in the chronicle." }, 404);
  db.query("UPDATE chronicle SET visibility = ? WHERE id = ?").run(visibility, c.req.param("id"));
  worldChanged(row.chat_id);
  return c.json(chronicleState(row.chat_id));
}
api.post("/chronicle/:id/reveal", (c) => setVisibility(c, "table"));
api.post("/chronicle/:id/hide", (c) => setVisibility(c, "hidden"));

/**
 * Choosing a chat's calendar: a built-in by id, or a whole custom calendar.
 * Stored as a copy either way. Undated is stored as nothing at all, which is
 * also what every chat from before calendars has.
 */
api.put("/chats/:id/calendar", async (c) => {
  const chatId = c.req.param("id");
  if (!db.query("SELECT 1 FROM chats WHERE id = ?").get(chatId)) return c.json({ error: "No such chat." }, 404);
  const b = await c.req.json().catch(() => ({}));
  const cal = typeof b.id === "string" && builtin(b.id) ? builtin(b.id)! : normaliseCalendar(b.calendar);
  if (!cal) return c.json({ error: "That is not a calendar Hearth can read." }, 400);
  db.query("UPDATE chats SET calendar = ? WHERE id = ?").run(cal.kind === "undated" ? "" : JSON.stringify(cal), chatId);
  worldChanged(chatId);
  return c.json(chronicleState(chatId));
});

// ---- the faction charges ---------------------------------------------------
//
// The emblems in public/charges, read by the server to draw arms. Read from
// the public folder on disk, except in the installed desktop app, which has
// no such folder: desktop.ts points this at the copies compiled into it.

let readAsset: (path: string) => Promise<string | null> = async (path) => {
  try { return readFileSync(join("public", path), "utf8"); } catch { return null; }
};
let chargeSet: Promise<{ ids: string[]; paths: Record<string, string> }> | null = null;

/** Where the server reads public files from, for a build that keeps them somewhere else. */
export function readAssetsWith(read: (path: string) => Promise<string | null>) {
  readAsset = read;
  chargeSet = null;
  charges();
}

/** The charges if they have been read, for the places that cannot wait: an empty set until then. */
let chargesRead: { ids: string[]; paths: Record<string, string> } = { ids: [], paths: {} };
const chargesNow = () => chargesRead;

/** Every charge: its id, and its shape. Read once. An unreadable set is an empty one, never an error. */
function charges() {
  return (chargeSet ??= (async () => {
    const paths: Record<string, string> = {};
    try {
      const manifest = JSON.parse((await readAsset("/charges/manifest.json")) ?? "{}");
      for (const a of manifest.assets ?? []) {
        const d = (await readAsset(`/charges/${a.svg}`))?.match(/ d="([^"]+)"/)?.[1];
        if (d) paths[a.id] = d;
      }
    } catch {}
    chargesRead = { ids: Object.keys(paths), paths };
    return chargesRead;
  })());
}
// Read at start, so a narrator's [[faction:]] in the first reply finds them.
charges();

/*
 * Emblems of the person's own, uploaded. Kept apart from the drawn set: they
 * are pictures rather than paths, and they are never picked for a faction by
 * itself — a narrator's [[faction:]] or arms from a name only ever draws from
 * the set above. One folder, and an index of names beside the files.
 */
const OWN_CHARGES = join(UPLOADS, "charges");
type OwnCharge = { id: string; name: string; file: string };

function ownCharges(): OwnCharge[] {
  try {
    const list = JSON.parse(readFileSync(join(OWN_CHARGES, "index.json"), "utf8"));
    return Array.isArray(list) ? list.filter((x) => /^own_[a-z]+$/.test(x?.id) && existsSync(join(OWN_CHARGES, x.file))) : [];
  } catch { return []; }
}

/** The pictures, as data, for drawing — only those this blazon uses. */
function ownChargeImages(b: Blazon | null): Record<string, string> {
  const want = b?.charge?.type;
  const own = want ? ownCharges().find((x) => x.id === want) : null;
  if (!own) return {};
  try { return { [own.id]: `data:image/png;base64,${readFileSync(join(OWN_CHARGES, own.file)).toString("base64")}` }; }
  catch { return {}; }
}

/** Every id a person may choose: the drawn set and their own. */
const choosableCharges = (set: { ids: string[] }) => [...set.ids, ...ownCharges().map((x) => x.id)];

api.get("/charges/own", (c) => c.json({ guide: UPLOAD_GUIDE, charges: ownCharges().map(({ id, name, file }) => ({ id, name, url: `/uploads/charges/${file}` })) }));

api.post("/charges/own", async (c) => {
  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return c.json({ error: "No picture received." }, 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const problem = uploadProblem(bytes);
  if (problem) return c.json({ error: problem }, 400);
  mkdirSync(OWN_CHARGES, { recursive: true });
  // Letters only: chargeFor reads an id as words, and digits are not words.
  const id = "own_" + Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => String.fromCharCode(97 + (n % 26))).join("");
  const name = String(form?.get("name") ?? file.name.replace(/\.[a-z0-9]+$/i, "")).trim().slice(0, 60) || "My emblem";
  writeFileSync(join(OWN_CHARGES, `${id}.png`), bytes);
  const list = [...ownCharges(), { id, name, file: `${id}.png` }];
  writeFileSync(join(OWN_CHARGES, "index.json"), JSON.stringify(list, null, 2));
  return c.json({ id, name, url: `/uploads/charges/${id}.png` });
});

/** A faction already wearing it keeps the choice and draws no emblem, the same as one whose charge was never found. */
api.delete("/charges/own/:id", (c) => {
  const id = c.req.param("id");
  const list = ownCharges();
  const gone = list.find((x) => x.id === id);
  if (!gone) return c.json({ error: "No such emblem." }, 404);
  const bin = binFile("charge", gone.file, gone.name, { id: gone.id, name: gone.name });
  writeFileSync(join(OWN_CHARGES, "index.json"), JSON.stringify(list.filter((x) => x !== gone), null, 2));
  return c.json({ ok: true, ...(bin ? { undo: { table: "binned_files", ids: [bin] } } : {}) });
});

/** A faction's arms, drawn. A badge on the modern calendar unless told otherwise. */
api.get("/chats/:id/factions/:key/arms.svg", async (c) => {
  const chatId = c.req.param("id");
  const f = factionsOf(chronicleOf(chatId)).find((x) => x.key === c.req.param("key"))
    ?? pending(chronicleOf(chatId)).filter((e) => e.kind === "faction" && e.subject === c.req.param("key"))
      .map((e) => ({ key: e.subject!, name: e.title, arms: (() => { try { return JSON.parse(e.data).arms; } catch { return null; } })() }))[0];
  if (!f) return c.json({ error: "No such faction in this chat." }, 404);
  const set = await charges();
  const s = getSettings();
  const style = s.heraldry_style === "shield" || s.heraldry_style === "badge" ? s.heraldry_style
    : calendarOf(chatId).kind === "gregorian" ? "badge" : "shield";
  const arms = normaliseBlazon(f.arms, choosableCharges(set)) ?? armsFromName(f.name, set.ids);
  const svg = drawArms(s.heraldry_contrast === "0" ? arms : withContrast(arms), set.paths,
    { style, id: `f${String(f.key).slice(0, 12)}`, label: `Arms of ${f.name}`, images: ownChargeImages(arms) });
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "no-cache" } });
});

// ---- the Offstage -----------------------------------------------------------
//
// What the people the player is not watching decide to do. See src/offstage.ts
// for why the narrator is only ever handed what became true and what could be
// noticed, never who did it or why.


/** The Offstage's own connection: its own if set, then the Steward's, then the story's. */
export function offstageConnection(s: Record<string, string>) {
  const provider = s.offstage_provider || s.steward_provider || s.provider;
  return { ...connectionFrom(s, provider), model: s.offstage_model || s.steward_model || modelFor(s, provider) };
}

/** Scene reactions: their own model if chosen, else the Offstage's (A11). */
function takesConnection(s: Record<string, string>) {
  if (!s.takes_provider && !s.takes_model) return offstageConnection(s);
  const provider = s.takes_provider || offstageConnection(s).provider;
  return { ...connectionFrom(s, provider), model: s.takes_model || (s.takes_provider ? modelFor(s, provider) : offstageConnection(s).model) };
}

/** Auto-lore notes: their own model if chosen, else the storyteller's (A11). */
function notesConnection(s: Record<string, string>) {
  const provider = s.notes_provider || s.provider;
  return { ...connectionFrom(s, provider), model: s.notes_model || modelFor(s, provider) };
}

/**
 * Which model each part of Hearth uses, and where it comes from (A11's central overview): its own choice, or inherited
 * from the one it falls back to. Read-only; each is changed where it is set.
 */
export function modelsOverview(s: Record<string, string>) {
  const label = (p: string) => (PROVIDERS as any)[p]?.label ?? p;
  const row = (id: string, name: string, c: { provider: string; model: string }, own: boolean, from: string) =>
    ({ id, name, provider: c.provider, providerLabel: label(c.provider), model: c.model, own, inherits: own ? "" : from });
  const story = { provider: s.provider, model: s.model };
  return [
    row("story", "The storyteller", story, true, ""),
    row("steward", "The Steward", stewardConnection(s), !!(s.steward_provider || s.steward_model), "The storyteller"),
    row("offstage", "The Offstage", offstageConnection(s), !!(s.offstage_provider || s.offstage_model), "The Steward"),
    row("takes", "Scene reactions", takesConnection(s), !!(s.takes_provider || s.takes_model), "The Offstage"),
    row("notes", "Auto-lore notes", notesConnection(s), !!(s.notes_provider || s.notes_model), "The storyteller"),
    row("census", "Who the background names", stewardConnection(s), false, "The Steward"),
  ];
}

const dataOf = (e: { data: string }): any => { try { return e.data ? JSON.parse(e.data) : {}; } catch { return {}; } };

/** Goals, with how each stands now: a goal is its entry, and any later entry about it (`data.of`) changes its status. */
function agendasOf(entries: ChronicleEntry[]) {
  const out = new Map<string, Agenda & { status: string; since: number; source: string; ended: number | null; how: string; horizon: string }>();
  for (const e of liveEntries(entries)) {
    if (e.kind !== "agenda") continue;
    const d = dataOf(e);
    if (d.of) {
      const g = out.get(d.of);
      // When it ended in the story; a change made before those were dated counts from when the goal began,
      // so it is put away in time rather than never.
      if (g) { g.status = String(d.status || g.status); g.ended = g.status === "active" ? null : e.day ?? g.since; g.how = String(d.how ?? ""); }
      continue;
    }
    out.set(e.id, { id: e.id, who: e.subject ?? "", goal: e.title, why: e.body, status: "active", since: e.day ?? 0, source: e.source, ended: null, how: "",
      horizon: horizonOf(String(d.horizon ?? "")) ?? "goal" });
  }
  return [...out.values()];
}

/** How many story days a finished goal stays in the ledger before it is put away. */
const GOAL_KEEP_DAYS = 3;

/**
 * Finished goals, put away once they are a few days old: one that came to pass becomes a lorebook entry — what
 * they set out to do, and how it came about, now part of what the world knows — in the chat's own book; one
 * given up, or ended by a death, is simply cleared from the ledger. Off, they stay where they are.
 */
function archiveGoals(chatId: string) {
  const s = getSettings();
  if (s.goal_archive === "0") return { archived: 0, cleared: 0 };
  const entries = chronicleOf(chatId);
  const cal = calendarOf(chatId);
  const today = clockOf(cal, entries).day;
  const due = agendasOf(entries).filter((g) => g.status !== "active" && g.ended !== null && today - g.ended >= GOAL_KEEP_DAYS);
  if (!due.length) return { archived: 0, cleared: 0 };
  const achieved = due.filter((g) => g.status === "achieved");
  if (achieved.length) {
    const book = notesBookFor(chatId);
    if (book) {
      const was = readEntries(book);
      // Keyed to the person: their whole name, and the first part of it that is theirs — not "Ser", "Lord" or
      // "Bronze", which would bring the entry up for every knight and lord in the story.
      const TITLES = new Set(["ser", "lord", "lady", "king", "queen", "prince", "princess", "maester", "septa", "septon", "bronze", "the", "old", "young", "little", "grand", "high", "sir", "dame"]);
      const add = achieved.map((g) => {
        const first = g.who.split(/\s+/).find((w) => w.length > 2 && !TITLES.has(w.toLowerCase())) ?? "";
        return normaliseEntry({
          keys: [...new Set([g.who, first].filter((k) => k && k.length > 2))],
          comment: `${g.who}: ${g.goal}`.slice(0, 120),
          content: `${g.who} set out to ${g.goal.replace(/^to\s+/i, "")}${g.ended !== null ? `, and by ${formatDate(cal, { day: g.ended, minute: 0 })} it had come to pass` : ", and it came to pass"}${g.how ? `: ${g.how}` : ""}.`,
          order: 200, position: "after_char",
        });
      });
      db.query("UPDATE lorebooks SET entries = ? WHERE id = ?").run(JSON.stringify(stampEntries(was, [...was, ...add], now())), book.id);
    }
  }
  // Out of the ledger: the goal and every change to it.
  const ids = new Set(due.map((g) => g.id));
  const gone = liveEntries(entries).filter((e) => e.kind === "agenda" && (ids.has(e.id) || ids.has(String(dataOf(e).of ?? ""))));
  const t = now();
  const undo = db.query("UPDATE chronicle SET undone_at = ? WHERE id = ?");
  db.transaction(() => { for (const e of gone) undo.run(t, e.id); })();
  return { archived: achieved.length, cleared: due.length - achieved.length };
}

/**
 * The lorebook a chat keeps its own notes in: the one its notes already go to, or one of its own linked to
 * it, made the first time it is needed and named for the chat.
 */
function notesBookFor(chatId: string): any | null {
  const chat = db.query("SELECT id, title, auto_lore_book_id FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return null;
  const own = chat.auto_lore_book_id
    ? db.query("SELECT * FROM lorebooks WHERE id = ? AND deleted_at IS NULL").get(chat.auto_lore_book_id) as any : null;
  if (own) return own;
  // The one made for this below, found again — never just any book linked to the chat. That was the first one linked,
  // which could be the author's own world book, shared with other stories: what came to pass in this one was written
  // into it, and every other chat reading that book was told it.
  const linked = db.query(`SELECT lorebooks.* FROM lorebooks JOIN lorebook_links ON lorebook_links.book_id = lorebooks.id
    WHERE lorebook_links.scope = 'chat' AND lorebook_links.target_id = ? AND lorebooks.deleted_at IS NULL
      AND lorebooks.name LIKE '% — what came to pass%' ORDER BY lorebooks.created_at LIMIT 1`).get(chatId) as any;
  if (linked) return linked;
  const id = uid();
  db.query("INSERT INTO lorebooks (id, name, entries, created_at, world) VALUES (?,?,?,?,?)")
    .run(id, `${chat.title || "This chat"} — what came to pass`, "[]", now(), currentWorld());
  db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES (?,?,?,?)").run(uid(), id, "chat", chatId);
  return db.query("SELECT * FROM lorebooks WHERE id = ?").get(id);
}

/** Someone the tracker says is dead. */
const isDead = (fields: Record<string, { title: string } | undefined> | undefined) =>
  /\b(dead|died|slain|killed|executed|deceased|murdered)\b/i.test(fields?.physical?.title ?? "") && !/\b(not|nearly|almost|half|feared|playing)\s+dead\b/i.test(fields?.physical?.title ?? "");

/**
 * Everyone the records say has died, and who has not been brought back: death sticks. A later note on how a
 * body lies ("lying in state") does not make anyone alive again; only the story saying so does.
 */
function deadIn(entries: ChronicleEntry[]): Set<string> {
  const out = new Set<string>();
  const physical = liveEntries(entries).filter((e) => e.kind === "status" && e.field === "physical" && e.subject)
    .sort((a, b) => a.created_at - b.created_at);
  for (const e of physical) {
    if (isDead({ physical: { title: e.title } })) out.add(e.subject!);
    else if (/^\s*alive\b|\b(alive again|revived|resurrected|raised from the dead|returned from the dead|brought back to life|not dead after all)\b/i.test(e.title)) out.delete(e.subject!);
  }
  return out;
}

/** Someone who cannot act today: dead, or held. Read from the tracker; anything unclear may act. */
const cannotAct = (fields: Record<string, { title: string } | undefined> | undefined) =>
  /\b(dead|died|slain|killed|executed|imprisoned|in chains|in a cell|dungeon|captive|unconscious)\b/i
    .test(`${fields?.physical?.title ?? ""} ${fields?.location?.title ?? ""}`);

/**
 * What one person may know when they decide, and nothing more: what they were
 * there for, what they did themselves and how it went, how they are, how they
 * feel. Never the ledger's other entries, never anything hidden they had no
 * part in. A secret they could not have does not reach the prompt.
 */
/**
 * Each person's Carefulness and Discretion as set for this story (D-0034): the latest of each, by name. An empty title
 * takes the story's own value back, so their card's (or none) stands. Carefulness traits are the ones not marked.
 */
function storySettings(entries: ChronicleEntry[]): { carefulness: Record<string, Discretion | null>; candour: Record<string, Candour | null> } {
  const carefulness: Record<string, Discretion | null> = {}, candour: Record<string, Candour | null> = {};
  for (const e of liveEntries(entries)) {
    if (e.kind !== "trait" || !e.subject || e.object === NOT_A_PERSON || e.object === A_PERSON) continue;
    if (e.object === CANDOUR_MARK) candour[e.subject] = e.title ? candourOf(e.title) : null;
    else carefulness[e.subject] = e.title ? discretionOf(e.title) : null;
  }
  return { carefulness, candour };
}

/** The card someone in this story is, if any: a member of the chat by name, or a story person linked to one. */
function cardOfPerson(chat: any, who: string): any | null {
  const same = (a: string) => a.toLowerCase() === who.toLowerCase();
  const member = membersOf(chat).find((m: any) => same(m.name));
  if (member) return member;
  const npc = db.query("SELECT character_id FROM npcs WHERE chat_id = ? AND deleted_at IS NULL AND character_id IS NOT NULL AND name = ? COLLATE NOCASE").get(chat.id, who) as any;
  return npc ? db.query("SELECT * FROM characters WHERE id = ? AND deleted_at IS NULL").get(npc.character_id) as any : null;
}

/** Someone's two settings, in this story and on their card, and the one that holds: the story's, else the card's. */
function settingsOf(chat: any, entries: ChronicleEntry[], who: string, story = storySettings(entries)) {
  const card = cardOfPerson(chat, who);
  const cardCare = card?.carefulness ? discretionOf(card.carefulness) : null, cardCandour = card?.candour ? candourOf(card.candour) : null;
  const care = story.carefulness[who] ?? null, cand = story.candour[who] ?? null;
  const home = (statusOf(entries)[who] as any)?.home;
  return { who, card: card ? { id: card.id, name: card.name } : null,
    // Where they live (I-W27), and whose word it is: the background's (census), the story's (Steward), or the author's.
    home: home ? { value: String(home.title ?? ""), from: dataOf(home).census ? "background" : home.source === "user" ? "you" : "story" } : null,
    carefulness: { story: care, card: cardCare, value: care ?? cardCare ?? ("ordinary" as Discretion) },
    candour: { story: cand, card: cardCandour, value: cand ?? cardCandour ?? ("follow" as Candour) } };
}

/** How careful each person is: set for this story, else on their card. Those with neither are ordinary. */
function discretions(entries: ChronicleEntry[], chat?: any): Record<string, Discretion> {
  const story = storySettings(entries), out: Record<string, Discretion> = {};
  const names = new Set([...Object.keys(story.carefulness), ...(chat ? membersOf(chat).map((m: any) => m.name) : [])]);
  for (const n of names) {
    const c = chat ? settingsOf(chat, entries, n, story).carefulness : { story: story.carefulness[n] ?? null, card: null };
    const v = c.story ?? c.card;
    if (v) out[n] = v;
  }
  return out;
}

/** How freely each shares what they know: set for this story, else on their card; "follow" for anyone else. */
function candours(chat: any, entries: ChronicleEntry[]): (who: string) => Candour {
  const story = storySettings(entries), memo = new Map<string, Candour>();
  return (who: string) => { if (!who) return "follow"; if (!memo.has(who)) memo.set(who, settingsOf(chat, entries, who, story).candour.value); return memo.get(who)!; };
}

/** Words too common to say two things are about the same matter. */
const NOT_TELLING = new Set(["about", "their", "there", "which", "would", "could", "other", "where", "while", "after", "before", "again"]);

function viewFor(chat: any, who: string, entries: ChronicleEntry[], cal: Calendar, goals: Agenda[]): View & { lately: string[] } {
  const live = liveEntries(entries);
  const at = clockOf(cal, entries);
  const status = statusOf(entries)[who] ?? {};
  const card = cardOf(chat.id, who);
  const mine = live.filter((e) => e.kind === "offstage" && e.subject === who);
  // Events they were at. Where the Steward wrote down who was there, that is who knows it: "Yvenna plans her escape
  // from Locke" names Locke, and he was not in the room. Without a list, being named in it is the best there is.
  const wasThere = (e: ChronicleEntry) => {
    const there = /^With (.+)\.$/.exec(e.body ?? "");
    // By their own name, never their house: "Jaime Lannister" in the room does not put Cersei Lannister there.
    return there ? there[1].split(/,\s*/).some((p) => p.trim().toLowerCase() === who.toLowerCase() || meansPerson(p, who))
      : meansPerson(`${e.title} ${e.body}`, who);
  };
  const known = live.filter((e) => e.kind === "event" && e.visibility !== "private" && wasThere(e))
    .slice(-12).map((e) => `${e.day !== null ? `${formatDate(cal, { day: e.day, minute: e.minute ?? 0 })}: ` : ""}${e.title}${e.body ? ` (${e.body})` : ""}`);
  // What they have seen, found or been told — their version, garbled or not.
  known.push(...knowingsOf(entries, at.day).filter((k) => k.holder === who).slice(-6).map((k) => knowingTold(k, "self")));
  // And what they made of what they saw: their own take on it, which is what they act from.
  known.push(...live.filter((e) => e.kind === "take" && e.subject === who && e.title).slice(-3).map((e) => `What they made of it: ${e.title}`));
  const lately = mine.slice(-5).map((e) => {
    const d = dataOf(e);
    return `${e.title}${d.outcome === "failed" ? " — it failed" : d.outcome === "succeeded" ? " — it worked" : ""}`;
  });
  const oldest = Math.min(...goals.map((g) => (g as any).since ?? at.day), at.day);
  // The unresolved matters they are caught up in: open threads the story has that name them or touch what
  // they want, and those they have had a hand in — their own secret ones included, which nobody else is shown.
  const wanting = new Set(goals.flatMap((g) => groupKey(g.goal).split(" ")).filter((w) => w.length > 4 && !NOT_TELLING.has(w)));
  const all = threadsOf(entries, { hidden: true });
  const theirs = all.filter((t) => t.open && (t.by.includes(who) || (!t.hidden
    && (t.people.includes(who) || namesIn(`${t.title} ${t.evidence}`, who) || t.key.split(" ").some((w) => wanting.has(w))))));
  // And the public threads tied to theirs: Cersei's secret matter is bound up with the wedding, whatever either is called.
  const tied = all.filter((t) => t.open && !t.hidden && !theirs.includes(t) && theirs.some((m) => m.related.includes(t.key) || t.related.includes(m.key)));
  const threads = [...theirs, ...tied]
    .slice(0, 6).map((t) => {
      const mine = t.notes.filter((n) => n.by === who).at(-1);
      return `${t.title}${t.hidden ? " (nobody else knows of it yet)" : ""}${mine ? ` — last: ${mine.text}` : ""}`;
    });
  return {
    who,
    card: card ? `${card.description ?? ""}\n${card.personality ?? ""}`.trim().slice(0, 1500) : "",
    player: whoAmI(chat.persona_id)?.name ?? "",
    today: formatDate(cal, at),
    state: STATUS_FIELDS.filter((f) => status[f] && f !== "location" && f !== "home").map((f) => `${f}: ${status[f]!.title}`),
    whereabouts: (() => {
      const placed = placeFinder(chat, entries)(who), loc = status.location, home = status.home?.title ?? "";
      const since = placed && loc && placed === loc.title && loc.day !== null && loc.day !== undefined ? formatDate(cal, { day: loc.day, minute: loc.minute ?? 0 }) : "";
      return { ...(placed ? { at: placed } : {}), ...(since ? { since } : {}), ...(home ? { home } : {}) };
    })(),
    feelings: bondsOf(entries).filter((b) => b.from === who).map((b) => `${b.to}: ${b.label || "no particular word for it"} (${b.score}/100)`),
    goals,
    known,
    lately,
    threads,
    discretion: discretions(entries, chat)[who],
    pressure: pressureOf(mine.slice(-3).map((e) => { const o = dataOf(e).outcome; return { succeeded: o === "succeeded" ? true : o === "failed" ? false : null }; }), at.day - oldest),
  };
}

/**
 * What someone did to the story's threads, checked against the threads there
 * are. Everything the Offstage does to one is private — a new matter moving
 * out of sight, a step on an old one — so a plot never names itself on a page
 * the story or its author can see. A thread comes into the open only when the
 * story shows it, and the Steward, reading the story, says so.
 *
 * The one exception is settling a thread the story already has: when it
 * worked and left something true in the world, the thread is settled where
 * everyone sees, in the words of what became true — which have already been
 * checked for pointing at anyone.
 */
function threadMoves(r: ReturnType<typeof ruleOn>, outcome: "succeeded" | "failed", who: string, entries: ChronicleEntry[],
  base: Record<string, unknown>, next: () => number, everyone: string[] = []) {
  const known = threadsOf(entries, { hidden: true });
  // Threads moved by one decision are one matter seen from two sides — the wedding, and the plot against it.
  const together = r.threads.map((m) => {
    const key = groupKey(m.name);
    return (known.find((t) => t.key === key) ?? known.find((t) => Math.min(t.key.length, key.length) >= 6 && (t.key.includes(key) || key.includes(t.key))))?.key ?? key;
  }).filter(Boolean);
  const out: ChronicleEntry[] = [];
  const kept: { move: string; name: string; note: string }[] = [];
  let secretOpen = known.filter((t) => t.hidden && t.open).length;
  for (const m of r.threads) {
    const key = groupKey(m.name);
    if (!key) continue;
    // The same matter under a slightly different name is the same matter.
    const same = known.find((t) => t.key === key)
      ?? known.find((t) => Math.min(t.key.length, key.length) >= 6 && (t.key.includes(key) || key.includes(t.key)));
    let move = m.move;
    if (move === "open" && same?.open) move = "advance";
    if (move !== "open" && !same) { r.notes.push(`moved a thread there is none of: ${m.name}`); continue; }
    if (move !== "open" && !same!.open) { r.notes.push(`moved a thread already settled: ${same!.title}`); continue; }
    if (move === "advance" && outcome === "failed") { r.notes.push(`it failed, so ${same!.title} did not move on`); continue; }
    if (move === "settle" && outcome === "failed") { r.notes.push(`it failed, so ${same!.title} is not settled`); continue; }
    if (move === "open" && secretOpen >= 12) { r.notes.push("too many matters already moving out of sight"); continue; }
    if (kept.some((k) => groupKey(k.name) === (same?.key ?? key))) continue;
    const note = m.note || r.act;
    const data = { by: who, move, people: [...new Set([who, ...namedIn(`${m.name} ${note}`, everyone)])],
      related: together.filter((k) => k !== (same?.key ?? key)) };
    if (move === "open") {
      out.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "thread", subject: same?.key ?? key, title: m.name, amount: 1, body: note, data, created_at: next() }));
      secretOpen++;
    } else if (move === "settle") {
      out.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "thread", subject: same!.key, title: same!.title, amount: -1, body: note, data, created_at: next() }));
      if (!same!.hidden && r.fact) {
        out.push(normaliseChronicleEntry({ ...base, visibility: "table", id: uid(), kind: "thread", subject: same!.key, title: same!.title, amount: -1,
          body: r.fact, created_at: next() }));
      }
    } else {
      out.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "thread", subject: same!.key, title: "", amount: 0, body: note, data, created_at: next() }));
    }
    kept.push({ move, name: same?.title ?? m.name, note });
  }
  return { entries: out, kept };
}

/**
 * One run: a few people, each deciding from inside their own head, checked in
 * code, rolled where the outcome is in doubt, and written to the ledger. The
 * narrator gets only what became true and what could be noticed; a threat to
 * the player's character becomes a question, then a scene — never an outcome.
 */
/** Chats whose world is moving right now: one turn at a time, or two replies close together give two people the same day's turn. */
/** Runs under way, by chat, and when each began. */
const offstageBusy = held_(new Map<string, number>());
/** Longer than any run could honestly take, every request in it timed out: a run claiming more is gone, not going. */
const OFFSTAGE_STALE_MS = 30 * 60_000;

/**
 * One question to the Offstage's model (and the other background readers that share it: the cast's wants, scene
 * takes, the ripple, gossip, whereabouts, the census), answered without streaming, under the trustworthy-output rules
 * of D-0040 (D-0041):
 * - **Asked once.** No immediate second asking: a reading that ran out of room while thinking earns the *next* reading
 *   of this provider and model more room (twice, to STEWARD_ROOM_CAP), and a room that then works is kept, the same
 *   learned room the Steward uses (`learnRoom`). No call is made to find it.
 * - **Unfinished thinking is never an answer.** The answer is what it wrote (less a half line, if cut off); its thinking
 *   stands in only when the reading finished and ends in whole lines of the answer's form (`finalLines`), and only if
 *   the caller can use them. A cut-off reading's drafts never become world events.
 * - **Said how it ended.** Finish reason, output source, room and tokens go to the run's diagnostics (`metered`).
 */
type OffstageAnswer = { said: string; thought: string; stop: string; answer: string; source: string; room: number; cut: boolean; thinking: number };
const offstageLine = (line: string) => /^\W*(?:[A-Z][A-Z' ]{0,24}[A-Z]|\d+)\s*\|/.test(fielded(line)) || /^\W*NONE\W*$/i.test(line);
async function askOffstage(conn: any, fold: boolean, system: string, prompt: string, usable: (said: string, thought: string) => boolean,
  o: { temperature?: number; reader?: string } = {}): Promise<OffstageAnswer> {
  let said = "", thought = "", stop = "", thinking = 0;
  const room = answerRoom(Math.max(usualRoom(conn), learnedRoom(conn), thinkingOutRoom(conn)), system + prompt);
  for await (const chunk of generate({
    ...conn, system: fold ? "" : system,
    messages: [{ role: "user", content: fold ? `${system}\n\n---\n\n${prompt}` : prompt }],
    sampling: { temperature: o.temperature ?? 0.8, maxTokens: room, topP: 1, minP: 0, repetitionPenalty: 1, frequencyPenalty: 0, presencePenalty: 0, stream: false, reasoningEffort: "off" },
  })) {
    if (chunk.kind === "text") said += chunk.text;
    else if (chunk.kind === "reasoning") thought += chunk.text;
    else if (chunk.kind === "stop") stop = chunk.reason;
    else if (chunk.kind === "usage") thinking += (chunk as any).thought ?? 0;
    if (said.length > 6000) break;
  }
  const cut = /^(length|max_tokens|max_output_tokens)$/i.test(stop);
  const finished = !!stop && !cut;
  let answer = "", source = "none";
  const wrote = withoutThinking(said).trim();
  if (wrote) {
    answer = cut ? wrote.split(/\r?\n/).slice(0, -1).join("\n") : wrote;
    source = "answer";
  } else if (thought.trim()) {
    const tail = finished ? finalLines(thought, offstageLine) : "";
    if (tail && (usable("", tail) || /^\W*NONE\W*$/i.test(tail))) { answer = tail; source = "the final lines of its thinking"; }
    else source = "thinking only";
  }
  // The room it earns, or keeps: more for the next reading after running out while thinking; what worked, kept.
  // Cut off with nothing written: its room went on thinking, shown or not (a provider may hide it).
  if (!answer && cut && !wrote) roomRanOut(conn, room);
  else if (answer) { learnRoom(conn, room); roomRanOut(conn, 0); }
  const m = spend.getStore();
  if (m) m.calls.push({ reader: o.reader ?? "", finish: stop || "not given", source, room, thinking });
  return { said, thought, stop, answer, source, room, cut, thinking };
}

/** An answer with nothing usable in it, said as what happened (D-0041: a failed reading, never a choice to do nothing). */
function emptyAnswer(a: Pick<OffstageAnswer, "said" | "stop" | "source" | "room" | "cut" | "thinking">): string {
  if (a.source === "answer") return "Its model answered, but not in the lines it was asked for.";
  if (a.cut && a.source === "thinking only") return `Its model ran out of room while thinking (${a.thinking || "all"} of ${a.room} tokens) and wrote no answer; its next reading has more room.`;
  if (a.source === "thinking only") return "Its model only thought, and wrote no answer.";
  if (/refus|filter|safety|block/i.test(a.stop)) return `Its model's provider would not answer (${a.stop}).`;
  if (a.cut) return `Its model ran out of room (${a.room} tokens) before writing anything; its next reading has more room.`;
  return `Its model sent back an empty answer${a.stop && a.stop !== "stop" ? ` (it stopped on: ${a.stop})` : ""}.`;
}

function offstageRun(chatId: string, o: { manual?: boolean; midday?: boolean } = {}) {
  return metered(() => offstageRunNow(chatId, o));
}
async function offstageRunNow(chatId: string, o: { manual?: boolean; midday?: boolean }) {
  const began = offstageBusy.get(chatId);
  if (began && Date.now() - began < OFFSTAGE_STALE_MS) {
    const mins = Math.round((Date.now() - began) / 60_000);
    return { acted: 0, quiet: 0, threats: 0, busy: true, note: `The world offstage is already taking its turn — it began ${mins < 1 ? "moments" : `${mins} minute${mins === 1 ? "" : "s"}`} ago. Its result will be under Its last runs.` };
  }
  const mine = Date.now();
  offstageBusy.set(chatId, mine);
  try {
    const r: { acted?: number; quiet?: number; unread?: number; threats?: number; goals?: number; note?: string; error?: string; yielded?: boolean; setAside?: boolean } =
      await offstageTurnOf(chatId, o).catch((e: any) => ({ error: e?.message || "The Offstage stopped partway." }));
    // What was done, traced to where the player's character is: the plots whose effects would reach her, queued to
    // play out in the story.
    if (!r.yielded && !r.setAside && r.acted) {
      const w: { landed: number; looked: number; again?: number; off?: boolean; error?: string } =
        await rippleOf(chatId, mine).catch((e: any) => ({ landed: 0, looked: 0, error: e?.message || "" }));
      // Always said, so it can be seen to have run: what reached her scene, that nothing would yet, or why it failed.
      const said = w.error ? `The ripple could not be read: ${w.error}`
        : w.landed ? (w.landed === 1 ? "1 thing done offstage is on its way to your scene" : `${w.landed} things done offstage are on their way to your scene`)
        : w.again ? `Traced ${w.looked} ${w.looked === 1 ? "plot" : "plots"} to your scene — what would reach you is already on its way, or was just felt`
        : w.looked ? `Traced ${w.looked} ${w.looked === 1 ? "plot" : "plots"} to your scene — none would reach you yet`
        : w.off ? "The ripple is off: How much news reaches you is at nothing" : "";
      if (said) r.note = [r.note, said].filter(Boolean).join(" · ");
    }
    // Once a day, and when run by hand: what the chat's own cast want, in the scene or away.
    if (!o.midday && !r.yielded && !r.setAside) {
      const w = await castWantsOf(chatId).catch((e: any) => ({ goals: 0, ended: 0, error: e?.message || "" }));
      if (w.goals || w.ended) {
        r.goals = (r.goals ?? 0) + w.goals;
        const said = [w.goals && `${w.goals} of the cast came to want something`, w.ended && `${w.ended} of their aims ended`].filter(Boolean).join("; ");
        r.note = [r.note, said].filter(Boolean).join(" · ");
      } else if (w.error && !r.error && !/Set aside for a story reply/.test(w.error)) r.note = [r.note, `The cast's wants could not be read: ${w.error}`].filter(Boolean).join(" · ");
    }
    logOffstage(chatId, o.manual ? "manual" : o.midday ? "midday" : "day", r);
    return r;
  } finally { if (offstageBusy.get(chatId) === mine) offstageBusy.delete(chatId); }
}

/**
 * What a background run spent, where the provider says (A15 item 7). A run (the Offstage's day, a stir, a Steward
 * reading) is metered by running it inside `metered`; every model call made under it adds the usage its provider
 * reported. A reply is not metered here: it keeps its own count on its message.
 */
type BackgroundCall = { reader: string; finish: string; source: string; room: number; thinking: number };
const spend = new AsyncLocalStorage<{ tokens: number; read: number; calls: BackgroundCall[] }>();
const metered = <T>(f: () => Promise<T>) => spend.run({ tokens: 0, read: 0, calls: [] }, f);
async function* generate(a: Parameters<typeof providerGenerate>[0]) {
  for await (const chunk of providerGenerate(a)) {
    if (chunk.kind === "usage") { const m = spend.getStore(); if (m) { m.tokens += chunk.tokens || 0; m.read += chunk.read || 0; } }
    yield chunk;
  }
}
const spent = () => spend.getStore() ?? { tokens: 0, read: 0, calls: [] as BackgroundCall[] };

/** One run, kept: what came of it, or why nothing did — so a still world always says why, even after a restart. */
function logOffstage(chatId: string, kind: string, r: { acted?: number; quiet?: number; unread?: number; goals?: number; note?: string; error?: string }) {
  try {
    const m = spent();
    // How each of its readings ended (D-0041): finish reason, where the answer came from, the room, the thinking.
    const diagnostics = JSON.stringify({ acted: r.acted ?? 0, chose_nothing: r.quiet ?? 0, unread: r.unread ?? 0, tokens: m.tokens, read: m.read, calls: m.calls.slice(0, 24) });
    db.query("INSERT INTO offstage_runs (id, chat_id, kind, note, acted, goals, problem, created_at, tokens, read_tokens, diagnostics) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run(uid(), chatId, kind, r.note ?? (r.acted || r.quiet ? "" : "Nobody moved."), (r.acted ?? 0) + (r.quiet ?? 0), r.goals ?? 0, r.error ?? "", now(), m.tokens, m.read, diagnostics);
    db.query("DELETE FROM offstage_runs WHERE chat_id = ? AND id NOT IN (SELECT id FROM offstage_runs WHERE chat_id = ? ORDER BY created_at DESC LIMIT 40)").run(chatId, chatId);
  } catch { /* the log is for reading; a run that cannot be logged has still run */ }
}

/**
 * What everyone at the table wants: the chat's own cast, read once a day. The Offstage moves only those away from
 * the player — the story plays the rest — so the people in the scene never came to want anything of their own, and
 * the cast who were away but had no aim waited behind everyone who had one. One reading of the whole cast: for each,
 * whether what they wanted has come to pass or is lost, and, for anyone with nothing to want now, what they do.
 */
export async function castWantsOf(chatId: string): Promise<{ goals: number; ended: number; note?: string; error?: string }> {
  const s = getSettings();
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return { goals: 0, ended: 0, error: "No such chat." };
  const entries = chronicleOf(chatId);
  const at = clockOf(calendarOf(chatId), entries);
  const player = whoAmI(chat.persona_id)?.name ?? "";
  const dead = deadIn(entries);
  const status = statusOf(entries);
  const whereNow = presenceOf(chat, entries);
  const outside = outsideTheWorld(chat, s);
  const members = (membersOf(chat) as any[]).filter((m) => m.name && m.name !== player && !dead.has(m.name) && !outside.has(m.name));
  if (!members.length) return { goals: 0, ended: 0 };
  const active = agendasOf(entries).filter((g) => g.status === "active" && g.who);
  const conn = offstageConnection(s);
  const fold = needsFoldedSystem(conn.model);
  const asOf = storyMark();
  const recent = (db.query("SELECT id, name, content FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 10").all(chatId) as any[]).reverse();
  // What it reads is the scene as it stands: what it makes of it — a goal come to pass, a new one taken up — is that
  // scene's, and goes with it when it is swiped. A goal "achieved" in a take nobody kept was never achieved.
  const from = recent.at(-1)?.id ?? null;
  const recap = latestRecap(chat);
  // What else the day held (D-0038): it reads the last ten messages, and a long day's earlier turns — an oath sworn
  // at noon, a rival killed in the morning — were lost to it. Not more of the story, but what the record already
  // keeps of it: the events read from the story since yesterday, outside those ten. The latest twelve.
  const shown = new Set(recent.map((r: any) => r.id));
  const earlier = liveEntries(entries).filter((e) => e.kind === "event" && ["steward", "narrator", "user"].includes(e.source)
    && (e.day ?? at.day) >= at.day - 1 && !(e.message_id && shown.has(e.message_id)) && String(e.title ?? "").trim())
    .sort((a, b) => a.created_at - b.created_at).slice(-12);
  const lineFor = (m: any) => {
    const theirs = active.filter((g) => g.who === m.name);
    const where = (status[m.name] as any)?.location?.title;
    const card = String(m.description ?? "").replace(/\s+/g, " ").slice(0, 240);
    // In the scene as Story World tells it (see inScene): "in the scene with her" for Emeric at the Eyrie shaped
    // what he was given to want around a room he was not in.
    const w = whereNow(m.name);
    return `- ${m.name} — ${w === "here" ? `in the scene with ${player || "the player"}` : w === "away" ? "away from the scene" : "whereabouts not established"}${where ? `, at ${where}` : ""}${card ? `. ${card}` : ""}\n  Wants now: ${theirs.length ? theirs.map((g) => `${g.goal} (${g.horizon})`).join("; ") : "nothing yet"}`;
  };
  const system = "You read a story and say what each of its people wants: the aims they are working toward over days, from who they are and where they stand. You never continue the story and never explain yourself.";
  const prompt = [
    recap ? `How things stood, from the story's latest recap:\n${recap.content.replace(/\s+/g, " ").slice(0, 1500)}` : "",
    earlier.length ? `Earlier, since yesterday, as the story's record has it:\n${earlier.map((e) => `- ${clip(e.title, 160)}${e.body ? ` (${clip(e.body, 120)})` : ""}`).join("\n")}` : "",
    `Where the story is now:\n\n${recent.map((r: any, i: number, all: any[]) => `${r.name ? `${r.name}: ` : ""}${trimmed(storyOnly(readAs("offstage", r, all.length - 1 - i)), 600)}`).join("\n\n")}`,
    `The player's character: ${player || "the player"} — never someone you choose for.`,
    `The people:\n${members.map(lineFor).join("\n")}`,
    "For each person, as the story now stands:",
    HORIZON_RULE,
    "- If what they want has come to pass in the story: DONE | their name | what they wanted, as listed | how it came about",
    "- If it can no longer happen, or they have plainly given it up: DROPPED | their name | what they wanted, as listed | why",
    "- If they want nothing now, or what they wanted is over: GOAL | their name | what they want now, in a few words | " + HORIZON_PICK.replace(/^how far ahead it looks: /, "") + " | why, from where they stand",
    // A lasting want is not crowded out by tasks (author's ruling 4, 20 Dec): wanting to belong to someone is not
    // keeping them safe. Only lifelong, only shown, only one no aim of theirs already is.
    "- If the story shows a lasting desire of theirs — private, conflicted or reluctantly admitted, even taken back — that is part of who they are and that none of their aims already is, also: GOAL | their name | that desire | lifelong | why. Wanting to belong to someone, or to be someone's, is not the same as a task like keeping them safe. Never for a passing remark.",
    LIFELONG_RULE,
    "A goal is something they would work toward over days — not a feeling, not one act — and their own: a captor has a purpose for his captives, a guard an oath, a prisoner a way out, a schemer a next move. Everyone wants something. Never a goal for the player's character. Nothing else.",
  ].filter(Boolean).join("\n\n");
  let asked: OffstageAnswer;
  try {
    asked = await askOffstage(conn, fold, system, prompt, (_s, th) => /^\W*(GOAL|DONE|DROPPED)\W*\|/im.test(fielded(th)), { reader: "the cast's wants" });
  } catch (e: any) { return { goals: 0, ended: 0, error: e?.message || "The Offstage could not be reached." }; }
  // No answer is a failed reading, said as one — never everyone wanting nothing (D-0041).
  if (!asked.answer.trim()) return { goals: 0, ended: 0, error: emptyAnswer(asked) };
  const answer = fielded(asked.answer);
  const same = (a: string, b: string) => a.toLowerCase().trim() === b.toLowerCase().trim();
  // A name as the model gives it, to the member it means: whole, or by the part of it that is theirs.
  const member = (name: string) => members.find((m) => same(m.name, name)) ?? members.find((m) => firstMention(name, m.name) >= 0);
  let t = now();
  const add: ChronicleEntry[] = [];
  const ending = new Set<string>();
  for (const line of answer.split(/\r?\n/)) {
    const m = /^\W*(DONE|DROPPED|ACHIEVED|ABANDONED)\W*\|\s*([^|]+)\|\s*([^|]+)(?:\|\s*(.+))?$/i.exec(line.trim());
    if (!m) continue;
    const who = member(m[2].replace(/[*_"]/g, ""));
    if (!who) continue;
    const theirs = active.filter((g) => g.who === who.name && !ending.has(g.id));
    // The goal it names — or their only one, if what it says shares a word with it. Not just because they have one:
    // "DONE | Jaime | <a paragraph of the story>", from a small model writing prose where a line should be, ended
    // the only aim he had.
    const said = new Set(m[3].toLowerCase().split(/[^a-z0-9']+/).filter((w) => w.length > 3));
    const shares = (goal: string) => goal.toLowerCase().split(/[^a-z0-9']+/).some((w) => w.length > 3 && said.has(w));
    const named = m[3].replace(/\s*\((soon|promise|goal|lifelong)\)\s*$/i, "");
    const g = theirs.find((x) => same(x.goal, named) || x.goal.toLowerCase().includes(named.toLowerCase().trim().slice(0, 24)))
      ?? (theirs.length === 1 && shares(theirs[0].goal) && m[3].split(/\s+/).length <= 40 ? theirs[0] : undefined);
    if (!g) continue;
    // A lifelong ambition is not ended without a lasting reason (D-0042): the same standard as the Steward's.
    if (!mayEnd(g.horizon, /DONE|ACHIEVED/i.test(m[1]) ? "achieved" : "abandoned", m[4] ?? "")) continue;
    ending.add(g.id);
    add.push(normaliseChronicleEntry({ id: uid(), kind: "agenda", subject: g.who, title: "", source: "offstage", visibility: "private",
      message_id: from, day: at.day, minute: at.minute, created_at: t++,
      data: { of: g.id, status: /DONE|ACHIEVED/i.test(m[1]) ? "achieved" : "abandoned", how: (m[4] ?? "").trim().slice(0, 300) } }));
  }
  const still = active.filter((g) => !ending.has(g.id));
  const wanting = stirGoals(answer, { player, dead, active: still })
    .map((g) => ({ ...g, who: member(g.who)?.name ?? "" }))
    // One new aim for someone with none; and, beside their tasks, a lifelong desire if they hold no lifelong aim yet
    // (author's ruling 4, 20 Dec): a person-wide "already has an aim" crowded out who they are. stirGoals has already
    // refused one alike to an aim they hold.
    .filter((g) => g.who && (!still.some((x) => x.who === g.who) || (g.horizon === "lifelong" && !still.some((x) => x.who === g.who && x.horizon === "lifelong"))));
  const once = new Set<string>();
  for (const g of wanting) {
    if (once.has(g.who)) continue;
    once.add(g.who);
    add.push(normaliseChronicleEntry({ id: uid(), kind: "agenda", subject: g.who, title: g.goal, body: g.why, source: "offstage",
      visibility: "private", message_id: from, day: at.day, minute: at.minute, created_at: t++, data: { cast: true, horizon: g.horizon } }));
  }
  if (movedOn(recent.map((r) => r.id), asOf)) return { goals: 0, ended: 0, note: "The story changed while the cast was being read; nothing was kept." };
  if (add.length) copyChronicle(add, chatId);
  if (!add.length && !answer.trim()) return { goals: 0, ended: 0, error: emptyAnswer(asked) };
  return { goals: once.size, ended: ending.size };
}

/**
 * What the people in the scene make of what just happened in it. The Offstage moves only those away, and the daily
 * reading gives everyone an aim — but nobody in the room ever stopped to think about what they had just seen: a lie
 * told to the king in front of them was forgotten the moment it was said. Now, after a reading that found something
 * happen, each person there who it touches has a private take on it, may come to feel differently about someone,
 * and may take up something new to do about it. The takes reach the narrator as what drives them; the feelings go
 * into the bonds a step at a time, like every other; the aims join the rest.
 *
 * One ask per reading that found anything, never per message, and nothing when nobody but the player was there.
 */
export async function sceneTakes(chatId: string): Promise<{ takes: number; error?: string }> {
  const s = getSettings();
  if (s.story_world === "0" || s.scene_takes === "0") return { takes: 0 };
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return { takes: 0 };
  const entries = chronicleOf(chatId);
  const live = liveEntries(entries);
  // What happened that nobody has thought about yet: the scene's events since the last takes, the latest few.
  const thought = new Set(live.filter((e) => e.kind === "take").flatMap((e) => (Array.isArray(dataOf(e).events) ? dataOf(e).events : []).map(String)));
  const fresh = live.filter((e) => e.kind === "event" && e.source === "steward" && !e.proposed && !thought.has(e.id)).slice(-5);
  if (!fresh.length) return { takes: 0 };
  const player = whoAmI(chat.persona_id)?.name ?? "";
  const dead = deadIn(entries);
  const outside = outsideTheWorld(chat, s);
  const nobody = nonPeople(entries, statusOf(entries));
  // Who was there to make something of it: on evidence of presence, as for what anyone comes to know (D-0031), not
  // for having no place on record. Jaime, of the party and nowhere on record, took Melda's news at the ford as if he
  // had heard it (I-W18).
  const isHere = presentOnEvidence(chat, entries);
  const cast = peopleOfChat(chatId).filter((p) => !dead.has(p));
  const listed = new Set(fresh.flatMap((e) => (/^With (.+)\.$/.exec(e.body ?? "")?.[1] ?? "").split(/,\s*/))
    .map((n) => cast.find((c) => c.toLowerCase() === n.trim().toLowerCase() || meansPerson(n, c))).filter(Boolean) as string[]);
  const there = [...new Set([
    ...peopleOf(chat).filter((p: any) => p.present && !p.note && isHere(p.name)).map((p: any) => p.name),
    ...listed])].filter((n) => n && n !== player && !dead.has(n) && !outside.has(n) && !nobody.has(n)).slice(0, 8);
  // Marked as thought about either way, so the same events are not asked about again after every reading.
  const at = clockOf(calendarOf(chatId), entries);
  const recent = (db.query("SELECT id, name, content FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 8").all(chatId) as any[]).reverse();
  const from = recent.at(-1)?.id ?? null;
  const mark = (n: number) => normaliseChronicleEntry({ id: uid(), kind: "take", subject: "", title: "", source: "offstage", visibility: "private",
    message_id: from, day: at.day, minute: at.minute, created_at: now() + n, data: { events: fresh.map((e) => e.id) } });
  if (!there.length) { copyChronicle([mark(0)], chatId); return { takes: 0 }; }
  const bonds = bondsOf(entries);
  const goals = agendasOf(entries).filter((g) => g.status === "active");
  // Who each of them is, as fully as the room allows: a take is only worth having if it is theirs.
  const cards = new Map((db.query("SELECT name, description, personality FROM characters").all() as any[])
    .map((c) => [c.name, { who: String(c.description ?? "").replace(/\s+/g, " ").trim(), how: String(c.personality ?? "").replace(/\s+/g, " ").trim() }]));
  const status = statusOf(entries);
  const lastTake = new Map<string, string>();
  for (const e of live) if (e.kind === "take" && e.subject && e.title) lastTake.set(e.subject, e.title);
  const lineFor = (who: string) => {
    const card = cards.get(who);
    const feels = bonds.filter((b) => b.from === who && (there.includes(b.to) || b.to === player) && (b.label || Math.abs(b.score - 50) >= 10))
      .map((b) => `${b.to}: ${b.label || (b.score > 50 ? "warm" : "cold")} (${b.score}/100)${b.memory ? ` — ${clip(b.memory, 100)}` : ""}`).slice(0, 5);
    const wants = goals.filter((g) => g.who === who).map((g) => g.goal).slice(0, 3);
    const mood = (status[who] as any)?.mental?.title;
    const parts = [
      card?.how ? `Personality: ${clip(card.how, 600)}` : "",
      card?.who ? `Who they are: ${clip(card.who, card.how ? 500 : 900)}` : "",
      mood ? `In their head right now: ${mood}` : "",
      wants.length ? `Wants: ${wants.join("; ")}` : "",
      feels.length ? `Feels: ${feels.join("; ")}` : "",
      lastTake.get(who) ? `Last thought on things: ${lastTake.get(who)}` : "",
    ].filter(Boolean);
    return `- ${who}${parts.length ? `\n  ${parts.join("\n  ")}` : ""}`;
  };
  const conn = takesConnection(s);
  const fold = needsFoldedSystem(conn.model);
  const asOf = storyMark();
  const system = "You read a scene and say what each person who was there privately makes of what just happened: what they think, suspect, feel and mean to do about it, as themselves. You never continue the story and never explain yourself.";
  const prompt = [
    `The scene:\n\n${recent.map((r: any, i: number, all: any[]) => `${r.name ? `${r.name}: ` : ""}${trimmed(storyOnly(readAs("takes", r, all.length - 1 - i)), 700)}`).join("\n\n")}`,
    `What just happened:\n${fresh.map((e) => `- ${e.title}`).join("\n")}`,
    `The player's character: ${player || "the player"} — never someone you speak for.`,
    `Who was there:\n${there.map(lineFor).join("\n")}`,
    "For each person it touches — skip anyone it would not, given who they are:",
    "- TAKE | their name | what they privately make of it, in one or two sentences, as they would think it: their voice, their values, their pride and their blind spots. Not a summary of what happened, and nothing they could not have seen or known. Something new since their last thought — if this changes nothing for them, leave them out rather than say it again.",
    "- FEEL | their name | whom | warmer or colder | why, in a few words — only when it truly moves how they feel about someone",
    `- AIM | their name | what they now mean to do about it, in a few words | how far ahead it looks: ${HORIZON_WORDS} | why — only when it gives them something new to pursue`,
    "Each from their own personality and where they stand, never a stock reaction: the same moment wounds one, amuses another, is leverage to a third, and means nothing to a fourth. Someone who would not care stays out. Someone set on something already reads it in that light. Nothing for the player's character. Nothing else.",
  ].join("\n\n");
  let asked: OffstageAnswer;
  try {
    asked = await askOffstage(conn, fold, system, prompt, (_s, th) => /^\W*(TAKE|FEEL|AIM)\W*\|/im.test(fielded(th)), { reader: "scene takes" });
  } catch (e: any) {
    if (e instanceof YieldedToReply) return { takes: 0 };
    return { takes: 0, error: e?.message || "Story World could not be reached." };
  }
  if (movedOn(recent.map((r) => r.id), asOf)) return { takes: 0 };
  if (!asked.answer.trim()) return { takes: 0, error: emptyAnswer(asked) };
  const answer = fielded(asked.answer);
  const same = (a: string, b: string) => a.toLowerCase().trim() === b.toLowerCase().trim();
  const person = (name: string, among: string[]) => { const n = name.replace(/[*_"]/g, "").trim(); return among.find((p) => same(p, n)) ?? among.find((p) => firstMention(n, p) >= 0); };
  const add: ChronicleEntry[] = [mark(0)];
  let t = now() + 1;
  const took = new Set<string>(), aimed = new Set<string>();
  const moved = new Map<string, number>();
  const base = { source: "offstage" as const, message_id: from, day: at.day, minute: at.minute };
  for (const raw of answer.split(/\r?\n/)) {
    const line = raw.trim();
    let m = /^\W*TAKE\W*\|\s*([^|]+)\|\s*(.+)$/i.exec(line);
    if (m) {
      const who = person(m[1], there);
      const text = clip(m[2].replace(/\s*\|\s*$/, ""), 400);
      // The same thought again is not a new take (I-W9).
      if (!who || took.has(who) || text.length < 8 || (lastTake.has(who) && alike(lastTake.get(who)!, text))) continue;
      took.add(who);
      add.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "take", subject: who, title: text, visibility: "private", created_at: t++,
        data: { events: fresh.map((e) => e.id) } }));
      continue;
    }
    m = /^\W*FEEL\W*\|\s*([^|]+)\|\s*([^|]+)\|\s*([^|]+)(?:\|\s*(.+))?$/i.exec(line);
    if (m) {
      const who = person(m[1], there), to = person(m[2], [...cast, player].filter(Boolean));
      const way = /warm|closer|fond|trust|grateful|admir|love|better/i.test(m[3]) ? 1 : /cold|distrust|resent|hate|angr|fear|wary|worse|contempt/i.test(m[3]) ? -1 : 0;
      if (!who || !to || who === to || !way) continue;
      const k = `${who}\u0000${to}`;
      if ((moved.get(k) ?? 0) !== 0 || [...moved.keys()].filter((x) => x.startsWith(`${who}\u0000`)).length >= 2) continue;
      moved.set(k, way);
      add.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "bond", subject: who, object: to, amount: way * BOND_STEP, visibility: "private",
        body: clip(m[4] ?? "", 200), created_at: t++ }));
      continue;
    }
    m = /^\W*AIM\W*\|\s*([^|]+)\|\s*([^|]+)(?:\|\s*(.+))?$/i.exec(line);
    if (m) {
      const who = person(m[1], there);
      const goal = clip(m[2], 160);
      if (!who || aimed.has(who) || goal.length < 6 || goals.filter((g) => g.who === who).length >= 3) continue;
      if (goals.some((g) => g.who === who && alike(g.goal, goal))) continue;
      aimed.add(who);
      // The horizon, if given, comes before the why; an answer in the old form (no horizon) is still read.
      const rest = String(m[3] ?? "").split("|").map((x) => x.trim());
      const horizon = horizonOf(rest[0]);
      const why = horizon ? rest.slice(1).join(" ") : rest.join(" ");
      add.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "agenda", subject: who, title: goal, body: clip(why, 300), visibility: "private",
        created_at: t++, data: { cast: true, from: "scene", horizon: horizon ?? "goal" } }));
    }
  }
  copyChronicle(add, chatId);
  if (add.length === 1 && !answer.trim()) return { takes: 0, error: emptyAnswer(asked) };
  return { takes: took.size };
}

/** How many of a day's plots may be sent on to the scene, by the author's dial: none, a few, or most. */
const ripplesFor = (s: Record<string, string>) => {
  const dial = Math.max(0, Math.min(100, Number(s.news_reach ?? 50)));
  return dial <= 0 ? 0 : dial < 34 ? 1 : dial < 67 ? 2 : 3;
};

/**
 * The ripple: what the world did, felt where the player's character is.
 *
 * The people offstage decide from their own heads — Cersei does not know where Yvenna is, or who is with her — so
 * they almost never said that what they did would reach her, and nearly all of it stayed in the ledger: a world
 * busy behind the scenes and a story that never felt it. This reads both sides at once — what was done, and the
 * scene the player's character is in — and traces each plot through the people, places, orders, money and supplies
 * that join it to her. Where it would be felt there, it says how it is first felt and when, and that is queued to
 * play out in the story (see offstageBrief), as an effect: never who was behind it, which stays the player's to
 * find. Each plot is looked at once.
 */
async function rippleOf(chatId: string, since: number): Promise<{ landed: number; looked: number; again?: number; off?: boolean; error?: string }> {
  const s = getSettings();
  const most = ripplesFor(s);
  if (!most) return { landed: 0, looked: 0, off: true };
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return { landed: 0, looked: 0 };
  const entries = chronicleOf(chatId);
  const live = liveEntries(entries);
  const at = clockOf(calendarOf(chatId), entries);
  const player = whoAmI(chat.persona_id)?.name ?? "";
  // Plots that already sent word of themselves on to her are not traced again: they are on their way. Matched to the
  // plot itself — its own news is written with it, a moment after it, or names it — not to whoever did it that day:
  // one plot's news is not every plot of that person's that day.
  const news = live.filter((e) => e.kind === "news");
  const alreadySent = (p: ChronicleEntry) => news.some((n) => dataOf(n).of === p.id
    || (n.subject === p.subject && n.created_at > p.created_at && n.created_at - p.created_at < 50));
  // This run's plots, and any from the last few days never looked at: what worked, or failed in a way that shows.
  const plots = live.filter((e) => e.kind === "offstage" && !dataOf(e).rippled && (dataOf(e).outcome === "succeeded" || dataOf(e).outcome === "failed")
    && !alreadySent(e) && (e.created_at >= since || (e.day !== null && e.day >= at.day - 3)))
    .sort((a, b) => b.created_at - a.created_at).slice(0, 10).reverse();
  if (!plots.length) return { landed: 0, looked: 0 };
  const status = statusOf(entries);
  // Who is with her: those in the scene (see inScene), not every member of the chat — told that Emeric at the Eyrie
  // was with her, a model had him cross the hall to her the same morning.
  const isHere = inScene(chat, entries);
  const here = (membersOf(chat) as any[]).filter((m) => !m.muted && m.name !== player && isHere(m.name)).map((m) => m.name);
  const where = (status[player] as any)?.location?.title ?? "";
  const whereOf = (who: string) => (status[who] as any)?.location?.title ?? "";
  const homeOf = homeFinder(entries);
  // Where each one is, three ways (I-W27): at a place on record, only a home, or nowhere the story has said — never
  // left unmarked, which a model read as near her.
  const whereabouts = (who: string) => !who || here.includes(who) ? ""
    : whereOf(who) ? ` (at ${whereOf(who)})` : homeOf(who) ? ` (whereabouts not on record; lives at ${homeOf(who)})` : " (whereabouts unknown)";
  const asOf = storyMark();
  const recent = (db.query("SELECT id, name, content FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 6").all(chatId) as any[]).reverse();
  const recap = latestRecap(chat);
  const system = "You trace what people did out of sight to where the player's character is: how its effects would reach her scene, through whom or what, and when. You never continue the story and never explain yourself.";
  const prompt = [
    recap ? `How things stood, from the story's latest recap:\n${recap.content.replace(/\s+/g, " ").slice(0, 1500)}` : "",
    `The player's character: ${player || "the player"}${where ? `, at ${where}` : ""}${here.length ? `, with ${here.join(", ")}` : ""}.`,
    `Where the story is now:\n\n${recent.map((r: any, i: number, all: any[]) => `${r.name ? `${r.name}: ` : ""}${trimmed(storyOnly(readAs("offstage", r, all.length - 1 - i)), 500)}`).join("\n\n")}`,
    `What was done out of sight:\n${plots.map((e, i) => `${i + 1}. ${e.subject}${whereabouts(e.subject ?? "")}: ${e.title}${dataOf(e).outcome === "failed" ? " (it failed)" : ""}${dataOf(e).fact ? ` — so now: ${dataOf(e).fact}` : ""}`).join("\n")}`,
    `For each of these whose effects would truly reach ${player || "the player's character"} where she is — an order that changes how she is kept, a visitor, a letter, money or men that arrive or stop, someone near her who now acts differently because of it, a decree read out, a debt called in — one line:`,
    "LANDS | its number | how it is first felt where she is, as it would begin in a scene: what happens, who does it, what changes — never who was secretly behind it | in how many days",
    `Only what is still to come: nothing the story above already shows happening. Follow real routes: who carries it, how far, how long. What someone did happens where they are; for someone whose whereabouts are unknown, or who is only known to live somewhere, it happened there, not near her. Someone far from her, or not known to be near, does not appear at her side: what they did reaches her by a rider, a letter, a rumour, or someone already near her — and only as fast as that could travel. A letter or message carries what its writer put in it, in their tone: never make an ordinary one a threat. Leave out what could not reach her, or would not yet. At most ${most + 2}. Nothing else.`,
  ].filter(Boolean).join("\n\n");
  const conn = offstageConnection(s);
  const fold = needsFoldedSystem(conn.model);
  let asked: OffstageAnswer;
  try {
    asked = await askOffstage(conn, fold, system, prompt, (_s, th) => /^\W*LANDS?\W*\|/im.test(fielded(th)), { reader: "the ripple" });
  } catch (e: any) {
    if (e instanceof YieldedToReply) return { landed: 0, looked: 0 };
    return { landed: 0, looked: plots.length, error: e?.message || "The Offstage could not be reached." };
  }
  if (!asked.answer.trim()) return { landed: 0, looked: plots.length, error: emptyAnswer(asked) };
  const answer = fielded(asked.answer);
  let t = now();
  const add: ChronicleEntry[] = [];
  const used = new Set<number>();
  let again = 0;
  for (const line of answer.split(/\r?\n/)) {
    if (add.length >= most) break;
    const m = /^\W*LANDS?\W*\|\s*#?(\d+)\W*\|\s*([^|]+?)\s*(?:\|\s*(.+))?$/i.exec(line.trim());
    if (!m) continue;
    const n = Number(m[1]) - 1;
    const plot = plots[n];
    const felt = m[2].trim();
    if (!plot || used.has(n) || saysNothing(felt) || felt.length < 12) continue;
    // Not the same scene twice: someone keeping at one scheme day after day is not felt twice over, the same way.
    // Not felt twice: on its way already, or felt in the last week.
    if ([...news, ...add].some((e) => (dataOf(e).state !== "arrived" || (e.day ?? 0) >= at.day - 7) && sameNews(felt, e.title))) { again++; continue; }
    // Already in the story: the scene it was read against shows it happening. Jaime at the forge, his left-handed grip
    // on the anvil, was queued to come after the reply that played it — and was offered again, turn after turn.
    if (shownIn(felt, recent.map((r) => r.content).join("\n"))) { again++; continue; }
    used.add(n);
    const days = Math.max(0, Math.min(30, daysIn(m[3] ?? "") ?? 1));
    // Played out as a scene, with no name behind it: the effect is the story's; whose doing it was is the player's to find.
    add.push(normaliseChronicleEntry({ id: uid(), kind: "news", subject: plot.subject, title: felt, body: "",
      message_id: plot.message_id, day: at.day, minute: at.minute, source: "offstage", visibility: "private", created_at: t++,
      data: { due: at.day + days, state: "travelling", tries: 0, touches: true, mode: "scene", ripple: true, of: plot.id, ...(where ? { at: where } : {}) } }));
  }
  // A plot undone, or a scene swiped, while it was being traced: nothing of this tracing stands. Looked at again next run.
  if (movedOn([...plots.map((e) => e.message_id), ...recent.map((r) => r.id)], asOf)) return { landed: 0, looked: 0, again: plots.length };
  if (add.length) copyChronicle(add, chatId);
  // Each plot looked at once, whether or not it reached her: not asked about again every run.
  const mark = db.query("UPDATE chronicle SET data = ? WHERE id = ?");
  for (const e of plots) mark.run(JSON.stringify({ ...dataOf(e), rippled: true }), e.id);
  if (!add.length && !answer.trim()) return { landed: 0, looked: plots.length, error: emptyAnswer(asked) };
  return { landed: add.length, looked: plots.length, again };
}

/**
 * Someone has died. Their goals end with them; and the world hears of it: a death changes what people want,
 * so the Offstage reads the story once more and gives the people it touches something new to want. Not
 * awaited: the reply that told of it is already done.
 */
/**
 * What follows from a death — the dead's goals ended, the living stirred by it — belongs to the words it was read
 * from, as the death does: a take swiped away takes the death back, and with it everything that came of it. Before,
 * only the death went; the revenge it stirred and the goals it ended stayed, from a scene that never happened.
 */
function afterDeaths(chatId: string, deaths: { who: string; evidence: string; message_id?: string | null }[]) {
  const from = deaths.map((d) => d.message_id).filter(Boolean).at(-1) ?? null;
  endGoalsOf(chatId, deaths.map((d) => d.who), from);
  const s = getSettings();
  if (levelOf(s.offstage_level) === "off" || s.story_world === "0") return;
  offstageStir(chatId, deaths.map((d) => `${d.who} has died: "${d.evidence}"`), "death", from).catch(() => {});
}

/** The goals of the dead end with them, marked as such. */
function endGoalsOf(chatId: string, who: string[], from: string | null = null) {
  const entries = chronicleOf(chatId);
  const at = clockOf(calendarOf(chatId), entries);
  let t = now();
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const ended = agendasOf(entries).filter((g) => g.status === "active" && who.some((w) => same(w, g.who)))
    .map((g) => normaliseChronicleEntry({ id: uid(), kind: "agenda", subject: g.who, title: "", source: "offstage", visibility: "private",
      message_id: from, day: at.day, minute: at.minute, created_at: t++, data: { of: g.id, status: "died" } }));
  if (ended.length) copyChronicle(ended, chatId);
}

/**
 * The world stirred by something that has just happened: one reading of the story, naming the people whose
 * wants it changes — at court, in the city, wherever the news reaches — and what each wants now. They are
 * given those goals, and with them a place in the world offstage, whether or not they had one before.
 */
function offstageStir(chatId: string, news: string[], kind = "stir", from: string | null = null) {
  return metered(() => offstageStirNow(chatId, news, kind, from));
}
async function offstageStirNow(chatId: string, news: string[], kind: string, from: string | null) {
  const r: { goals: number; note?: string; error?: string } = await stirOf(chatId, news, from).catch((e: any) => ({ goals: 0, error: e?.message || "The Offstage could not be reached." }));
  logOffstage(chatId, kind, { goals: r.goals, note: r.goals ? `Stirred by: ${news.join("; ").slice(0, 200)}` : r.note, error: r.error });
  return r;
}

async function stirOf(chatId: string, news: string[], from: string | null = null): Promise<{ goals: number; note?: string; error?: string }> {
  const s = getSettings();
  const asOf = storyMark();
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return { goals: 0, error: "No such chat." };
  const entries = chronicleOf(chatId);
  const at = clockOf(calendarOf(chatId), entries);
  const player = whoAmI(chat.persona_id)?.name ?? "";
  const dead = deadIn(entries);
  const active = agendasOf(entries).filter((g) => g.status === "active");
  const conn = offstageConnection(s);
  const fold = needsFoldedSystem(conn.model);
  const all = db.query("SELECT name, content FROM messages WHERE chat_id = ? ORDER BY created_at, rowid").all(chatId) as any[];
  // Where the story tells of it — found by its words, wherever in the chat that was — and, apart, only a glimpse
  // of where the story is now: the latest scene is for knowing when this is, not something to answer.
  const now3 = all.slice(-3);
  const told = aboutNews(all.slice(0, -3), news);
  const rows = [...told, ...now3];
  const recap = latestRecap(chat);
  const system = "You read a story and say how the people in it would answer one thing that has happened: what each of them now wants because of it. You never continue the story and never explain yourself.";
  const prompt = [
    `What has just happened:\n${news.map((n) => `- ${n}`).join("\n")}`,
    `People already in the story: ${[...new Set([...peopleOfChat(chatId), ...active.map((g) => g.who)])].filter((p) => p && !dead.has(p)).join("; ") || "(none listed)"}`,
    `The player's character: ${player || "the player"} — never someone you choose for.`,
    dead.size ? `Dead, and wanting nothing: ${[...dead].join("; ")}` : "",
    active.length ? `What some already want:\n${active.slice(0, 12).map((g) => `- ${g.who}: ${g.goal}`).join("\n")}` : "",
    recap ? `How things stood, from the story's latest recap:\n${recap.content.replace(/\s+/g, " ").slice(0, 1500)}` : "",
    told.length ? `Where the story tells of it:\n\n${told.map((r: any, i: number, all: any[]) => `${r.name ? `${r.name}: ` : ""}${trimmed(storyOnly(readAs("offstage", r, all.length - 1 - i)))}`).join("\n\n")}` : "",
    `Where the story is now — only so you know when this is; it is not what you are answering:\n\n${now3.map((r: any, i: number, all: any[]) => `${r.name ? `${r.name}: ` : ""}${trimmed(storyOnly(readAs("offstage", r, all.length - 1 - i)), 500)}`).join("\n\n")}`,
    `Answer only what has happened, as listed at the top: ${news.join("; ").slice(0, 400)}`,
    "Name up to six people who would know of it by now and whose wants it changes — those at court, in the household, in the city, the rivals and the heirs; anyone the story or its people would name, not only those listed. For each, one line:",
    "GOAL | their name | what they now want, in a few words | " + HORIZON_PICK.replace(/^how far ahead it looks: /, "") + " | why, from where they stand",
    "Each goal must come from what has happened above — not from anything else going on in the story. Something they can work toward over days: not a feeling, not a single act. Never the player's character, never the dead.",
    "And if what happened, or the story, shows that someone has died who is not listed as dead, one line for each: DEAD | their name. Nothing else.",
  ].filter(Boolean).join("\n\n");
  let asked: OffstageAnswer;
  try {
    asked = await askOffstage(conn, fold, system, prompt, (_s, th) => /^\W*(GOAL|DEAD)\W*\|/im.test(fielded(th)), { reader: "the stir" });
  } catch (e: any) { return { goals: 0, error: e?.message || "The Offstage could not be reached." }; }
  if (!asked.answer.trim()) return { goals: 0, error: emptyAnswer(asked) };
  const answer = fielded(asked.answer);
  // The death it was stirred by swiped away while it read: nothing of it stands.
  if (movedOn([from], asOf)) return { goals: 0, note: "The story changed while the world was answering it; nothing was kept." };
  // Deaths it read, recorded only for a name the story or the news itself uses: a reading cannot kill anyone.
  const given = `${news.join(" ")} ${rows.map((r) => r.content).join(" ")}`.toLowerCase();
  let t0 = now();
  const died = [...answer.matchAll(/^\W*DEAD\W*\|\s*([^|\n]+)/gim)].map((m) => m[1].replace(/[*_"]/g, "").trim().slice(0, 60))
    .filter((n) => n && !saysNothing(n) && n.toLowerCase() !== player.toLowerCase() && !dead.has(n) && !outsideTheWorld(chat, getSettings()).has(n) && given.includes(n.toLowerCase())).slice(0, 4);
  if (died.length) {
    // Asked about, as every death is: a reading of the news is no surer than a reading of the story.
    const asked = new Set(pending(chronicleOf(chatId)).filter((e) => e.kind === "status" && e.title === "dead").map((e) => e.subject));
    copyChronicle(died.filter((n) => !asked.has(n)).map((n) => normaliseChronicleEntry({ id: uid(), kind: "status", subject: n, field: "physical", title: "dead",
      source: "offstage", message_id: from, day: at.day, minute: at.minute, created_at: t0++, proposed: true, evidence: news[0]?.slice(0, 300) ?? "",
      data: { death: true } })), chatId);
    for (const n of died) dead.add(n);
  }
  const goals = stirGoals(answer, { player, dead, active });
  if (!goals.length) return died.length ? { goals: 0, note: `Asked whether they are dead: ${died.join(", ")}.` }
    : /^\W*NONE\W*$/im.test(answer) ? { goals: 0 } : { goals: 0, error: emptyAnswer(asked) };
  let t = t0;
  copyChronicle(goals.map((g) => normaliseChronicleEntry({ id: uid(), kind: "agenda", subject: g.who, title: g.goal, body: g.why,
    source: "offstage", visibility: "private", message_id: from, day: at.day, minute: at.minute, created_at: t++, data: { stirred: news[0]?.slice(0, 200) ?? "", horizon: g.horizon } })), chatId);
  return { goals: goals.length };
}

/**
 * The messages that tell of the news, wherever they are in the chat: scored by how many of its own words they
 * carry (a name counting double), the best few, back in the story's order. A king's death read about where it
 * happened, not guessed at from whatever scene the story has since moved on to.
 */
export function aboutNews<T extends { content: string }>(rows: T[], news: string[], n = 6): T[] {
  const STOP = new Set(["that", "this", "with", "from", "into", "have", "been", "were", "they", "their", "there", "what", "when",
    "where", "which", "while", "would", "could", "should", "about", "after", "before", "just", "then", "than", "them", "some",
    "courtesy", "nothing", "particular", "story", "read", "said"]);
  const texts = rows.map((r) => ` ${storyOnly(r.content).toLowerCase().replace(/[^a-z\s'-]/g, " ").replace(/\s+/g, " ")} `);
  const has = (i: number, k: string) => texts[i].includes(` ${k}`);
  // A word in nearly every message says nothing about which one this is: weighted by how rare it is.
  const weight = new Map<string, number>();
  const rarity = (k: string) => {
    if (!weight.has(k)) { let df = 0; for (let i = 0; i < texts.length; i++) if (has(i, k)) df++; weight.set(k, df ? Math.log((texts.length + 1) / df) : 0); }
    return weight.get(k)!;
  };
  // Each thing that happened, apart: a note that lists three finds the best scenes for each.
  const parts = news.flatMap((x) => x.split(/[;,.]|\band\b/i)).map((x) => x.trim()).filter(Boolean);
  const picked = new Map<number, number>();
  for (const part of parts) {
    const keys = [...new Set(part.toLowerCase().replace(/[^a-z\s'-]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w)))];
    if (!keys.length) continue;
    const scored = rows.map((_, i) => {
      const hits = keys.filter((k) => has(i, k));
      return { i, score: hits.reduce((x, k) => x + rarity(k), 0), distinct: hits.length };
    }).filter((x) => x.score > 0 && (x.distinct >= 2 || keys.length === 1)).sort((a, b) => b.score - a.score || b.i - a.i);
    for (const x of scored.slice(0, Math.max(2, Math.ceil(n / parts.length)))) picked.set(x.i, Math.max(picked.get(x.i) ?? 0, x.score));
  }
  return [...picked.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]).slice(0, n).sort((a, b) => a[0] - b[0]).map(([i]) => rows[i]);
}

/** A message, cut to fit beside others: its opening and the most of its end, where it has got to. */
function trimmed(text: string, n = 1400) {
  return text.length <= n ? text : `${text.slice(0, Math.round(n * 0.3))} … ${text.slice(-Math.round(n * 0.7))}`;
}

/** The goals a stirring named, checked: one each, never the player or the dead, never "none", never one they hold. */
export function stirGoals(text: string, o: { player: string; dead: Set<string>; active: { who: string; goal: string }[] }) {
  const out: { who: string; goal: string; why: string; horizon: string }[] = [];
  for (const line of fielded(text).split(/\r?\n/)) {
    const m = /^\W*GOAL\W*\|\s*([^|]+)\|\s*([^|]+)(?:\|\s*(.+))?$/i.exec(line.trim());
    if (!m) continue;
    // "GOAL | who | what | horizon | why" (D-0042), the horizon first, or the older "GOAL | who | what | why".
    const a = aimFields([m[2], ...(m[3] ? m[3].split("|") : [])]);
    const horizon = a.horizon;
    const who = m[1].replace(/[*_"]/g, "").trim().slice(0, 60), goal = a.goal.trim().slice(0, 200), why = a.why.trim().slice(0, 300);
    if (!who || !goal || saysNothing(goal) || saysNothing(who)) continue;
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    if (same(who, o.player) || [...o.dead].some((d) => same(d, who)) || out.some((g) => same(g.who, who))) continue;
    if (o.active.some((g) => same(g.who, who) && alike(g.goal, goal))) continue;
    out.push({ who, goal, why, horizon: horizon ?? "goal" });
    if (out.length >= 6) break;
  }
  return out;
}

async function offstageTurnOf(chatId: string, o: { manual?: boolean; midday?: boolean } = {}) {
  const s = getSettings();
  const level = levelOf(s.offstage_level);
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return { error: "No such chat." };
  const cal = calendarOf(chatId);
  let entries = chronicleOf(chatId);
  const at = clockOf(cal, entries);
  const goals = agendasOf(entries).filter((g) => g.status === "active" && g.who);
  const player = whoAmI(chat.persona_id)?.name ?? "";
  // Who is in the scene right now — named in the last few messages, or speaking in them — is with the
  // player, not offstage. Everyone else in the story may act: those with goals first, then the cast.
  const recentRows = db.query("SELECT name, content FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 8").all(chatId) as any[];
  const status = statusOf(entries);
  // The dead are not cast: they want nothing now, and nobody asks where they are.
  const dead = deadIn(entries);
  // And everyone who has ever wanted something or done something offstage, whatever has become of it: a plan
  // finished, given up or put away does not take its person out of the world. Without them, every court
  // intrigue that ended took its schemer with it, until there was nobody left offstage to move.
  const notInWorld = outsideTheWorld(chat, s);
  // Nor what is no one: an unborn child, a beast, a dragon's bones (src/persons.ts).
  const nobodies = nonPeople(entries, status);
  const pastAims = agendasOf(entries.map((e) => (e.kind === "agenda" ? { ...e, undone_at: null } : e)))
    .filter((g) => g.who && g.status !== "active").sort((a, b) => (a.ended ?? a.since) - (b.ended ?? b.since));
  const lastAim = new Map(pastAims.map((g) => [g.who, g]));
  const once = [...pastAims.map((g) => g.who), ...liveEntries(entries).filter((e) => e.kind === "offstage" && e.subject).map((e) => e.subject!)];
  const cast = [...new Set([...goals.map((g) => g.who), ...peopleOfChat(chatId), ...once])].filter((p) => p && p !== player && !dead.has(p) && !notInWorld.has(p) && !nobodies.has(p));

  // News that travels: who has died lately. A death is the world's business, not a secret of the story's.
  const news = liveEntries(entries).filter((e) => e.kind === "status" && e.field === "physical" && isDead({ physical: { title: e.title } })
    && e.day !== null && e.day >= at.day - 10).map((e) => `Word has reached them: ${e.subject} is dead.`);
  const lastActed = new Map<string, number>();
  for (const e of liveEntries(entries)) if (e.kind === "offstage" && e.subject) lastActed.set(e.subject, e.created_at);
  const perDay = Math.max(1, Number(s.offstage_per_day) || 2);
  const today = liveEntries(entries).filter((e) => e.kind === "offstage" && dataOf(e).day === at.day && dataOf(e).outcome !== "dropped").length;
  // A long day still gives the world a turn every so often: those turns are never refused for the day's count.
  const room = Math.max(o.midday || o.manual ? 1 : 0, perDay - today);
  if (!room) return { acted: 0, quiet: 0, threats: 0, note: "Everyone who could act today already has." };
  const conn = offstageConnection(s);
  const fold = needsFoldedSystem(conn.model);
  // What the world's own notes say right now: the lorebook entries the latest part of the story calls up.
  const lore = loreNow(chat, s, [...recentRows].reverse());
  // Who is in the scene: read from the story and the lorebook, as a person would — Tyrion is a captive on
  // the road whatever the cast bar says, and Davren is at the table whether or not he has spoken lately.
  // If that reading cannot be had, a rule stands in: named or speaking lately, or one of the party who is
  // not muted and not tracked somewhere else.
  if (cast.length) await whoIsHere(chatId, conn, fold, cast, player, recentRows, lore);
  // Who is in the scene: the one reading (A17), which that reading has just joined. Then who may act offstage — an
  // eligibility, not a whereabouts: not those here, and not a member of the chat whose whereabouts are unknown, who
  // may be in the room. Someone confirmed elsewhere, or not of the chat, may act.
  const where = presenceOf(chat, chronicleOf(chatId));
  const onstage = new Set<string>(cast.filter((n) => where(n) === "here"));
  const memberNames = new Set((membersOf(chat) as any[]).map((m) => m.name));
  const unplaced = new Set<string>(cast.filter((n) => memberNames.has(n) && where(n) === "unknown"));
  const offstage = cast.filter((p) => !onstage.has(p) && !unplaced.has(p));
  if (!offstage.length) return { acted: 0, quiet: 0, threats: 0, note: cast.length ? "Everyone is in the scene with you right now: there is nobody offstage to act." : "There is nobody in this story yet but you." };
  // Who goes: those with a goal before those without, longest idle first, and able to act at all.
  const hasGoal = new Set(goals.map((g) => g.who));
  const members = new Set(membersOf(chat).map((m: any) => m.name));
  // Whose plans touch the player's character, or the people with them, go first: those are the ones the story
  // can feel. A conjurer's market schemes still happen — after.
  const near = [player, ...onstage].filter(Boolean);
  const touching = new Set(goals.filter((g) => near.some((n) => meansPerson(`${g.goal} ${g.why}`, n))).map((g) => g.who));
  // Someone whose last plan is over is as ready to move as someone with one under way: it is their next want
  // that keeps the world turning.
  const rank = (w: string) => (touching.has(w) ? -1 : hasGoal.has(w) || lastAim.has(w) ? 0 : members.has(w) ? 1 : 2);
  const who = offstage
    .filter((w) => !cannotAct(status[w] as any))
    .sort((a, b) => rank(a) - rank(b) || (lastActed.get(a) ?? 0) - (lastActed.get(b) ?? 0))
    .slice(0, Math.min(room, Math.max(1, ACTORS_PER_RUN[level] || (o.manual ? 1 : 0))));
  const trigger = (db.query("SELECT id FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1").get(chatId) as any)?.id ?? null;
  const asOf = storyMark();
  const setAside = () => ({ acted, quiet, threats, setAside: true, note: "The story changed while the world was deciding — a reply swiped, edited or deleted — so this day was set aside. It goes again after your next reply." });
  const protection = worldProtection(s);
  let acted = 0, quiet = 0, threats = 0, unread = 0, took = 0;
  let t = now();
  // The author's plan, the scene now and the two after: for the referee, never for the person deciding.
  const { book: taleBook, mark: taleMark } = taleOf(chatId);
  const planned = taleBook && taleMark?.scene ? (() => {
    const now_ = scenesOf(taleBook).find(({ scene }) => scene.id === taleMark.scene)?.scene;
    const ahead = scenesAhead(taleBook, taleMark).slice(0, 2).map((a) => scenesOf(taleBook).find(({ scene }) => scene.id === a.id)!.scene);
    return [now_, ...ahead].filter(Boolean).map((sc, i) => ({ n: i + 1, id: sc!.id, title: sc!.title.trim() || "untitled",
      about: [sc!.cast.trim() && `with ${sc!.cast.trim()}`, sc!.purpose.trim() || sc!.ending.trim()].filter(Boolean).join("; ").slice(0, 240) }));
  })() : [];
  for (const person of who) {
    const theirs = goals.filter((g) => g.who === person);
    const base0 = viewFor(chat, person, entries, cal, theirs);
    // What the lorebook says about them: the world's knowledge, which they have as much as anyone.
    // Not the recap: that is the whole story, the player's private scenes with it, and nobody offstage
    // knows all of it.
    const theirLore = lore.filter((e) => !e.recap && namedIn(e.content, [person]).length).slice(0, 3);
    base0.known.push(...theirLore.map((e) => `What the world knows: ${e.content.replace(/\s+/g, " ").slice(0, 400)}`));
    base0.known.push(...news.filter((n) => !n.includes(`${person} is dead`)));
    // Word of what they do may travel badly — a rumour's way — when the author lets news be wrong.
    const newsWrong = s.news_wrong !== "0" && newsChance() < 0.3;
    const ended = theirs.length ? undefined : lastAim.get(person);
    const view = { ...base0, plan: planned.map(({ n, title, about }) => ({ n, title, about })),
      lastAim: ended ? { goal: ended.goal, status: ended.status, how: ended.how } : undefined,
      playerAt: (status[player] as any)?.location?.title ?? "", newsWrong };
    const prompt = offstagePrompt(view);
    let asked: OffstageAnswer;
    try {
      asked = await askOffstage(conn, fold, OFFSTAGE_SYSTEM, prompt, (_s, th) => !!th.trim() && readable(readDecision(th)), { reader: person });
    } catch (e: any) {
      // Set aside for a story reply: not a failure, and the day is not spent — it goes again later.
      if (e instanceof YieldedToReply) return { acted, quiet, threats, note: "Set aside for your reply; the world offstage goes again later.", yielded: true };
      const error = e?.message || "The Offstage could not be reached.";
      offstageProblems.set(chatId, error);
      return { acted, quiet, threats, error };
    }
    // Only what it answered, or a finished reading's final lines: never its drafts (D-0041).
    const d = readDecision(asked.answer);
    // An answer with nothing in it is not somebody having an ordinary day: it is the Offstage failing, and said so.
    // Nothing of a failed reading is written, so they are not counted as having had their turn: they come first again.
    if (!readable(d)) {
      unread++;
      offstageProblems.set(chatId, emptyAnswer(asked));
      continue;
    }
    const card = cardOf(chatId, person);
    const theirFactions = factionsOf(entries).filter((f) => f.members.includes(person)).map((f) => f.name);
    const identity = identityOf(person, `${card?.description ?? ""} ${card?.personality ?? ""}`, theirFactions);
    const r = ruleOn(d, { who: person, player, protection, goals: theirs, identity, others: [...new Set([...cast, ...peopleOfChat(chatId)])] });
    const out = r.kind === "act" && !r.threat ? resolveAttempt(r.difficulty) : { succeeded: r.kind !== "dropped", roll: null, dc: 0 };
    const outcome = r.kind === "dropped" ? "dropped" : r.threat ? "threat" : r.kind !== "act" ? "routine"
      : out.roll === null ? "succeeded" : out.succeeded ? "succeeded" : "failed";
    // Whether it worked and whether it was seen are two questions, rolled apart.
    const trace = r.clue && (outcome === "succeeded" || outcome === "failed") ? traceOf(r.difficulty, outcome === "succeeded", Math.random, discretions(entries, chat)[person]) : { left: false, roll: null, dc: 0 };
    const add: ChronicleEntry[] = [];
    const base = { message_id: trigger, day: at.day, minute: at.minute, source: "offstage", visibility: "private" };
    // How it bore on the plan, matched to the scenes that were listed. A failure bears on nothing.
    const planMarks = outcome === "succeeded" || outcome === "failed"
      ? r.plan.filter((m) => outcome === "succeeded" || m.relation !== "supports").map((m) => {
        const sc = planned.find((p) => p.n === m.n);
        return sc ? { scene: sc.id, title: sc.title, relation: m.relation, how: m.how } : null;
      }).filter((m): m is NonNullable<typeof m> => !!m) : [];
    const moved = outcome === "succeeded" || outcome === "failed" ? threadMoves(r, outcome, person, entries, base, () => t++, [...peopleOfChat(chatId), player]) : { entries: [], kept: [] };
    add.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "offstage", subject: person,
      title: r.act || (r.kind === "abandon" ? "Gave something up" : "An ordinary day"), body: r.why, created_at: t++,
      data: { day: at.day, want: d.want, fear: d.fear, considered: d.considered.slice(0, 4), choice: d.choice, kind: r.kind,
              difficulty: r.difficulty, harm: r.harm, roll: out.roll, dc: out.dc, outcome, notes: r.notes,
              seen: r.seen, fact: r.fact, clue: r.clue, traced: trace.left, trace_roll: trace.roll, trace_dc: trace.dc, threads: moved.kept, plan: planMarks, lore: theirLore.map((e) => e.name) } }));
    add.push(...moved.entries);
    // A conflict with the plan is the author's to know about — not to have solved for them. Asked once per scene,
    // above the writing line, like a threat: which scene, never who or how; that stays in the ledger.
    if (outcome === "succeeded" || outcome === "failed") {
      const flagged = new Set(pending(entries).filter((e) => e.kind === "conflict" && e.scene_id).map((e) => e.scene_id));
      for (const m of planMarks) {
        if (m.relation !== "conflicts" || flagged.has(m.scene)) continue;
        flagged.add(m.scene);
        add.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "conflict", scene_id: m.scene, title: m.title, body: m.how,
          created_at: t++, proposed: true, data: { relation: m.relation } }));
      }
    }
    // What the narrator may have: what could be seen — even of a failure — and what is now true, only on success.
    if (r.seen && outcome !== "dropped" && !r.threat) {
      add.push(normaliseChronicleEntry({ ...base, visibility: "hidden", id: uid(), kind: "hook", title: r.seen, created_at: t++, data: { until: at.day + 3 } }));
    }
    // The one deliberate clue, which may point to them — left when their discretion failed, whether or not the thing worked.
    if (r.clue && trace.left) {
      const hook = uid();
      // Where it was left: found there, by the household there — not by a maid at the other end of the realm.
      const where = placeFinder(chat, entries)(person);
      add.push(normaliseChronicleEntry({ ...base, visibility: "hidden", id: hook, kind: "hook", title: r.clue, created_at: t++, data: { until: at.day + 5, clue: true, by: [person], ...(where ? { at: where } : {}) } }));
      // Someone saw: their own knowledge, apart from the trace — what they took in, which may not be who.
      // A named witness must be known to be where it happened (I-W13): spoken of at the inn is not at the inn — "Has
      // anyone heard from Jaime?" — and the record putting him in Oldtown certainly is not. Where it happened is unknown,
      // no named witness can be shown there either (I-W27): unknown is not near. An unnamed local is there by being one.
      const witnessAt = r.witness && !isRole(r.witness.who) ? placeFinder(chat, entries)(r.witness.who) : "";
      const witnessAway = !!r.witness && !isRole(r.witness.who) && (!where || !witnessAt || !samePlace(witnessAt, where));
      if (r.witness && !witnessAway) {
        const g = gossipOf(s.gossip_level);
        add.push(knowingEntry({ holder: r.witness.who, version: r.witness.saw, of: hook, source: "saw", from: "", distortion: 0, blames: "",
          spreads: willSpread(r.witness.who, [person], g, { rng: Math.random, closeness: (f, to) => bondsOf(entries).find((b) => b.from === f && b.to === to)?.score ?? 50 }),
          day: at.day, by: [person], ...(isRole(r.witness.who) && where ? { at: where } : {}) }, base, t++));
      }
    }
    // Word of it, if any goes, is written under this id, and what is now true says so (I-W26): a fact that is only
    // the word in transit — "a letter is on its way to her" — stops being true when that word arrives (see settleNews).
    const newsId = uid();
    if (r.fact && outcome === "succeeded") {
      add.push(normaliseChronicleEntry({ ...base, visibility: "hidden", id: uid(), kind: "consequence", title: r.fact, created_at: t++, ...(r.news ? { data: { via: newsId } } : {}) }));
    }
    if (r.threat) {
      // What the narrator is handed, with no name behind it: "Someone sends a hired knife…". Who sent it is the
      // ledger's, and the player's to find — a narrator told it is a hired knife that says whose regards it brings.
      add.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "threat", subject: person, title: unnamed(r.act, person, `${card?.description ?? ""} ${card?.personality ?? ""}`), body: r.why,
        // Asked about first only if the author wants to be asked; otherwise it simply comes, in the next reply.
        created_at: t++, proposed: threatsAsk(s), data: { player, harm: r.harm } }));
      threats++;
    }
    if (r.abandons) add.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "agenda", subject: person, title: "", created_at: t++, data: { of: r.abandons, status: "abandoned" } }));
    // Word of it, on its way: always when it touches the player's character or their people; otherwise as far as
    // the author's dial says. It arrives when the days it takes have passed — see offstageBrief and settleNews.
    const word = r.news;
    if (word && outcome === "succeeded") {
      // Whether it lands on her or the people with her is a matter of what was done and what is heard — not of what
      // the one doing it happens to want: Varys wanting to know Jaime's plans does not make word of his spies a
      // scene played out in front of her.
      const touches = near.some((n) => meansPerson(`${r.act} ${word.told}`, n));
      // Only what is aimed at the player's character arrives as a scene (I-W26): what lands on the people with them
      // still comes, whatever the dial, but as word of it — a letter, talk, a change they notice — not as an
      // encounter forced into the scene they are in.
      const atPlayer = !!player && meansPerson(`${r.act} ${word.told}`, player);
      const dial = Math.max(0, Math.min(100, Number(s.news_reach ?? 50)));
      const already = liveEntries(entries).some((e) => e.kind === "news" && (dataOf(e).state === "travelling" || (dataOf(e).state === "arrived" && (e.day ?? 0) >= at.day - 7))
        && sameNews(e.title, word.told));
      if (!already && (touches || newsChance() * 100 < dial)) {
        add.push(normaliseChronicleEntry({ ...base, id: newsId, kind: "news", subject: person, title: word.told, body: word.how, created_at: t++,
          // What touches the player's character or their people does not arrive as talk: it happens to them, a
          // scene in the story. The rest is word of it, heard.
          data: { due: at.day + word.days, state: "travelling", tries: 0, touches, mode: atPlayer ? "scene" : "word", garbled: newsWrong && !touches,
            ...(atPlayer && playerPlace(chatId, entries) ? { at: playerPlace(chatId, entries) } : {}) } }));
      }
    }
    // Finished: only if it worked. A goal is not achieved by trying.
    if (r.achieves && outcome === "succeeded") add.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "agenda", subject: person, title: "", created_at: t++, data: { of: r.achieves, status: "achieved", how: r.how } }));
    // An aim they already have, in other words, is not a new one (I-W10).
    const known = !!r.goal && agendasOf(entries).some((g) => g.status === "active" && g.who === person && alike(g.goal, r.goal!.goal));
    if (r.goal && outcome !== "dropped" && !known) took++;
    if (r.goal && outcome !== "dropped" && !known) add.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "agenda", subject: person, title: r.goal.goal, body: r.goal.why, created_at: t++, data: { horizon: r.goal.horizon ?? "goal" } }));
    if (movedOn([trigger], asOf)) return setAside();
    copyChronicle(add, chatId);
    entries = chronicleOf(chatId);
    if (outcome === "routine") quiet++; else if (outcome !== "dropped") acted++;
  }
  // And then the day's whispering: traces found, things told on. See src/whispers.ts.
  const g = gossipOf(s.gossip_level);
  if (g !== "off") {
    const live = liveEntries(entries);
    const knowings = knowingsOf(entries);
    const traces = live.filter((e) => e.kind === "hook" && dataOf(e).clue)
      .map((e) => ({ id: e.id, text: e.title, by: Array.isArray(dataOf(e).by) ? dataOf(e).by : [], day: e.day ?? at.day,
        ...(dataOf(e).at ? { at: String(dataOf(e).at) } : {}) }));
    // Where everyone is now: whispers go to people within reach, and across the realm only by letter.
    const placeNow = statusOf(entries);
    // How much there is to tell, rated once for each thing known: the dull goes nowhere, the scandal everywhere.
    const rated = await rateGossip(knowings, entries, conn, fold, player, { message_id: trigger, day: at.day, minute: at.minute }, () => t++);
    if (rated.length) { copyChronicle(rated, chatId); entries = chronicleOf(chatId); }
    const juice = juiceMap(entries);
    const fresh = gossipDay({ level: g, distortion: Number(s.gossip_distortion) || 0, misinformation: s.gossip_misinfo !== "0",
      decayDays: Number(s.gossip_decay) > 0 ? Number(s.gossip_decay) : 10, day: at.day, knowings, traces,
      people: (() => { const dead = deadIn(entries); return peopleOfChat(chatId).filter((p) => !dead.has(p)); })(), player, rng: Math.random,
      // Along the story's own ties: how each feels about the other, and who stands together.
      closeness: (() => { const b = new Map(bondsOf(entries).map((x) => [`${x.from}\u0000${x.to}`, x.score])); return (f: string, t: string) => b.get(`${f}\u0000${t}`) ?? 50; })(),
      together: (() => { const fs = factionsOf(entries).map((f) => f.members); return (x: string, y: string) => fs.some((m) => m.includes(x) && m.includes(y)); })(),
      acquainted: acquaintance(entries), confides: confidants(entries), juice: (of: string) => juice.get(of),
      where: placeFinder(chat, entries), samePlace, home: homeFinder(entries), candour: candours(chat, entries),
      // A letter to the player takes as long as the Offstage reckoned word of the writer takes to reach them, if it did.
      travelDays: (() => { const n = liveEntries(entries).filter((e) => e.kind === "news" && e.subject && e.day !== null && Number.isFinite(Number(dataOf(e).due)));
        return (from: string, to: string) => { if (to !== player) return undefined; const e = n.filter((x) => x.subject === from).at(-1); return e ? Number(dataOf(e).due) - (e.day ?? 0) : undefined; }; })(),
      // Whom a telling touches beside its doers: whom it names, and whom it blames (I-W16).
      about: (k: Knowing) => [...new Set([...[player, ...cast].filter((n) => n && meansPerson(k.version, n)), ...(k.blames ? [k.blames] : [])])] });
    const base = { message_id: trigger, day: at.day, minute: at.minute, source: "offstage", visibility: "private" };
    // Each telling in the teller's words: a sentence that says who and what, drifting as far as the telling garbled it.
    // Each teller's feelings, as the story records them, score and words both: the words carry what a score cannot.
    const feel = new Map(bondsOf(entries).map((b) => [`${b.from}\u0000${b.to}`, b]));
    const worded = fresh.length ? await retell(fresh, conn, fold, [player, ...cast].filter(Boolean), (a, b) => feel.get(`${a}\u0000${b}`), candours(chat, entries), knowings) : fresh;
    if (movedOn([trigger], asOf)) return setAside();
    if (worded.length) copyChronicle(worded.map((k) => knowingEntry(k, base, t++)), chatId);
  }
  if (unread && !acted && !quiet && !threats) return { acted, quiet, threats, unread, goals: took, error: `The Offstage could not be read: ${offstageProblems.get(chatId)}` };
  if (!unread) offstageProblems.delete(chatId);
  // Some read, some not: the ones not read are said, apart from those who chose to do nothing (D-0041).
  const missed = unread ? `${unread} could not be read, and go again next time: ${offstageProblems.get(chatId)}` : undefined;
  return { acted, quiet, threats, unread, goals: took, ...(missed ? { note: missed } : {}) };
}

/** The Offstage's last failure in each chat, until a run goes through: shown in the ledger, so a still world says why. */
const offstageProblems = held_(new Map<string, string>());

/** Whether a decision says anything at all: a want, a choice or an act. An empty answer reads as none of them. */
const readable = (d: ReturnType<typeof readDecision>) => !!(d.choice || d.act || d.want);

/** Someone knowing something, as a record: private, never the thing itself, pointing back at it. */
function knowingEntry(k: Knowing, base: Record<string, unknown>, at: number) {
  return normaliseChronicleEntry({ ...base, id: uid(), kind: "knows", subject: k.holder, title: k.version, created_at: at,
    data: { of: k.of, source: k.source, from: k.from, distortion: k.distortion, blames: k.blames, spreads: k.spreads, day: k.day, by: k.by,
      ...(k.scene ? { scene: true } : {}), ...(k.at ? { at: k.at } : {}), ...(k.telling ? { telling: k.telling } : {}),
      ...(typeof k.arrives === "number" ? { sent: k.sent, arrives: k.arrives } : {}) } });
}

/**
 * What people know. Given `today`, only what has reached them: a letter still on its way (I-W27) is held by nobody —
 * not in any brief, not acted on. Without it, everything, in transit too: for the ledger, and for not sending twice.
 */
function knowingsOf(entries: ChronicleEntry[], today?: number): Knowing[] {
  // Nothing is known by, or blamed on, what is no one — an unborn child, a dragon's bones (src/persons.ts) — or the
  // dead: Robert hears no gossip, and did nothing last week for a rumour to lay at his door.
  const nobody = new Set([...nonPeople(entries, statusOf(entries)), ...deadIn(entries)]);
  return liveEntries(entries).filter((e) => e.kind === "knows" && e.subject && !nobody.has(e.subject)).map((e) => {
    const d = dataOf(e);
    const blames = String(d.blames ?? "");
    return { holder: e.subject!, version: e.title, of: String(d.of ?? ""), source: d.source === "saw" || d.source === "found" ? d.source : "told",
      from: String(d.from ?? ""), distortion: Number(d.distortion) || 0, blames: nobody.has(blames) ? "" : blames, spreads: !!d.spreads,
      day: Number.isFinite(Number(d.day)) ? Number(d.day) : e.day ?? 0, by: Array.isArray(d.by) ? d.by.map(String) : [],
      ...(d.scene ? { scene: true } : {}), ...(d.at ? { at: String(d.at) } : {}),
      ...(d.telling === "guessed" || d.telling === "invented" ? { telling: d.telling as "guessed" | "invented" } : {}),
      ...(Number.isFinite(Number(d.sent)) && d.sent !== undefined ? { sent: Number(d.sent) } : {}),
      ...(Number.isFinite(Number(d.arrives)) && d.arrives !== undefined ? { arrives: Number(d.arrives) } : {}) } as Knowing;
  }).filter((k) => today === undefined || !inTransit(k, today));
}

/**
 * The day's tellings, put into the words they were passed on in — one call for all of them. Before, every retelling
 * was the first witness's words exactly, "92% garbled" over the same sentence; and a witness's own shorthand ("caught
 * his men taking the wine") went round the realm with nobody able to say whose men. Each now says who and what as far
 * as the teller would know it, and drifts as far as the telling garbled it. Nothing comes back: the words stand.
 */
export async function retell(fresh: Knowing[], conn: any, fold: boolean, names: string[], feel: (from: string, to: string) => { score: number; label: string } | undefined = () => undefined, candour: (who: string) => Candour = () => "follow", known: Knowing[] = []): Promise<Knowing[]> {
  const told = fresh.map((k, i) => ({ k, i })).filter(({ k }) => k.source === "told" && k.version.trim()).slice(0, 10);
  if (!told.length) return fresh;
  const how = (d: number) => (d >= 50 ? "badly" : d >= 20 ? "a little" : "none");
  const considered = told.map(({ k }) => tellerStance(k, names, feel, candour));
  // What else each teller has heard or seen, of their own (D-0043): gossip joins things up. Only what they hold —
  // the same servant at the same place, someone named wherever they are — and never the thing being told.
  const besides = told.map(({ k }) => known.filter((x) => x.holder === k.from && x.of !== k.of && x.version.trim() && (!isRole(x.holder) || (x.at ?? "") === (k.at ?? "")))
    .slice(-3).map((x) => x.version.replace(/\s+/g, " ").slice(0, 200)));
  const system = "You write down what one person actually said to another, passing on something they knew. Only the numbered lines asked for.";
  const prompt = [
    names.length ? `People in this story: ${names.slice(0, 40).join(", ")}.` : "",
    "Each teller below has just told someone something they knew. Write what the teller actually said: their words, from what they know, shaped by how they feel about the people it touches, how far they trust the one they are telling, and what kind of talker they are.",
    ...told.map(({ k }, n) => `${n + 1}. ${k.from || "someone"} told ${holderName(k)} — what ${k.from || "they"} knew${k.via ? `, as ${k.via} told it to them (an I or me in it is ${k.via})` : ""}: «${k.version.replace(/\s+/g, " ").slice(0, 500)}» — slips in this telling: ${how(k.distortion)}${k.blames ? ` — it comes out laid at ${k.blames}'s door` : ""}`
      + (besides[n].length ? `\n   Also on ${k.from || "their"}'s mind, things they have heard or seen: ${besides[n].map((v) => `«${v}»`).join("; ")}` : "")
      + (k.suspects?.length ? `\n   It may get laid at the wrong door: ${k.suspects.join(", ")} — whoever of these what they know makes it plausible to point at, or nobody` : "")
      + `\n   ${considered[n]}`),
    "",
    "Answer with one line for each, and nothing else:",
    "N | passed or guessed or invented | what the teller said | who it is laid at, from those offered, or -",
    "N | SILENT   (if, feeling as they do, they would keep it to themselves after all)",
    "",
    "Rules:",
    "- A whole sentence or two that stands on its own: who it is about and what happened, as far as the teller knows it, by name or as they would describe the person (\"one of the Kingsguard\"). Never a bare he or his with nobody named.",
    "- Every thing they say happened must come from what they knew, or from what is on their mind: never a new sighting, deed, name, place or object. What they conclude, suspect, embellish or claim it means is theirs to invent.",
    "- Their feelings decide what they leave out and how they put it; never take a fact, a name, a thing or a vow from their feelings into what they say.",
    "- The teller may leave a name out, defend someone they care for, run down someone they dislike, or tell a careful truth that still sounds worse than it was. Loyalty usually wins; people also misjudge whom they are talking to. Someone with a reason to may knowingly twist it — to shield a friend, wound a rival, or serve what they want — and need not believe what they say.",
    "- passed: told as they had it. guessed: they join it to something on their mind, or read a meaning into it, and say their conclusion as what it must mean. invented: they knowingly twist it into something they do not believe.",
    "- Most talk is ordinary: told plainly, or a little off. Make it scandalous, funny or absurd only where the material invites it — an intimacy, a slight, the great caught looking foolish, two things that happen to fit together. The best of those are plausible misunderstandings that arrive somewhere ridiculous, not details scrambled at random.",
    "- Only what the teller says. Never what the listener makes of it, suspects or reads into it: that is the listener's own, not the teller's.",
    "- Where what they knew is in the words of whoever told them, the teller does not speak as that person: they pass on what was said about them, in their own voice.",
    "- slips none: what they know, in their words — passed, or a guess said plainly as a guess. a little: one detail drifts as they tell it — a number, a time, a place, who was with whom. badly: it grows as they tell it — exaggerated, embellished, or two things put together into more than either was.",
    "- Laid at a door: only one of those offered, and only if what the teller knows makes it plausible; otherwise -.",
    "- In plain words, the way people talk; no quotation marks.",
  ].filter((l) => l !== null).join("\n");
  let asked: OffstageAnswer;
  try {
    asked = await askOffstage(conn, fold, system, prompt, (_s, th) => /^\W*\d+\W*\|/m.test(fielded(th)), { reader: "retelling" });
  } catch {
    return fresh; // the gossip still happens, in the words it came in
  }
  const out: (Knowing | null)[] = [...fresh];
  for (const raw of fielded(asked.answer).split(/\r?\n/)) {
    const m = /^\W*(\d+)\W*\|\s*(.+)$/.exec(raw.trim());
    const n = m ? Number(m[1]) - 1 : -1;
    const hit = told[n];
    if (!hit) continue;
    // "Ser Arys Oakheart: I kept a door…": the model's label for who speaks, not his words.
    const label = (hit.k.from ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // "N | guessed | what they said | Ser Arys Oakheart" or the old "N | what they said" (D-0043).
    const fields = m ? m[2].split("|").map((f) => f.trim()) : [];
    const kind = /^(passed|guessed|invented)$/i.test(fields[0] ?? "") ? (fields.shift()!.toLowerCase() as "passed" | "guessed" | "invented") : undefined;
    const pointed = fields.length > 1 ? fields[fields.length - 1].replace(/^["“«]+|["”».]+$/g, "") : "";
    const blamed = hit.k.suspects?.find((p) => p.toLowerCase() === pointed.toLowerCase());
    // The last of several fields is whom it is laid at: an offered name, or nobody's (a name not offered is dropped).
    if (fields.length > 1) fields.pop();
    const said = fields.join(" | ");
    const text = m ? clip(said.replace(/\s*\|\s*$/, "").replace(label ? new RegExp(`^${label}\\s*:\\s*`, "i") : /^$/, "").replace(/^["“«]+|["”»]+$/g, "").trim(), 400) : "";
    // Kept to themselves: they thought better of it, and the listener heard nothing.
    if (/^silent\b/i.test(text)) { out[hit.i] = null; console.log(`[gossip] ${hit.k.from} → ${hit.k.holder}: kept it to themselves (${considered[n]})`); continue; }
    // What only his feelings hold is not his to tell (I-W16). The bond's words are no longer sent, so this is the
    // check that they did not come back some other way.
    const borrowed = privateWords(hit.k, names, feel, besides[n]).filter((w) => new RegExp(`\\b${w}`, "i").test(text));
    // Refused, it is SILENT: the whole of what he knew might hold the very thing he meant to leave out.
    if (borrowed.length) { out[hit.i] = null; console.log(`[gossip] ${hit.k.from} → ${hit.k.holder}: the wording took «${borrowed.join(", ")}» from private feelings; kept silent instead`); continue; }
    const { suspects: _offered, ...k } = hit.k;
    if (text.length >= 12) { out[hit.i] = { ...k, version: text, ...(blamed ? { blames: blamed } : {}), ...(kind && kind !== "passed" ? { telling: kind } : {}) }; console.log(`[gossip] ${hit.k.from} → ${hit.k.holder}: «${text}» (${considered[n]})`); }
  }
  return out.filter((k): k is Knowing => !!k);
}

/**
 * Words only a teller's feelings hold: in the words of his bonds to those it touches and to the listener, and not in
 * what he knew, nor a name in the story. "vows to guard her and her letter even against the Queen", over "Arys stands
 * guard at Yvenna's door all night": vows, letter, against, queen.
 */
export function privateWords(k: Knowing, names: string[], feel: (from: string, to: string) => { score: number; label: string } | undefined, besides: string[] = []): string[] {
  if (!k.from) return [];
  const touched = [...new Set([...k.by, ...(k.blames ? [k.blames] : []), ...names.filter((n) => meansPerson(k.version, n)), k.holder])];
  const words = (t: string) => (t.toLowerCase().match(/[a-zÀ-ɏ]{4,}/g) ?? []);
  const known = new Set([...words(k.version), ...besides.flatMap(words), ...names.flatMap(words), ...words(k.from)]);
  const stem = (w: string) => w.replace(/(?:es|s)$/, "");
  const knownStems = new Set([...known].map(stem));
  const quiet = new Set(["about", "with", "their", "there", "them", "they", "that", "this", "from", "into", "what", "when", "will", "would", "even", "only", "more", "most", "much", "very", "have", "been", "were", "your", "ours", "hers", "his", "him", "than", "then", "over", "once", "still"]);
  return [...new Set(touched.flatMap((p) => words(feel(k.from, p)?.label ?? "")))].filter((w) => !quiet.has(w) && !knownStems.has(stem(w)));
}

/**
 * How a teller stands toward everyone a telling touches, and toward the one they tell (I-W16), as broad cues only:
 * "protective of Yvenna Hightower", "resentful of Ser Jaime Lannister", "trust in the washerwoman unknown". The words
 * of a bond are private ("vows to guard her and her letter even against the Queen"): read here for the stance, never
 * passed on, since GLM took "her letter" and "the Queen" from them into a knight's taproom talk.
 */
export function tellerStance(k: Knowing, names: string[], feel: (from: string, to: string) => { score: number; label: string } | undefined, candour: (who: string) => Candour = () => "follow"): string {
  const teller = k.from;
  const how = candour(teller);
  const freely = how !== "follow" ? ` How freely ${teller} shares what they know: ${CANDOUR_SAID[how]}.` : "";
  if (!teller) return `The teller: no recorded feelings about anyone.${freely}`;
  if (isRole(teller)) return `${teller}: no recorded feelings about anyone; as a talker, ${mannerOf(teller, k.at)}.${freely}`;
  const touched = [...new Set([...k.by, ...(k.blames ? [k.blames] : []), ...names.filter((n) => meansPerson(k.version, n))])].filter((p) => p && p !== teller);
  const toward = (p: string) => { const b = feel(teller, p); return (b && stanceCue(b.score, b.label)) ? `${stanceCue(b.score, b.label)} ${p}` : `no strong feeling about ${p}`; };
  const listener = isRole(k.holder) ? `trust in ${holderName(k)} unknown (no history)` : (() => { const b = feel(teller, k.holder); const cue = b ? stanceCue(b.score, b.label) : ""; return cue ? `${cue} the listener` : "no strong feeling about the listener"; })();
  return `${teller} is ${touched.length ? touched.map(toward).join("; ") : "touched by nobody named in it"}; ${listener}.${freely}`;
}

/**
 * Who knows whom, as the story has it: a bond either way, a scene they were both in, a place they are both at, one
 * having heard something from the other. Gossip runs along these and nowhere else — before, anyone with no recorded
 * feeling about the teller was as good a listener as a friend, and a secret went from a lord to someone he had never
 * met as readily as to his brother.
 */
/**
 * Whom each would confide in, by how they feel: someone they are warm toward, or someone devoted to them whom they
 * do not mind. With their faction and their family (see listenerWeight), these are the only people the named tell.
 */
function confidants(entries: ChronicleEntry[]): (a: string, b: string) => boolean {
  const score = new Map(bondsOf(entries).map((b) => [`${b.from}\u0000${b.to}`, b.score]));
  const of = (a: string, b: string) => score.get(`${a}\u0000${b}`);
  return (a: string, b: string) => (of(a, b) ?? 0) >= 60 || ((of(b, a) ?? 0) >= 65 && (of(a, b) ?? 50) >= 50);
}

/** How much people would talk about each thing known, as rated: 0 to 3, by what it is about. */
function juiceMap(entries: ChronicleEntry[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const e of liveEntries(entries)) if (e.kind === "gossip" && dataOf(e).of) m.set(String(dataOf(e).of), Number(dataOf(e).juice) || 0);
  return m;
}

/**
 * Rate what is newly known for how much people would talk about it — once each, one call for all. A guard's men at
 * the wine is small talk; the queen's brother leaving her chambers at dawn is not. What nobody would repeat stops
 * where it is; the juiciest are told first and furthest (see gossipDay), and the dull never reach the narrator.
 */
async function rateGossip(knowings: Knowing[], entries: ChronicleEntry[], conn: any, fold: boolean, player: string,
  base: { message_id: string | null; day: number; minute: number }, next: () => number): Promise<ChronicleEntry[]> {
  const done = juiceMap(entries);
  const items = new Map<string, Knowing>();
  for (const k of [...knowings].reverse()) {
    if (done.has(k.of) || !k.of || items.has(k.of)) continue;
    // The first-hand version where there is one: what was seen or found, not the third retelling.
    items.set(k.of, knowings.find((x) => x.of === k.of && x.source !== "told") ?? k);
    if (items.size >= 12) break;
  }
  if (!items.size) return [];
  const list = [...items.values()];
  const central = [player, ...agendasOf(entries).filter((g) => g.status === "active").map((g) => g.who)].filter(Boolean);
  const prompt = [
    player ? `The story is about ${player}.` : "",
    central.length > 1 ? `The people at its centre: ${[...new Set(central)].slice(0, 16).join(", ")}.` : "",
    "Each of these is something someone saw, found or was told. Say how much people would talk about it.",
    ...list.map((k, n) => `${n + 1}. «${k.version.replace(/\s+/g, " ").slice(0, 400)}»${k.by.length ? ` (it concerns ${k.by.join(", ")})` : ""}`),
    "",
    "Answer with one line for each, and nothing else:",
    "N | 0 or 1 or 2 or 3 | why, in a few words",
    "",
    "3: a scandal nobody can keep to themselves — a secret out, a betrayal, an affair, a crime, someone powerful caught out or brought low, a danger, a death, a match or a falling-out among the great.",
    "2: worth a word — a quarrel, someone where they should not be, a favour asked, a stranger asking questions, a slight, a change in someone.",
    "1: small talk, passed on only when there is nothing better.",
    "0: nothing anyone would repeat — ordinary business, a meal, a walk, a duty done.",
    "Who it is about weighs: the great, and the people at the story's centre, make the same thing juicier. Do not flatter the list: most of what happens is 0 or 1.",
  ].filter(Boolean).join("\n");
  let asked: OffstageAnswer;
  try {
    asked = await askOffstage(conn, fold, "You know what people talk about. Only the numbered lines asked for.", prompt,
      (_s, th) => /^\W*\d+\W*\|\s*[0-3]/m.test(fielded(th)), { reader: "gossip" });
  } catch {
    return [];
  }
  const out: ChronicleEntry[] = [];
  for (const raw of fielded(asked.answer).split(/\r?\n/)) {
    const m = /^\W*(\d+)\W*\|\s*([0-3])\b\s*(?:\|\s*(.*))?$/.exec(raw.trim());
    const k = m ? list[Number(m[1]) - 1] : undefined;
    if (!k || out.some((e) => dataOf(e).of === k.of)) continue;
    out.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "gossip", subject: "", title: clip(m![3] ?? "", 200),
      source: "offstage", visibility: "private", created_at: next(), data: { of: k.of, juice: Number(m![2]) } }));
  }
  return out;
}

function acquaintance(entries: ChronicleEntry[]): (a: string, b: string) => boolean {
  const pairs = new Set<string>();
  const tie = (a: string, b: string) => { if (a && b && a !== b) { pairs.add(`${a}\u0000${b}`); pairs.add(`${b}\u0000${a}`); } };
  const live = liveEntries(entries);
  for (const b of bondsOf(entries)) tie(b.from, b.to);
  // In a scene together: named in the same event, or seeing the same thing happen.
  for (const e of live) {
    if (e.kind !== "event") continue;
    const there = (/^With (.+)\.$/.exec(e.body ?? "")?.[1] ?? "").split(/,\s*/).map((n) => n.trim()).filter(Boolean);
    for (const a of there) for (const b of there) tie(a, b);
  }
  const saw = new Map<string, string[]>();
  for (const k of knowingsOf(entries)) {
    if (k.source === "told") tie(k.holder, k.from);
    else saw.set(k.of, [...(saw.get(k.of) ?? []), k.holder]);
  }
  for (const group of saw.values()) for (const a of group) for (const b of group) tie(a, b);
  // At the same place now.
  const where = Object.entries(statusOf(entries)).map(([who, f]) => [who, String((f as any)?.location?.title ?? "")] as const).filter(([, w]) => w);
  for (const [a, wa] of where) for (const [b, wb] of where) if (a < b && samePlace(wa, wb)) tie(a, b);
  return (a: string, b: string) => pairs.has(`${a}\u0000${b}`);
}

/**
 * What happened in the scene, seen. Everyone there but the player's character comes away knowing it — in its own
 * words, as they saw it — and the rumour mill carries it from there, by the same rules as everything else: along the
 * story's ties, garbled in the telling, held back by whoever is loyal to the one who did it. Before, only what was
 * done offstage was ever talked about; what happened at the feast stayed at the feast, and the world never heard
 * of the story the player was in.
 *
 * Who did it is whoever the event names first: "Jaime strikes the squire" is Jaime's, and he tells no one.
 */
export function witnessScene(chat: any, written: ChronicleEntry[], s: Record<string, string>) {
  const g = gossipOf(s.gossip_level);
  if (g === "off") return;
  const events = written.filter((e) => e.kind === "event" && e.title && !e.proposed);
  if (!events.length) return;
  const entries = chronicleOf(chat.id);
  const player = whoAmI(chat.persona_id)?.name ?? "";
  const dead = deadIn(entries);
  const cast = peopleOfChat(chat.id).filter((p) => !dead.has(p));
  const isHere = inScene(chat, entries);
  // The chat's own cast in the room — not everyone ever met, who are "here" only for having no place on record.
  const present = peopleOf(chat).filter((p: any) => p.present && !p.note && cast.includes(p.name) && isHere(p.name)).map((p: any) => p.name);
  const bonds = new Map(bondsOf(entries).map((b) => [`${b.from}\u0000${b.to}`, b.score]));
  const closeness = (f: string, t: string) => bonds.get(`${f}\u0000${t}`) ?? 50;
  const add: ChronicleEntry[] = [];
  let t = now();
  // What a watcher or hearer takes away: the deed, and the very words they heard — "Yvenna plants a rumour with a
  // maid" carries nothing to repeat; the words she said do (D-0045). Only when the record has them.
  const heard = (e: ChronicleEntry) => (e.evidence && Array.isArray(dataOf(e).saw) ? clip(`${e.title}: “${String(e.evidence).replace(/^["“]|["”]$/g, "")}”`, 400) : e.title);
  for (const e of events) {
    const listed = (/^With (.+)\.$/.exec(e.body ?? "")?.[1] ?? "").split(/,\s*/).filter(Boolean);
    const named = listed.map((n) => cast.find((c) => c.toLowerCase() === n.trim().toLowerCase() || meansPerson(n, c))).filter(Boolean) as string[];
    // Who did it and who saw it, as the Steward read them (D-0044); an older event without them, its first-named.
    const d = dataOf(e);
    const doer = [player, ...cast].filter(Boolean).map((p) => ({ p, at: firstMention(e.title, p) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0];
    const by = Array.isArray(d.by) ? (d.by as string[]) : doer ? [doer.p] : [];
    // Who saw it: those the event itself names, and whoever did it (R8). Being in the room is not having seen
    // everything: someone present but not named is unknown, and unknown stays unknown, so they are given nothing.
    // The place's own people who saw or heard it (D-0045): "a maid" told at the inn is the inn's maid.
    // Where the scene is now: a PLACE in this same reading has already moved it (the chat row passed in may predate it).
    const place = String((db.query("SELECT location FROM chats WHERE id = ?").get(chat.id) as any)?.location ?? chat.location ?? "").trim();
    for (const w of (Array.isArray(d.saw) ? d.saw as string[] : []).filter((p) => isRole(p) && !!place)) {
      add.push(knowingEntry({ holder: w, version: heard(e), of: e.id, source: "saw", from: "", distortion: 0, blames: "",
        spreads: willSpread(w, by, g, { rng: Math.random, closeness }), day: e.day ?? 0, by, scene: true, at: place },
        { message_id: e.message_id, day: e.day, minute: e.minute, source: "steward", visibility: "private" }, t++));
    }
    for (const w of new Set([...named, ...by].filter((p) => p !== player && (present.includes(p) || named.includes(p))))) {
      add.push(knowingEntry({ holder: w, version: by.includes(w) ? e.title : heard(e), of: e.id, source: "saw", from: "", distortion: 0, blames: "",
        spreads: willSpread(w, by, g, { rng: Math.random, closeness }), day: e.day ?? 0, by, scene: true },
        { message_id: e.message_id, day: e.day, minute: e.minute, source: "steward", visibility: "private" }, t++));
    }
  }
  if (add.length) copyChronicle(add, chat.id);
}

/** After a reply: when the story's day has turned, the Offstage takes its turn — once per day, never per message. */
/** Whether two tracked locations are the same place: "the Wicker Inn" and "The Wicker Inn common room" are. */
/**
 * Words in a "where" that say how someone is, or which side of something, not where: "seated at his desk in the
 * Tower" and "seated beside Brienne on the bench" share "seated", and that put the Hand at a feast across the city.
 */
const NOT_PLACES = new Set(["room", "common", "outside", "inside", "near", "with", "their", "hall",
  "seated", "sitting", "sits", "standing", "stands", "lying", "lies", "kneeling", "leaning", "resting", "waiting", "watching",
  "beside", "behind", "before", "against", "across", "among", "along", "alone", "back", "front", "side", "toward", "towards",
  "under", "above", "below", "upon", "onto", "into", "from", "within", "still", "just", "there", "here", "again", "later",
  "while", "where", "under", "close", "next", "over", "away", "left", "right", "other", "same", "end", "edge"]);
/**
 * Where someone is, for knowledge and its spreading (I-W13): their own place on record; else, for the player and the
 * chat's own cast while they are in the scene, where the scene is (chats.location, kept from PLACE: D-0023). Without
 * it, what a stableboy saw of a knight at the player's own inn was placed nowhere and so could surface nowhere.
 * Only on evidence of presence (below): never for membership alone, or for having no place on record.
 */
export function placeFinder(chat: any, entries: ChronicleEntry[]): (who: string) => string {
  const status = statusOf(entries);
  const scene = String(chat?.location ?? "").trim();
  const own = (who: string) => String((status[who] as any)?.location?.title ?? "");
  if (!scene || !chat) return own;
  const player = whoAmI(chat.persona_id)?.name ?? "";
  // Present on evidence only. Membership is not presence, having no place on record is not presence, and being
  // spoken of is not presence: "Has anyone heard from Jaime?" asked at the inn does not put Jaime at the inn. The
  // Steward's reading of who is here, when it is for the latest message; otherwise someone speaking in the scene.
  // Present by the one reading (A17): confirmed here is at the scene; elsewhere or unknown has only its own place.
  const where = presenceOf(chat, entries);
  return (who: string) => (who === player || where(who) === "here" ? scene || own(who) : own(who));
}

/**
 * Where someone usually lives (I-W27): the newest `home` on record, from the census, the story or the author. An
 * address for a letter and a ground for what they do on their own, never where they are: placeFinder alone says that.
 */
export function homeFinder(entries: ChronicleEntry[]): (who: string) => string {
  const status = statusOf(entries);
  return (who: string) => String((status[who] as any)?.home?.title ?? "");
}

/**
 * Whether someone is where the scene is, on evidence (D-0031): their own place on record, the Steward's fresh reading,
 * or speaking in the scene — never membership or having no place. With no place for the scene, as inScene has it.
 */
export function presentOnEvidence(chat: any, entries: ChronicleEntry[]): (who: string) => boolean {
  // Present by the one reading, and then D-0031's further requirement for a private take: fresh evidence of being
  // there to see or hear it — their own place at the scene, the latest reading of who is here, or speaking in it.
  const where = presenceOf(chat, entries);
  const scene = String(chat?.location ?? "").trim();
  const status = statusOf(entries);
  const last = db.query("SELECT id, name FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 3").all(chat.id) as any[];
  const read = presence.get(chat.id);
  const fresh = read && last[0] && read.at === `${last[0].id}:${changedAt.get(last[0].id) ?? 0}` ? new Set(read.said ?? read.here) : null;
  const speaking = new Set(last.map((m) => String(m.name ?? "")).filter(Boolean));
  const own = (who: string) => String((status[who] as any)?.location?.title ?? "");
  return (who: string) => where(who) === "here"
    && ((!!scene && !!own(who) && samePlace(own(who), scene)) || !!fresh?.has(who) || speaking.has(who));
}

/*
 * Physical presence (A17, D-0036): one reading for all of Hearth, in both modes. For each person: here (confirmed
 * present), away (confirmed elsewhere), or unknown — and unknown is neither: never counted present, never taken
 * for absent. Every system reads this; a system may ask more of someone (D-0031's private takes, the Offstage's
 * who-may-act), never redefine where they are.
 *
 * Read forward through the story, from evidence only. Membership establishes nothing; being spoken to, written to,
 * called for or looked at establishes nothing — people are addressed across rooms.
 *  - A card's own reply puts them in the scene; they stay, silent or not, until something changes. At the table the
 *    founding card is the narrator: its replies tell the scene, they do not put the character in it.
 *  - The Steward: a location it records (a partial update — only that person), and its WHO lines (an assessment:
 *    here, away, or unsure, which returns someone to unknown). Whoever an update leaves out keeps their state.
 *  - The Offstage's reading of who is here, at the message it was read at.
 *  - The player's own messages, read for precision rather than coverage (`sceneChange`): an explicit departure,
 *    someone explicitly joining or coming in, and the player's own move — carrying only companions already present,
 *    and only when it says they go together. Anything less certain waits for the Steward or the story.
 * At one message, the Offstage's reading first, then the Steward's: the Steward's lines carry the story's own words.
 */
export type Whereabouts = "here" | "away" | "unknown";

function negated(text: string, at: number): boolean {
  return /(?:\bnot|n't|\bnever|\bnor)\s+(?:yet\s+)?$/i.test(text.slice(Math.max(0, at - 14), at));
}

const MOVING = /\b(?:step(?:s|ped)?|walk(?:s|ed)?|come|comes|came|go|goes|went|head(?:s|ed)?|ride|rides|rode|climb(?:s|ed)?|slip(?:s|ped)?|hurr(?:y|ies|ied)|return(?:s|ed)?)\s+(?:back\s+)?(?:in(?:to)?|inside|up(?:stairs)?|down(?:stairs)?|out(?:side)?|to|toward|towards|through|across|onto)\b|\b(?:ride|rides|rode|walk|walks|walked|press(?:es|ed)?)\s+on\b|\b(?:enter(?:s|ed)?|arrive(?:s|d)?|reach(?:es|ed)?|camp(?:s|ed)?|make\s+camp|makes\s+camp|made\s+camp|set(?:s)?\s+(?:out|off))\b/gi;
const TOGETHER = /\b(?:we|us|together|the party|the column|the company|both knights|both of them|all of them|her companions|his companions|their companions|my companions)\b/i;

/**
 * What the player's message changes, read for precision, not coverage: only what it says outright. Unsure is
 * nothing — "leaves Arys a coin", "without Jaime noticing", "she heads out" with no one named stay as they were.
 */
export function sceneChange(text: string, cast: string[], player: string): { leave: string[]; join: string[]; moved: boolean; together: boolean } {
  const plain = String(text ?? "").replace(/"[^"]*"|“[^”]*”/g, " ");
  const word = (n: string) => ownWordOf(n).replace(/[^A-Za-z']/g, "");
  const leave = new Set<string>(), join = new Set<string>();
  const sentences = plain.split(/(?<=[.!?;*])/);
  // Her own move: said of herself outright — "I", "we", her name — never a pronoun's guess.
  const mineWord = word(player).toLowerCase();
  const others = cast.filter((n) => n !== player && word(n)).map((n) => word(n).toLowerCase());
  let moved = false, together = false;
  for (const s of sentences) {
    for (const m of s.matchAll(MOVING)) {
      if (negated(s, m.index!)) continue;
      const before = s.slice(0, m.index!).toLowerCase();
      const subject = [...before.matchAll(/[a-z']+/g)].map((w) => w[0]).reverse()
        .find((w) => w === "i" || w === "we" || w === "he" || w === "she" || w === "they" || w === mineWord || others.includes(w));
      // "I leave Arys downstairs and go up": an unconjugated verb in a sentence told by "I" is hers.
      const plainVerb = /^(?:step|walk|come|go|head|ride|climb|slip|hurry|return|enter|arrive|reach|camp|make|set)\b/i.test(m[0]);
      const mineToo = plainVerb && /\bI\b/.test(s.slice(0, m.index!));
      if (subject !== "i" && subject !== "we" && subject !== mineWord && !mineToo) continue;
      moved = true;
      if (subject === "we" || TOGETHER.test(s)) together = true;
      break;
    }
    if (moved) break;
  }
  for (const n of cast) {
    if (n === player) continue;
    const w = word(n);
    if (!w) continue;
    const who = String.raw`(?:ser\s+)?${w}(?!'s|’s)\b`;
    const out = [
      // "I leave Arys downstairs", "leaves Jaime with the horses" — left somewhere, not left something.
      new RegExp(String.raw`\b(?:leave|leaves|left|leaving)\s+${who}\s+(?:behind|below|downstairs|upstairs|outside|with\s+the\s+\w+|at\s+the\s+\w+|in\s+the\s+\w+)`, "i"),
      new RegExp(String.raw`\b(?:sends?|sent|sending|dismiss(?:es|ed)?)\s+${who}\s+(?:away|off|back|out|ahead)\b`, "i"),
      // He goes, said of him: "Arys stays behind", "Arys heads off", "Jaime leaves the room".
      new RegExp(String.raw`\b${who}\s+(?:stays?|stayed|remains?|remained|waits?|waited)\s+(?:behind|below|downstairs|upstairs|outside)\b`, "i"),
      new RegExp(String.raw`\b${who}\s+(?:departs?|departed|withdraws?|withdrew|heads?\s+off|headed\s+off|rides?\s+off|rode\s+off|walks?\s+out|walked\s+out|leaves|left)(?=\s*(?:[.!,;*]|$|\s+(?:the\s+(?:room|inn|hall|taproom|tavern|chamber|camp|house|tent)|for|to)\b))`, "i"),
    ];
    for (const re of out) { const m = re.exec(plain); if (m && !negated(plain, m.index)) { leave.add(n); break; } }
    if (leave.has(n)) continue;
    // Comes in, said outright: "Arys joins her", "Jaime comes in"; or goes with her: "we ride on with Arys".
    const comes = new RegExp(String.raw`\b${who}\s+(?:joins?|joined)\s+(?:her|him|them|us|me)\b|\b${who}\s+(?:comes?|came|walks?|walked|steps?|stepped)\s+in\b|\b${who}\s+(?:enters|entered)\b`, "i").exec(plain);
    if (comes && !negated(plain, comes.index)) join.add(n);
    else if (moved && new RegExp(String.raw`\bwith\s+${who}`, "i").test(plain)) join.add(n);
  }
  return { leave: [...leave], join: [...join], moved, together };
}

/**
 * The same spot, for being physically together: the same place, and not two named parts of it — the stable yard of
 * the inn is not its taproom, though both are "at the Honeywine ford". The spot is what is named before "of", "at"
 * or a comma; where either names none, the place decides.
 */
function sameSpot(a: string, b: string): boolean {
  if (!samePlace(a, b)) return false;
  const spot = (x: string) => new Set(groupKey(x.toLowerCase().replace(/^\s*(?:(?:at|in|on|by|inside|near|beside|within)\s+)?(?:the\s+)?/, "").split(/\s+(?:of|at|in|on)\s+|,/)[0])
    .split(" ").filter((w) => w.length > 3 && !NOT_PLACES.has(w)));
  const sa = spot(a), sb = spot(b);
  return !sa.size || !sb.size || [...sa].some((w) => sb.has(w));
}

/** Whose whereabouts the Steward assesses (A17): the chat's own characters, not muted, and not the table's narrator. */
function presenceAsked(chat: any): string[] {
  // At the table the founding card is asked about too, as the character it also is (D-0038): its narrating is set
  // apart in the Steward's rules, and its own replies establish nothing (see presenceOf).
  const player = whoAmI(chat.persona_id)?.name ?? "";
  return (membersOf(chat) as any[]).filter((m) => m.name && !m.muted && m.name !== player).map((m) => String(m.name));
}

/**
 * Who the Steward is asked WHO about for these passages: the chat's own characters, and the running cast already met
 * whom the passages themselves name (a courier, the thin man in grey) — at most four, never every NPC ever met. Being
 * named only puts them on the list; here still needs the story's own words (A17), and unsure stays unsure.
 */
/** A described person's head words: "the thin man in grey" is "thin man" in the story's own telling. */
function headOf(name: string): string {
  const h = name.toLowerCase().replace(/^(?:the|a|an)\s+/, "").split(/\s+(?:in|of|at|with|from|who|by)\s+/)[0].trim();
  return h.split(/\s+/).length >= 2 ? h : `\u0000${h}`; // one word alone ("courier") is not enough to go on
}

function presenceAskedFor(chat: any, passages: { text: string }[]): string[] {
  const members = presenceAsked(chat);
  const text = passages.map((p) => p.text).join("\n");
  const lower = text.toLowerCase();
  const dead = deadIn(chronicleOf(chat.id));
  const met = (db.query("SELECT name FROM npcs WHERE chat_id = ? AND deleted_at IS NULL AND parked = 0 AND seen = 1 ORDER BY created_at DESC").all(chat.id) as any[])
    .map((n) => String(n.name)).filter((n) => n && !members.includes(n) && !dead.has(n) && (lower.includes(n.toLowerCase()) || lower.includes(headOf(n)) || (!/^(?:the|a|an)\s/i.test(n) && meansPerson(text, n))));
  return [...members, ...met.slice(0, 4)];
}

/** At the table the founding card tells the story: its replies are the narrator's, not that character in the room. */
function narratorCardOf(chat: any): string {
  if (getSettings().mode !== "tabletop" || !chat?.character_id) return "";
  return (db.query("SELECT name FROM characters WHERE id = ?").get(chat.character_id) as any)?.name ?? "";
}

/** Where each person is: here, away, or unknown (see above). The player is always here. */
export function presenceOf(chat: any, entries: ChronicleEntry[], replacing: string | null = null): (name: string) => Whereabouts {
  // One walk per reading of the world: a reply's prompt asks it a dozen times (recall, candour, gossip, drives, the
  // lists) with the same entries, and the walk over 400 messages doubled its cost on a long campaign. Kept against
  // that entries array, and only while nothing it reads has changed: the chat's latest message, its location and
  // members, the mode, and the Offstage's reading.
  const latest = (db.query("SELECT id FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1").get(chat.id) as any)?.id ?? "";
  const live = db.query("SELECT location, persona_id, character_id FROM chats WHERE id = ?").get(chat.id) as any;
  const memberKey = (db.query("SELECT group_concat(character_id || ':' || muted) AS k FROM (SELECT character_id, muted FROM chat_members WHERE chat_id = ? ORDER BY position)").get(chat.id) as any)?.k ?? "";
  const key = [chat.id, replacing ?? "", latest, live?.location ?? chat.location ?? "", live?.persona_id ?? "", live?.character_id ?? "", memberKey, getSettings().mode, presence.get(chat.id)?.at ?? "", JSON.stringify(presence.get(chat.id)?.said ?? null)].join("\u0000");
  const kept = walked.get(entries)?.get(key);
  if (kept) return kept;
  const answer = presenceWalk(chat, entries, replacing);
  if (!walked.has(entries)) walked.set(entries, new Map());
  walked.get(entries)!.set(key, answer);
  return answer;
}
const walked = new WeakMap<ChronicleEntry[], Map<string, (name: string) => Whereabouts>>();

function presenceWalk(chat: any, entries: ChronicleEntry[], replacing: string | null): (name: string) => Whereabouts {
  const player = whoAmI(chat.persona_id)?.name ?? "";
  const members = membersOf(chat) as any[];
  const cast = [...new Set([...members.map((m) => String(m.name ?? "")), ...peopleOfChat(chat.id)].filter((n) => n && n !== player))];
  const narrator = narratorCardOf(chat);
  const byCard = new Map<string, string>(members.filter((m) => m.id && m.name).map((m) => [String(m.id), String(m.name)]));
  let rows = (db.query("SELECT id, role, name, character_id, content FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 400").all(chat.id) as any[]).reverse();
  if (replacing) { const cut = rows.findIndex((r) => r.id === replacing); if (cut >= 0) rows = rows.slice(0, cut); }
  const at = new Map(rows.map((r, i) => [r.id, i]));
  const byMessage = new Map<number, ChronicleEntry[]>();
  for (const e of liveEntries(entries)) {
    const located = e.kind === "status" && e.field === "location" && !!e.subject && !!String(e.title ?? "").trim();
    // An event the Steward recorded "With X, Y." happened with them there: its own account of who took part.
    const withThem = e.kind === "event" && e.source === "steward" && /^With .+\.$/.test(String(e.body ?? ""));
    if (!located && !withThem && e.kind !== "presence") continue;
    const i = e.message_id && at.has(e.message_id) ? at.get(e.message_id)! : -1;
    if (!byMessage.has(i)) byMessage.set(i, []);
    byMessage.get(i)!.push(e);
  }
  const read = presence.get(chat.id);
  const readAt = read ? at.get(read.at.split(":")[0]) ?? -2 : -2;
  const scene = String(chat.location ?? "").trim();
  const state = new Map<string, Whereabouts>();
  // Whose state rests on the Steward's reading of the story's own words, until the story itself changes it.
  const quoted = new Set<string>();
  const set = (n: string, w: Whereabouts) => { state.set(n, w); quoted.delete(n); };
  let mine = "";
  const apply = (list: ChronicleEntry[] | undefined) => {
    for (const e of [...(list ?? [])].sort((a, b) => a.created_at - b.created_at)) {
      if (e.kind === "event") {
        const listed = (/^With (.+)\.$/.exec(String(e.body ?? ""))?.[1] ?? "").split(/,\s*/).map((n) => n.trim());
        for (const n of cast) if (listed.some((l) => l.toLowerCase() === n.toLowerCase())) { state.set(n, "here"); quoted.add(n); }
        continue;
      }
      if (e.kind === "presence") {
        const d = dataOf(e);
        for (const n of (d.here ?? []) as string[]) if (n !== player) { state.set(n, "here"); quoted.add(n); }
        for (const n of (d.away ?? []) as string[]) if (n !== player) { state.set(n, "away"); quoted.add(n); }
        for (const n of (d.unsure ?? []) as string[]) { state.delete(n); quoted.delete(n); }
        continue;
      }
      const title = String(e.title);
      if (e.subject === player) { mine = title; continue; }
      quoted.add(e.subject!);
      const ref = mine || scene;
      if (meansPerson(title, player) || [...state].some(([h, w]) => w === "here" && meansPerson(title, h)) || (ref && sameSpot(title, ref))) state.set(e.subject!, "here");
      else if (ref) state.set(e.subject!, "away");
    }
  };
  // Muted by the author: away from the scene, as muting has always meant — a statement, not membership alone.
  for (const m of members) if (m.muted && m.name) state.set(String(m.name), "away");
  apply(byMessage.get(-1));
  rows.forEach((r, i) => {
    if (r.role === "user") {
      const c = sceneChange(r.content, cast, player);
      if (c.moved) {
        mine = "";
        // She moved on: those with her go too only when it says so; otherwise they stay where she left them.
        if (!c.together) for (const [n, w] of [...state]) if (w === "here") set(n, "away");
      }
      for (const n of c.join) set(n, "here");
      for (const n of c.leave) set(n, "away");
    } else if (r.role === "assistant") {
      // Their own reply, by card: the name on a row can be empty or, misfiled, someone else's. A row with no card
      // (imported, or older) goes by its name, when that is a member's — never the narrator's.
      const who = r.character_id ? byCard.get(r.character_id) : [...byCard.values()].find((n) => n === r.name);
      if (who && who !== narrator) set(who, "here");
    }
    // The Offstage's reading corrects what was inferred, but not what the Steward placed on the story's own words
    // since: a small model's "AWAY | Davren" had the man on the bench beside her deciding his day offstage.
    if (i === readAt && read) {
      for (const n of read.said ?? read.here ?? []) if (cast.includes(n) && !quoted.has(n)) state.set(n, "here");
      for (const n of read.away ?? []) if (cast.includes(n) && !quoted.has(n)) state.set(n, "away");
    }
    apply(byMessage.get(i));
  });
  // The founding card at the table is here only on the story's evidence of the character itself — joined, placed by
  // the Steward — never on its own replies, which are the narrator's (D-0038).
  return (name: string) => (name === player ? "here" : state.get(name) ?? "unknown");
}

/** The two lists of a reply (A17): who is here, by the shared reading. */
export function presentAtReply(chat: any, entries: ChronicleEntry[], replacing: string | null = null): { here: (name: string) => boolean } {
  const where = presenceOf(chat, entries, replacing);
  return { here: (name: string) => where(name) === "here" };
}

function samePlace(a: string, b: string): boolean {
  const words = (x: string) => new Set(groupKey(x).split(" ").filter((w) => w.length > 3 && !NOT_PLACES.has(w)));
  const wa = words(a);
  return [...words(b)].some((w) => wa.has(w));
}

/**
 * The latest recap in play for this chat: where the story stands now. Newest by when it was saved or changed,
 * or made, which its id records; among recaps with no date at all (imported), the last in its book. Older
 * recaps are where the story stood once, and are not read.
 */
export function latestRecap(chat: any, all: LoreEntry[] = loreFor(chat)): LoreEntry | null {
  const recaps = all.filter((e) => e.recap && e.enabled && e.content.trim());
  if (!recaps.length) return null;
  const dated = recaps.filter((e) => recencyOf(e)).sort((a, b) => recencyOf(b) - recencyOf(a));
  return dated[0] ?? recaps[recaps.length - 1];
}

/** Every entry in play for this chat, less the recaps that are not the latest: those are where it stood once. */
function loreInPlay(chat: any): LoreEntry[] {
  const all = loreFor(chat);
  const recap = latestRecap(chat, all);
  return all.filter((e) => !e.recap || e.id === recap?.id);
}

/**
 * What the world's notes say right now: the latest recap, as how things stand; and the entries the latest part
 * of the story calls up by their keywords — facts about people and places, read whatever their age. Never an
 * older recap.
 */
function loreNow(chat: any, s: Record<string, string>, rows: { name?: string; content: string; role?: string }[]) {
  const named = (e: LoreEntry) => e.comment || e.keys[0] || "an entry";
  try {
    const recap = latestRecap(chat);
    const called = activate(loreFor(chat).filter((e) => !e.recap), rows.map((r) => ({ role: r.role ?? "assistant", content: r.content })), {
      scanDepth: Number(s.lore_scan_depth) || 4, maxChars: 4000,
    }).map((a) => a.entry);
    return [
      ...(recap ? [{ name: named(recap), content: recap.content, recap: true }] : []),
      ...called.map((e) => ({ name: named(e), content: e.content, recap: false })),
    ];
  } catch { return []; }
}

/** The notes as the reading of who is here takes them: the recap as how things stand, then what the scene calls up. */
function notesFor(lore: { content: string; recap: boolean }[], cap: number) {
  const line = (e: { content: string }, n: number) => `- ${e.content.replace(/\s+/g, " ").slice(0, n)}`;
  const recap = lore.find((e) => e.recap), called = lore.filter((e) => !e.recap).slice(0, 6);
  return [
    recap ? `The latest recap — how things stand now:\n${line(recap, cap * 3)}` : "",
    called.length ? `Notes the scene calls up — facts about the people and places in it; where they disagree with the recap or the story, those are newer:\n${called.map((e) => line(e, cap)).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

/** Who was read as in the scene, for the message it was read at: asked once per turn of the story, not per run. */
const presence = held_(new Map<string, { at: string; here: string[]; away?: string[]; said?: string[] }>());
/** For tests, whose chats reuse the same ids from one to the next. */
export const forgetPresence = () => presence.clear();

/**
 * Who is physically in the scene with the player — read by the Offstage's model from the latest part of the
 * story and the lorebook entries it calls up, because being in a scene is a matter of the story, not of who
 * was named lately. Null when it cannot be read, so the caller falls back to a rule.
 */
async function whoIsHere(chatId: string, conn: ReturnType<typeof offstageConnection>, fold: boolean, cast: string[], player: string,
  recent: { name?: string; content: string }[], lore: { name: string; content: string; recap: boolean }[]): Promise<string[] | null> {
  const last = (db.query("SELECT id FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1").get(chatId) as any)?.id ?? "";
  // The message, and which take of it: a swipe or an edit keeps the id, and may have walked someone out of the room.
  const at = `${last}:${changedAt.get(last) ?? 0}`;
  const known = presence.get(chatId);
  if (known && known.at === at) return known.said ?? known.here;
  const system = "You read where a story is right now and say who is physically there. You never continue the story and never explain yourself.";
  const prompt = [
    `People: ${cast.join("; ")}`,
    `The player's character: ${player || "the player"}`,
    notesFor(lore, 500),
    // Every one of the latest messages, each cut to fit, rather than the tail of the last two.
    `The story, latest part:\n\n${[...recent].reverse().map((r: any, i: number, all: any[]) => `${r.name ? `${r.name}: ` : ""}${trimmed(storyOnly(readAs("offstage", r, all.length - 1 - i)))}`).join("\n\n")}`,
    `For each person in the list write one line: HERE | name — if they are physically in the scene with ${player || "the player"} right now — or AWAY | name | where they are, as far as the story or the notes say. The story itself is the surest word, then the latest recap. Nothing else.`,
  ].filter(Boolean).join("\n\n");
  let asked: OffstageAnswer;
  try {
    asked = await askOffstage(conn, fold, system, prompt, (_s, th) => /^\W*(HERE|AWAY)\W*\|/im.test(fielded(th)), { temperature: 0, reader: "who is here" });
  } catch { return null; }
  // No trustworthy answer: the rule stands in, as when it cannot be reached (D-0041).
  if (!asked.answer.trim()) return null;
  const text = fielded(asked.answer);
  const here: string[] = [];
  const away: string[] = [];
  let lines = 0;
  for (const line of text.split(/\r?\n/)) {
    const m = /^\W*(HERE|AWAY)\W*\|\s*([^|]+)/i.exec(line.trim());
    if (!m) continue;
    lines++;
    const name = m[2].trim().toLowerCase();
    const who = cast.find((c) => c.toLowerCase() === name) ?? namedIn(m[2], cast)[0];
    if (who) (m[1].toUpperCase() === "HERE" ? here : away).push(who);
  }
  if (!lines) return null;
  // Someone it left out is not "away" for that: a small model answered for two of eighteen, and the other sixteen
  // were sent offstage by saying nothing. Those it did not name are left to the record (see inScene).
  // Those it did not name keep what the shared reading already had (A17): an omission is not news.
  presence.set(chatId, { at, here, away, said: [...here] });
  return here;
}

/** Messages in one long day before the world offstage moves again. */
const OFFSTAGE_EVERY = 12;

export async function offstageTurn(chatId: string) {
  const s = getSettings();
  if (levelOf(s.offstage_level) === "off" || s.story_world === "0") return;
  try { archiveGoals(chatId); } catch (e) { console.error("[offstage] putting goals away:", e); }
  const chat = db.query("SELECT offstage_day, offstage_since FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return;
  const day = clockOf(calendarOf(chatId), chronicleOf(chatId)).day;
  // The first time, the day is only noted: turning this on does not set the world moving behind a scene already under way.
  if (chat.offstage_day < 0) { db.query("UPDATE chats SET offstage_day = ?, offstage_since = ? WHERE id = ?").run(day, now(), chatId); return; }
  // The clock gone back — a misread "a year later" taken back by hand — and the world's day with it. Left ahead, the
  // world would stand still until the story caught up with a day that never came; and what it had sent on its way,
  // timed from that day, would keep it waiting as long. Both are brought back by as much as the clock was.
  if (day < chat.offstage_day) {
    const back = chat.offstage_day - day;
    db.query("UPDATE chats SET offstage_day = ? WHERE id = ?").run(day, chatId);
    const shift = db.query("UPDATE chronicle SET data = ? WHERE id = ?");
    for (const e of liveEntries(chronicleOf(chatId))) {
      const d = dataOf(e);
      // Only what was sent from the days that did not happen: news sent before them is on its true way already.
      if (e.day === null || e.day <= day) continue;
      if (e.kind === "news" && d.state === "travelling") shift.run(JSON.stringify({ ...d, due: Math.max(day, Number(d.due) - back) }), e.id);
      else if (e.kind === "hook" && Number.isFinite(Number(d.until))) shift.run(JSON.stringify({ ...d, until: Math.max(day, Number(d.until) - back) }), e.id);
    }
    return;
  }
  if (day > chat.offstage_day) {
    db.query("UPDATE chats SET offstage_day = ? WHERE id = ?").run(day, chatId);
    const r: any = await offstageRun(chatId);
    // Set aside for a reply before it could move anyone: the new day is still to come, after the next one.
    // So is a day set aside because the story changed under it: the swipe undid what it had written, and it is owed.
    // And a day that found the world still busy with the last one: it has not had its turn, and gets it next reply.
    if ((r?.yielded && !r.acted) || r?.setAside || r?.busy) db.query("UPDATE chats SET offstage_day = ? WHERE id = ? AND offstage_day = ?").run(chat.offstage_day, chatId, day);
    return;
  }
  // A long stretch of one day — a feast, a siege, a slow evening — still gives the world its turn: once enough has
  // been said since anyone offstage last moved, or since the world began watching this chat. Before, it waited for
  // the world to have moved once, and a story that never left its first day never moved at all, however long it ran.
  if (messagesUntilMidday(chatId, chat.offstage_since) === 0) await offstageRun(chatId, { midday: true });
}

/**
 * How many more messages before a long day gives the world its turn: counted from whichever is latest of someone
 * offstage moving, the world trying (a run that failed, or found nobody to move, is not tried again after every
 * single reply — each try is a call to its model, paid for), and the world beginning to watch this chat.
 */
function messagesUntilMidday(chatId: string, since?: number): number {
  const watched = since ?? (db.query("SELECT offstage_since FROM chats WHERE id = ?").get(chatId) as any)?.offstage_since ?? 0;
  const last = (db.query("SELECT MAX(created_at) t FROM chronicle WHERE chat_id = ? AND kind = 'offstage' AND undone_at IS NULL").get(chatId) as any)?.t ?? 0;
  const tried = (db.query("SELECT MAX(created_at) t FROM offstage_runs WHERE chat_id = ?").get(chatId) as any)?.t ?? 0;
  const said = (db.query("SELECT COUNT(*) n FROM messages WHERE chat_id = ? AND created_at > ?").get(chatId, Math.max(last, tried, watched)) as any)?.n ?? 0;
  return Math.max(0, OFFSTAGE_EVERY - said);
}

/**
 * What the narrator is told of it all: what has become true, what could be
 * noticed, and a threat let in as a scene. Never a name with a secret, never
 * a plan — those are in the ledger, and the ledger is not in the prompt.
 */
function offstageBrief(chatId: string, entries: ChronicleEntry[], played = ""): string[] {
  const live = liveEntries(entries);
  const day = clockOf(calendarOf(chatId), entries).day;
  // A "fact" of a word or two ("Word") is a model's answer broken off, not something true in the world.
  // What has been overtaken is kept in the ledger but no longer said to be true (I-W26; see settleNews).
  const facts = live.filter((e) => e.kind === "consequence" && !dataOf(e).retired && e.title.trim().split(/\s+/).length >= 3).slice(-6).map((e) => e.title);
  const hooks = live.filter((e) => e.kind === "hook" && (dataOf(e).until ?? day) >= day).slice(-4).map((e) => e.title);
  const threat = threatToPlay(entries);
  const out: string[] = [];
  // Rumours held by people in the scene: theirs to bring up, believe or keep — never the truth of it.
  const s = getSettings();
  if (gossipOf(s.gossip_level) !== "off") {
    const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
    // The people in the scene, as Story World tells it (see inScene) — not every member of the chat.
    const isHereNow = chat ? inScene(chat, entries) : () => false;
    const here = new Set(chat ? peopleOf(chat).filter((p) => p.present && p.note !== "the player" && isHereNow(p.name)).map((p) => p.name) : []);
    const decay = Number(s.gossip_decay) > 0 ? Number(s.gossip_decay) : 10;
    // Not what they saw here with the player: the story has that already. What they carry in from elsewhere.
    // Those touching the player's character or someone in the room first, then the juiciest; nothing nobody would repeat.
    const juice = juiceMap(entries);
    const player = chat ? whoAmI(chat.persona_id)?.name ?? "" : "";
    const near = [player, ...here].filter(Boolean);
    const touches = (k: Knowing) => near.some((n) => n !== k.holder && (meansPerson(k.version, n) || k.blames === n || k.by.includes(n)));
    // And the talk of the place itself (I-W13): what its unnamed people — a stableboy, a maid — saw or were told, where
    // the scene now is. They need no card to be there; they are there because that is where they came by it.
    const scenePlace = String(chat?.location ?? "").trim();
    const local = (k: Knowing) => !!scenePlace && isRole(k.holder) && !!k.at && samePlace(k.at, scenePlace);
    const rumours = knowingsOf(entries, day).filter((k) => (here.has(k.holder) || local(k)) && !k.by.includes(k.holder) && !(k.scene && k.source === "saw")
      && stillGoing(k, day, decay * 2) && juiceOf({ juice: (of) => juice.get(of) }, k.of) > 0)
      .reverse().sort((a, b) => Number(touches(b)) - Number(touches(a)) || juiceOf({ juice: (of) => juice.get(of) }, b.of) - juiceOf({ juice: (of) => juice.get(of) }, a.of)).slice(0, 5);
    // One about someone here is said as about them (I-W15): what its hearer makes of it should reach how they treat
    // that person, over anything at all, not only be news to pass on. What they make of it is theirs, from what they
    // heard and who told them; nothing is decided for them here.
    const aboutWhom = (k: Knowing) => near.find((n) => n !== k.holder && (meansPerson(k.version, n) || k.blames === n || k.by.includes(n)));
    const about = rumours.filter((k) => aboutWhom(k)), general = rumours.filter((k) => !aboutWhom(k));
    if (general.length) {
      out.push(`What some of the people here have seen or heard — each knows only their own, and it may be wrong. It is theirs to use: within the next few replies, let at least one of them bring something up, act on it, or let it sharpen how they treat someone — a pointed question, a jab, a warning, a lie, a bargain — the way they would. It is not the truth, and the player's character knows only what they are told in the story: ${general.map((k) => knowingTold(k, "narrator")).join("; ")}.`);
    }
    for (const k of about) {
      const whom = aboutWhom(k)!, them = isRole(k.holder) ? k.holder.replace(/^(?:a|an|one of the|one of|some)\s+/i, "the ") : k.holder;
      out.push(`${knowingTold(k, "narrator")}. It is about ${whom}${whom === player ? ", the player's character" : ""}. Whether ${them} believes it, and what ${them} thinks of ${whom} for it, is for you to judge from what was heard, who told it, and who ${them} is in this story. Let it show in how ${them} deals with ${whom} the next time they meet, even over something ordinary; ${them} need not mention it. It may be wrong, and ${whom} knows only what the story tells them.`);
    }
  }
  // What the people in the scene want: the story plays them, so their aims are its to play — as motive, never told.
  // Not those away: their plans stay in the ledger, and the story learns only what becomes true.
  {
    const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
    const isHere = chat ? inScene(chat, entries) : () => false;
    const here = new Set(chat ? (membersOf(chat) as any[]).filter((m) => !m.muted && isHere(m.name)).map((m) => m.name) : []);
    // And whoever is being played this turn, wherever they are: their own aims, which neither place them in the scene
    // nor tell anyone else of them (D-0038).
    const apart = !!played && !here.has(played);
    if (played) here.add(played);
    // One aim said twice in other words is one aim (I-W26): listed twice, it read as twice the push.
    const drives = agendasOf(entries).filter((g) => g.status === "active" && here.has(g.who))
      .filter((g, i, all) => !all.slice(0, i).some((o) => o.who === g.who && alike(o.goal, g.goal))).slice(0, 8);
    if (drives.length) {
      // Each aim is its holder's alone (I-W8): in a group, nobody acts on another's. Written as "X's aim: …", which reads
      // whether the aim was given as "to watch the column" or "Watch the column" (I-W10).
      const several = new Set(drives.map((g) => g.who)).size > 1;
      out.push(`What drives ${apart ? `${played}, who is speaking now${here.size > 1 ? ", and the people in the scene" : ""}` : "the people in the scene"} — their own aims, which the player's character does not know${several ? ". Each is known only to the one who holds it: nobody else here knows it, and nobody acts on another's — it is for you to play through its holder" : ""}. They are theirs to pursue as they would: when a moment suits them, they may take a step toward what they want — ask, push, steer, bargain, slip away, scheme — without waiting on the player; or they may wait, watch, reconsider, keep it hidden, or simply go about their day. An aim need not show in every reply. Let it show in what they do and say; never state it in the telling, and never have them confess it unless the moment truly draws it out: ${drives.map((g) => `${g.who}'s ${aimKind((g as any).horizon)}${several ? ", theirs alone" : ""}: ${g.goal.replace(/^\s*(?:to\s+)?/i, "").replace(/\.$/, "")}${g.why ? ` (${g.why})` : ""}`).join("; ")}.`);
    }
    // What they made of what has happened here: the latest take of each, while it is fresh.
    const takes = new Map<string, string>();
    for (const e of liveEntries(entries)) if (e.kind === "take" && e.subject && here.has(e.subject) && (e.day ?? day) >= day - 2) takes.set(e.subject, e.title);
    if (takes.size) {
      out.push(`What the people here have privately made of what has happened in this scene — what they think, suspect, resent or intend. The player's character does not know it${takes.size > 1 ? ", and each person's is theirs alone: the others here do not know it" : ""}. It should colour how they act now; they may act on it when it suits them, or keep it to themselves for now; never state it in the telling: ${[...takes].slice(-6).map(([who, take]) => `${who}: ${take}`).join("; ")}.`);
    }
  }
  if (facts.length) {
    out.push(`True in the world now, whether or not the player's character knows it — let it show only through what they could actually see or hear: ${facts.join("; ")}.`);
  }
  if (hooks.length) {
    out.push(`Things that could be noticed, if the player's character is somewhere to notice them: put them in the scene, in passing, where they could be seen or overheard. Never decide that they noticed, or what they make of it — that is the player's: ${hooks.join("; ")}.`);
  }
  // What is due to reach the player's character: one thing at a time, so the story is not handed a stack of them.
  const news = offeredNews(entries, day, chatId);
  // Pressed once it has waited: told plainly that this reply is the one.
  const pressed = news ? Number(dataOf(news).tries ?? 0) >= NEWS_PRESS[dataOf(news).mode === "scene" ? "scene" : "word"] : false;
  if (news && dataOf(news).mode === "scene") {
    out.push(`${pressed ? "This has waited long enough: open this reply with it. " : ""}Play this out now, as something happening where the player's character is (${news.body || "it comes to them"}): ${news.title}. A letter or message in it says what it was written to say, in its own tone. Begin it in the scene and let it unfold; never decide what the player's character does, says or feels.`);
  } else if (news) {
    out.push(pressed
      ? `News reaches the player's character, and it has waited long enough — bring it in during this reply, the way it would arrive (${news.body || "word of it"}): ${news.title}. A letter or message says what it was written to say, in its own tone. This is what they hear, which may not be the whole truth; never decide what they make of it, or what they do.`
      : `News reaches the player's character — bring it into the story within the next few replies, the way it would arrive (${news.body || "word of it"}), at a natural moment, never in the middle of a conversation: ${news.title}. A letter or message says what it was written to say, in its own tone. This is what they hear, which may not be the whole truth; never decide what they make of it, or what they do.`);
  }
  if (threat) {
    out.push(getSettings().mode === "tabletop"
      ? `Bring this into the story now, as something happening in the scene: ${threat.title}. At the table the dice decide it, not you: if it comes to blows, start a fight with [[fight: the attackers]] and let the rolls and the sheets say who is hurt; otherwise call for a check. Never decide what the players do, say or feel.`
      : `Bring this into the story now, as something happening in the scene: ${threat.title}. Play out the attempt, but do not decide whether it succeeds — the player's character may resist, escape or be helped. Never decide what they do, say or feel.`);
  }
  return out;
}

/**
 * The threat the next reply plays: one let in — or, when nobody is to be asked, one still waiting from when they
 * were — the oldest first, so one sent days ago is not put off for ever by each new one. One at a time: the others
 * wait for the replies after.
 */
function threatToPlay(entries: ChronicleEntry[], before = Infinity) {
  const mine = (e: ChronicleEntry) => e.kind === "threat" && e.created_at < before;
  const live = liveEntries(entries).filter(mine);
  return (threatsAsk(getSettings()) ? live : [...live, ...pending(entries).filter(mine)])
    .sort((a, b) => a.created_at - b.created_at)[0];
}

/** A line with the one who did it taken out of it: their name, and the part of it that is theirs, become "someone". */
export function unnamed(text: string, who: string, card = ""): string {
  const TITLES = new Set(["ser", "lord", "lady", "king", "queen", "prince", "princess", "maester", "septa", "septon", "the", "old", "young", "little", "of"]);
  const TITLE = "(?:(?:Queen|King|Lord|Lady|Ser|Prince|Princess|Maester|Septa|Septon)\\s+)?";
  // Capitalised only because a sentence starts there: "When Baelish…" is still Baelish.
  const OPENERS = new Set(["when", "then", "after", "before", "while", "at", "in", "on", "if", "as", "once", "tonight", "today",
    "meanwhile", "but", "and", "so", "now", "that", "with", "by", "from", "for", "to", "where", "until", "though"]);
  const HOLDINGS = "men|man|guards?|soldiers?|gold|coin|silver|banners?|household|knights?|riders?|swords?|host|army|retainers?|servants?|agents?|spies|spy|ships?|letters?|seal";
  const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const someone = (_m: string, poss?: string) => (poss ? "someone's" : "someone");
  let out = String(text);
  // What they are called besides their name, as their own card says it: "known as the Kingslayer", "\"Littlefinger\"".
  const bynames = new Set<string>();
  for (const m of card.matchAll(/\b(?:known as|called|nicknamed|byname|styled)\s+["“']?((?:the\s+)?[A-Z][\w'-]+(?:\s+[A-Z][\w'-]+)?)/gi)) bynames.add(m[1]);
  for (const m of card.matchAll(/["“]((?:[Tt]he\s+)?[A-Z][\w'-]+)["”]/g)) if (!/\s/.test(m[1]) || /^the\s/i.test(m[1])) bynames.add(m[1]);
  // The whole name, and anything they are called by, wherever it stands.
  for (const name of [who, ...bynames]) {
    const bare = name.replace(/^the\s+/i, "");
    out = out.replace(new RegExp(`${TITLE}(?:\\b[Tt]he\\s+)?\\b${esc(bare)}\\b('s)?`, "g"), someone);
  }
  // Each part of the name on its own — "Petyr", "Lord Baelish", "Baelish's men" — unless it is plainly somebody
  // else's: "Sansa Stark" stays Sansa's when it is Arya who acts, and "a Lannister man" is a house, not a person.
  for (const part of who.split(/\s+/).filter((w) => w.length > 2 && !TITLES.has(w.toLowerCase()))) {
    out = out.replace(new RegExp(`(?<!\\b(?:[Aa]n?|[Tt]he)\\s)${TITLE}\\b${esc(part)}\\b('s)?(?=(\\s+(?:${HOLDINGS})\\b)?)`, "g"),
      (m, poss, held, at, all: string) => {
        const before = all.slice(0, at).match(/([A-Z][\w'-]*)\s$/)?.[1];
        if (before && !TITLES.has(before.toLowerCase()) && !OPENERS.has(before.toLowerCase())) return m;
        // "Lannister guards", "Baelish gold": theirs, so someone's.
        return held && !poss ? "someone's" : someone(m, poss);
      });
  }
  // A line that opens on "She" has no one for it to mean, and the narrator would find someone in the scene to fill it.
  out = out.replace(/^(?:She|He|They)\b/, "Someone");
  return out.replace(/^someone/, "Someone").replace(/([.!?]\s+)someone/g, "$1Someone");
}

/**
 * Whether a line is about this person: by their own name — "Yvenna", "Jaime" — not their house. "A Lannister
 * man" is not about Jaime, and in a story full of Lannisters, taking a surname for the person made everything
 * at court land on whoever was travelling with one.
 */
function meansPerson(text: string, person: string): boolean {
  const TITLES = new Set(["ser", "lord", "lady", "king", "queen", "prince", "princess", "maester", "septa", "septon", "bronze", "the", "old", "young", "little", "grand", "high", "sir", "dame"]);
  const own = person.split(/\s+/).find((w) => (w.length > 2 || /[^\x00-\x7f]/.test(w)) && !TITLES.has(w.toLowerCase()));
  if (!own) return false;
  // In any alphabet (see hasName): "ジェイミー" stripped to nothing was found in every line, and "Zoë" in none.
  return hasName(text, bareName(own));
}

/**
 * Chance for how news travels, apart from the dice: whether a plan works and whether a trace is left are the
 * rolls the game turns on, and drawing from the same source for the news would shift every one of them.
 */
const newsChance = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/** What is on its way to the player's character whose days are up: what happens to them first, then word; oldest first. */
function dueNews(entries: ChronicleEntry[], day: number, chatId?: string) {
  // A scene is where it was meant to happen: queued while she was at the castle, it goes to the back while she seems
  // to be somewhere else — not first in line, offered reply after reply where it cannot happen, holding back
  // everything behind it. Only to the back, never out: the tracker words the same hall a dozen ways, and a scene
  // hidden for a change of words would never come. Word finds her anywhere.
  const now = chatId ? playerPlace(chatId, entries) : "";
  const away = (e: ChronicleEntry) => dataOf(e).mode === "scene" && !!dataOf(e).at && !!now && !samePlace(String(dataOf(e).at), now);
  return liveEntries(entries).filter((e) => e.kind === "news" && dataOf(e).state === "travelling" && Number(dataOf(e).due ?? 0) <= day)
    .sort((a, b) => Number(!!dataOf(b).first) - Number(!!dataOf(a).first)
      || Number(away(a)) - Number(away(b))
      || Number(dataOf(b).mode === "scene") - Number(dataOf(a).mode === "scene") || a.created_at - b.created_at);
}

/**
 * The news the story is handed: the first that is due and that the author has let in, before `before` (the reply's
 * start) — never one only asked about. Asked and not answered, or answered "not yet", it stays offstage: the
 * invitation is the gate, and nothing behind it reaches the narrator (D-0047). Accepted while a reply is being
 * written, it is for the next reply: that one's prompt was assembled without it, and it is not counted against it.
 */
/** Replies an invitation stays up unanswered before it gives way; then replies it rests before it is asked again. */
const INVITE_SHOWN = 3;
const INVITE_REST = 6;
/** The story's replies so far: a turn, however many times it is swiped, is one. */
function repliesIn(chatId: string): number {
  return (db.query("SELECT COUNT(*) n FROM messages WHERE chat_id = ? AND role = 'assistant'").get(chatId) as any).n;
}
/**
 * The development asked about above the writing line (D-0048): due, not yet let in, and not resting. Among them the
 * one ignored the fewest times round, then the queue's own order — so an ignored one gives way to another waiting,
 * and comes back once the others have had their turn and its rest is over. Visibility only: the ledger lists every
 * one, and any can be let in, put off or skipped there.
 */
function invitationOf(entries: ChronicleEntry[], day: number, chatId: string) {
  const now = repliesIn(chatId);
  const rounds = (e: ChronicleEntry) => Math.floor((Array.isArray(dataOf(e).ignored) ? dataOf(e).ignored.length : 0) / INVITE_SHOWN);
  const waiting = dueNews(entries, day, chatId).filter((e) => !dataOf(e).first && !(Number(dataOf(e).rest_until ?? 0) > now));
  return waiting.map((e, i) => ({ e, i })).sort((a, b) => rounds(a.e) - rounds(b.e) || a.i - b.i)[0]?.e;
}
/**
 * After a reply: the invitation that stood unanswered through it is noted as ignored by that reply — once per
 * message, however often it is swiped. Ignored INVITE_SHOWN times, it rests INVITE_REST replies. Never let go for it.
 */
function noteIgnored(chatId: string, by: string) {
  const entries = chronicleOf(chatId);
  const n = invitationOf(entries, clockOf(calendarOf(chatId), entries).day, chatId);
  if (!n || !by) return;
  const d = dataOf(n);
  const ignored: string[] = Array.isArray(d.ignored) ? d.ignored.map(String) : [];
  if (ignored.includes(by)) return;
  const next = [...ignored, by];
  const rest = next.length % INVITE_SHOWN === 0 ? { rest_until: repliesIn(chatId) + INVITE_REST } : {};
  db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify({ ...d, ignored: next, ...rest }), n.id);
}

function offeredNews(entries: ChronicleEntry[], day: number, chatId?: string, before = Infinity) {
  return dueNews(entries, day, chatId).find((e) => !!dataOf(e).first && Number(dataOf(e).accepted_at ?? 0) <= before);
}

/** Replies a piece of news is offered for before it is let go; after NEWS_PRESS of them, the narrator is pressed. */
const NEWS_PATIENCE = 8;
const NEWS_PRESS = { word: 3, scene: 2 };
/** Words that say nothing about which news it is. */
const NEWS_FILLER = new Set(["which", "their", "there", "would", "about", "after", "before", "where", "while", "these", "those",
  "being", "every", "other", "still", "words", "within", "through", "against", "already", "people"]);
/** The first five letters of each longer word: enough that "healing" meets "healed", "Kingslayer's" meets "Kingslayer". */
const stems = (text: string) => new Set(String(text).toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/)
  .filter((w) => w.length >= 5 && !NEWS_FILLER.has(w)).map((w) => w.slice(0, 5)));

/** The same event, told twice: most of the rarer words of the shorter telling are in the other. */
function sameNews(a: string, b: string) {
  const x = stems(a), y = stems(b);
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared >= Math.max(3, Math.ceil(Math.min(x.size, y.size) * 0.6));
}

/**
 * After a reply: the news that was due — did the story bring it in? Told by the reply carrying enough of its words,
 * by their stems, so a narrator who tells it in its own words is counted. If so it has arrived, by this reply — and
 * should the reply be swiped away, it is back on the road (see forgetSteward). If not, it is offered again, pressed
 * after a few replies, and let go only after NEWS_PATIENCE: word is told to wait for a natural moment, and was let go
 * after four replies of waiting for one.
 */
/** Where the player's character is, as the tracker last had it: "" when it has no word. */
function playerPlace(chatId: string, entries: ChronicleEntry[]): string {
  const chat = db.query("SELECT persona_id FROM chats WHERE id = ?").get(chatId) as any;
  const player = chat ? whoAmI(chat.persona_id)?.name ?? "" : "";
  return String((statusOf(entries)[player] as any)?.location?.title ?? "");
}

/**
 * Whether the story text already shows this happening: most of its rarer words are in the scene. Most, not half: read
 * against the author's own chat, half had one offstage line in eighteen "already shown" in scenes from forty messages
 * before it happened — a surgeon dressing Jaime's stump, every morning in those words — and was dropped unseen; at
 * three in five, one in fifty, and as many of the lines the scene really did show are still caught.
 */
function shownIn(told: string, story: string): boolean {
  const said = stems(storyOnly(story));
  const keys = [...stems(told)];
  const hits = keys.filter((k) => said.has(k)).length;
  return keys.length > 0 && hits >= Math.max(3, Math.ceil(keys.length * 0.6));
}

/** Whether a reply brought this news in: enough of its rarer words, in the reply's story, not its asides. */
function broughtIn(told: string, reply: string): boolean {
  const said = stems(storyOnly(reply));
  const keys = [...stems(told)];
  const hits = keys.filter((k) => said.has(k)).length;
  return keys.length > 0 && hits >= Math.min(3, Math.max(2, Math.ceil(keys.length / 4)));
}

/**
 * News a reply settled — brought in, or let go by — read again from its words as edited (see editedNews): written
 * out, it is on the road again; written in, it has arrived. Before, any edit sent arrived news back out, and a typo
 * fixed in the reply that brought the riders in had them brought in a second time. Only the news it settled, not
 * whatever is due now: an old reply edited is not a new chance for word it was never offered.
 */
function newsSettledBy(messageId: string): { id: string; brought: boolean }[] {
  return (db.query("SELECT id, data FROM chronicle WHERE kind = 'news' AND undone_at IS NULL AND data LIKE ?").all(`%${messageId}%`) as any[])
    .map((n) => ({ id: n.id, d: dataOf(n) }))
    .filter(({ d }) => (d.by === messageId && d.state === "arrived") || (Array.isArray(d.tried) && d.tried.map(String).includes(messageId)))
    .map(({ id, d }) => ({ id, brought: d.by === messageId && d.state === "arrived" }));
}

function editedNews(messageId: string, settled: { id: string; brought: boolean }[], reply: string) {
  for (const { id, brought } of settled) {
    const n = db.query("SELECT id, title, data FROM chronicle WHERE id = ?").get(id) as any;
    if (!n) continue;
    const d = dataOf(n);
    const now_ = broughtIn(n.title, reply);
    // Brought in by the new words, whatever the old did.
    if (now_ && !brought) db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify({ ...d, state: "arrived", by: messageId }), id);
    // Written out: it has not arrived after all, and is on the road again with its patience whole.
    else if (!now_ && brought) db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify({ ...d, state: "travelling", tries: 0, tried: [], by: "" }), id);
  }
}

function settleNews(chatId: string, reply: string, by = "", started = Infinity) {
  const entries = chronicleOf(chatId);
  // Only what this reply was handed: news still waiting on the author is not counted as a chance let go by.
  const news = offeredNews(entries, clockOf(calendarOf(chatId), entries).day, chatId, started);
  if (!news) return;
  const d = dataOf(news);
  const arrived = broughtIn(news.title, reply);
  // A try is a turn of the story that let it go by — counted once for each message, however many times that
  // message is swiped: ten takes of one reply are one chance missed, not ten, and a take swiped away gives its
  // chance back (see forgetSteward). Before, eight swipes of a single reply could lose news nobody had seen.
  // News from before this was kept has only its count: carried over, so nothing already pressing is let off.
  const tried: string[] = Array.isArray(d.tried) ? d.tried.map(String) : Array.from({ length: Number(d.tries) || 0 }, (_, i) => `earlier-${i}`);
  const turn = by || uid();
  const nowTried = arrived || tried.includes(turn) ? tried : [...tried, turn].slice(-NEWS_PATIENCE * 2);
  const tries = Math.max(nowTried.length, arrived ? Number(d.tries ?? 0) : 0);
  const state = arrived ? "arrived" : tries >= NEWS_PATIENCE ? "lost" : "travelling";
  db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify({ ...d, tries, tried: nowTried, state, ...(arrived ? { by } : {}) }), news.id);
  // Brought in, it is brought in once: the same event queued again — a plotter keeping at one scheme day after
  // day — has been played too, and is not played over.
  if (arrived) {
    // What was only true while it was on its way stops being said to be (I-W26): "a letter is on its way to her" is
    // over once she has it. Kept in the ledger, marked; a fact of what was done — an arrest, a decree — stands.
    for (const f of liveEntries(entries).filter((e) => e.kind === "consequence" && dataOf(e).via === news.id && !dataOf(e).retired && factInTransit(e.title))) {
      db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify({ ...dataOf(f), retired: news.id }), f.id);
    }
    for (const twin of liveEntries(entries).filter((e) => e.kind === "news" && e.id !== news.id && dataOf(e).state === "travelling" && sameNews(e.title, news.title))) {
      db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify({ ...dataOf(twin), state: "arrived", by, twin: news.id }), twin.id);
    }
  }
}

/** Whether a fact is only something on its way: a letter en route, riders sent, word being carried. */
export function factInTransit(fact: string): boolean {
  return /\b(?:on (?:its|their|his|her) way|en route|in transit|being (?:carried|brought|sent)|(?:has|have) been (?:sent|dispatched)|(?:is|are) (?:riding|travell?ing|sailing|heading|bound) (?:for|to|toward|towards)|(?:sets?|set) out (?:for|to|toward|towards)|(?:is|are) coming)\b/i.test(fact);
}

/** The ledger: goals, what people did, what reached the narrator. For the author, who sees it only when they unseal it. */
api.get("/chats/:id/offstage", (c) => {
  const chatId = c.req.param("id");
  try { archiveGoals(chatId); } catch {}
  const entries = chronicleOf(chatId);
  const live = liveEntries(entries);
  const cal = calendarOf(chatId);
  const when = (e: ChronicleEntry) => (e.day !== null ? formatDate(cal, { day: e.day, minute: e.minute ?? 0 }) : "");
  return c.json({
    goals: agendasOf(entries).map(({ id, who, goal, why, status, source, ended, how }) => ({ id, who, goal, why, status, source, how,
      // Days left before a finished goal is put away, so the ledger can say so.
      leaves: ended !== null && getSettings().goal_archive !== "0" ? Math.max(0, GOAL_KEEP_DAYS - (clockOf(cal, entries).day - ended)) : null })),
    actions: live.filter((e) => e.kind === "offstage").reverse().slice(0, 60)
      .map((e) => ({ id: e.id, who: e.subject, what: e.title, why: e.body, when: when(e), ...dataOf(e) })),
    told: {
      facts: live.filter((e) => e.kind === "consequence").reverse().slice(0, 20).map((e) => ({ id: e.id, text: e.title, when: when(e), ...(dataOf(e).retired ? { overtaken: true } : {}) })),
      hooks: live.filter((e) => e.kind === "hook").reverse().slice(0, 20).map((e) => ({ id: e.id, text: e.title, when: when(e) })),
    },
    discretion: discretions(entries, db.query("SELECT * FROM chats WHERE id = ?").get(chatId)),
    // Why the world may be standing still: the Offstage's last failure here, if the last run had one.
    problem: offstageProblems.get(chatId) ?? (() => {
      const last = db.query("SELECT problem FROM offstage_runs WHERE chat_id = ? ORDER BY created_at DESC LIMIT 1").get(chatId) as any;
      return last?.problem ?? "";
    })(),
    // Word on its way to the player's character, and what became of it.
    news: live.filter((e) => e.kind === "news").reverse().slice(0, 20).map((e) => ({ id: e.id, from: e.subject, told: e.title, how: e.body,
      state: dataOf(e).state, garbled: !!dataOf(e).garbled, touches: !!dataOf(e).touches, mode: dataOf(e).mode === "scene" ? "scene" : "word",
      of: dataOf(e).of ?? null, ripple: !!dataOf(e).ripple, accepted: !!dataOf(e).first,
      resting: Number(dataOf(e).rest_until ?? 0) > repliesIn(chatId),
      in: Math.max(0, Number(dataOf(e).due ?? 0) - clockOf(cal, entries).day), when: when(e) })),
    // Its last runs, kept across restarts: what came of each, or why nothing did.
    runs: (db.query("SELECT kind, note, acted, goals, problem, created_at, tokens, read_tokens FROM offstage_runs WHERE chat_id = ? ORDER BY created_at DESC LIMIT 8").all(chatId) as any[]),
    // When it will next move by itself: a new day in the story, or this many more messages in this one.
    waiting: (() => {
      const ch = db.query("SELECT offstage_day FROM chats WHERE id = ?").get(chatId) as any;
      return { watching: (ch?.offstage_day ?? -1) >= 0, messages: messagesUntilMidday(chatId) };
    })(),
    // Who knows what: every version, where it came from, and whether it is still going around.
    whispers: (() => { const j = juiceMap(entries); const cal = calendarOf(chatId), today = clockOf(cal, entries).day;
      const on = (d?: number) => (typeof d === "number" ? formatDate(cal, { day: d, minute: 0 }) : undefined);
      return knowingsOf(entries).reverse().slice(0, 80).map((k) => ({ ...k, name: holderName(k), role: isRole(k.holder), juice: j.get(k.of),
        ...(typeof k.arrives === "number" ? { sentOn: on(k.sent), arrivesOn: on(k.arrives), onWay: inTransit(k, today) } : {}) })); })(),
    // Rumours planted by the player (D-0045): where each really began, for the player's eyes only, and whether it can
    // still be taken back (nobody has passed it on yet).
    planted: (() => { const ks = knowingsOf(entries); return liveEntries(entries).filter((e) => e.kind === "rumour").map((e) => { const d = dataOf(e);
      return { of: e.id, claim: e.title, origin: String(d.origin ?? ""), claimed: String(d.claimed ?? ""), to: String(d.to ?? ""), at: String(d.at ?? ""),
        holders: ks.filter((k) => k.of === e.id).length }; }); })(),
    // Rumours that, by the rules as they are now, could never have been told: what the tidy button would clear.
    untold: untold(entries).length,
    // What the people in the scene made of what happened there, newest first.
    takes: live.filter((e) => e.kind === "take" && e.subject && e.title).reverse().slice(0, 30).map((e) => ({ who: e.subject, take: e.title, when: when(e) })),
    // Names the world treats as no one (src/persons.ts), and whether that was the author's word or Hearth's reading.
    notPeople: [...nonPeople(entries, statusOf(entries))].map((who) => ({ who,
      byYou: liveEntries(entries).some((e) => e.kind === "trait" && e.subject === who && e.object === NOT_A_PERSON) })),
    // Matters moving out of sight, and what was done offstage to the ones the story has.
    threads: threadsOf(entries, { hidden: true }).filter((t) => t.hidden || t.notes.some((n) => n.private))
      .map((t) => ({ key: t.key, title: t.title, open: t.open, hidden: t.hidden, notes: t.notes.filter((n) => n.private).map((n) => ({ ...n, when: n.day === null ? "" : formatDate(cal, { day: n.day, minute: 0 }) })) })),
    people: [...new Set([...peopleOfChat(chatId), ...agendasOf(entries).map((g) => g.who)])].filter(Boolean),
    // For planting a rumour (D-0045): whom her own character is, and where the scene is.
    player: (() => { const ch = db.query("SELECT persona_id, location FROM chats WHERE id = ?").get(chatId) as any; return whoAmI(ch?.persona_id)?.name ?? ""; })(),
    place: String((db.query("SELECT location FROM chats WHERE id = ?").get(chatId) as any)?.location ?? ""),
    // The recap it reads as how things stand now.
    recap: (() => {
      const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
      const r = chat ? latestRecap(chat) : null;
      return r ? { name: r.comment || "Recap", at: recencyOf(r), text: r.content.replace(/\s+/g, " ").slice(0, 400) } : null;
    })(),
  });
});

/** People who could be given a goal: the chat's own cast first, then everyone the story's records name. */
function peopleOfChat(chatId: string): string[] {
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return [];
  const player = whoAmI(chat.persona_id)?.name ?? "";
  const entries = chronicleOf(chatId);
  const named = [...Object.keys(statusOf(entries)), ...bondsOf(entries).flatMap((b) => [b.from, b.to])];
  const outside = outsideTheWorld(chat, getSettings());
  const nobody = nonPeople(entries, statusOf(entries));
  return [...new Set([...peopleOf(chat).map((p: any) => p.name), ...named])].filter((n) => n && n !== player && !outside.has(n) && !nobody.has(n));
}

api.post("/chats/:id/offstage/goal", async (c) => {
  const chatId = c.req.param("id");
  const b = await c.req.json().catch(() => ({}));
  const who = String(b.who ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  const goal = String(b.goal ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!who || !goal) return c.json({ error: "A goal needs someone, and what they want." }, 400);
  const at = clockOf(calendarOf(chatId), chronicleOf(chatId));
  copyChronicle([normaliseChronicleEntry({ id: uid(), kind: "agenda", subject: who, title: goal, body: String(b.why ?? "").slice(0, 300),
    visibility: "private", source: "user", day: at.day, minute: at.minute, created_at: now() })], chatId);
  return c.json({ ok: true });
});

/**
 * How careful someone is (Carefulness) and how freely they share what they know (Discretion): the author's to say
 * (D-0034). Not a secret, and not tied to any message — it is not something the story did. For this story by
 * default; `scope: "card"` sets their card's own, across stories, for someone who is a card. An empty value takes
 * this story's own back, so the card's (or none) holds. Sent without `candour`, only Carefulness changes, as before.
 */
api.post("/chats/:id/offstage/trait", async (c) => {
  const chatId = c.req.param("id");
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return c.json({ error: "No such chat." }, 404);
  const b = await c.req.json().catch(() => ({}));
  const who = String(b.who ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!who) return c.json({ error: "Who?" }, 400);
  const care = b.discretion === undefined ? undefined : b.discretion === "" ? "" : discretionOf(b.discretion);
  const cand = b.candour === undefined ? undefined : b.candour === "" ? "" : candourOf(b.candour);
  if (b.scope === "card") {
    const card = cardOfPerson(chat, who);
    if (!card) return c.json({ error: `${who} is not a card: their settings are this story's.` }, 400);
    if (care !== undefined) db.query("UPDATE characters SET carefulness = ? WHERE id = ?").run(care, card.id);
    if (cand !== undefined) db.query("UPDATE characters SET candour = ? WHERE id = ?").run(cand, card.id);
  } else {
    const t = now();
    copyChronicle([
      ...(care !== undefined ? [normaliseChronicleEntry({ id: uid(), kind: "trait", subject: who, title: care, visibility: "private", source: "user", created_at: t })] : []),
      ...(cand !== undefined ? [normaliseChronicleEntry({ id: uid(), kind: "trait", subject: who, object: CANDOUR_MARK, title: cand, visibility: "private", source: "user", created_at: t + 1 })] : []),
    ], chatId);
  }
  const entries = chronicleOf(chatId);
  return c.json({ ok: true, discretion: discretions(entries, chat), settings: settingsOf(chat, entries, who) });
});

/**
 * Everyone in this story whose settings can be set, with both, in this story and on their card (D-0034): the running
 * cast, the story's own people with no card, and the unnamed locals the story has (a washerwoman), as they are named.
 */
api.get("/chats/:id/offstage/traits", (c) => {
  const chatId = c.req.param("id");
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return c.json({ error: "No such chat." }, 404);
  const entries = chronicleOf(chatId), story = storySettings(entries);
  const player = (whoAmI(chat.persona_id)?.name ?? "").toLowerCase();
  const locals = knowingsOf(entries).filter((k) => isRole(k.holder)).map((k) => k.holder);
  const set = [...Object.keys(story.carefulness), ...Object.keys(story.candour)];
  const seen = new Set<string>();
  const people = [...peopleOfChat(chatId), ...locals, ...set].filter((n) => n && n.toLowerCase() !== player && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()));
  return c.json({ people: people.map((n) => ({ ...settingsOf(chat, entries, n, story), local: isRole(n) })) });
});

/**
 * The author's word on whether a name is someone: "not a person" sets it aside — it hears nothing, tells nothing, is
 * blamed for nothing and wants nothing — and "a person" takes that back, or overrules Hearth's own reading.
 */
api.post("/chats/:id/offstage/person", async (c) => {
  const chatId = c.req.param("id");
  if (!db.query("SELECT 1 FROM chats WHERE id = ?").get(chatId)) return c.json({ error: "No such chat." }, 404);
  const b = await c.req.json().catch(() => ({}));
  const who = String(b.who ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!who) return c.json({ error: "Who?" }, 400);
  copyChronicle([normaliseChronicleEntry({ id: uid(), kind: "trait", subject: who, object: b.person ? A_PERSON : NOT_A_PERSON, title: "",
    visibility: "private", source: "user", created_at: now() })], chatId);
  const entries = chronicleOf(chatId);
  return c.json({ ok: true, notPeople: [...nonPeople(entries, statusOf(entries))] });
});

/**
 * Someone the author knows is dead, though the record never said: died before the story began, or off the page. Set
 * down as a death — and so out of the world, the way every death is: no goals, no turns, no rumours, no blame.
 */
api.post("/chats/:id/offstage/dead", async (c) => {
  const chatId = c.req.param("id");
  if (!db.query("SELECT 1 FROM chats WHERE id = ?").get(chatId)) return c.json({ error: "No such chat." }, 404);
  const b = await c.req.json().catch(() => ({}));
  const who = String(b.who ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!who) return c.json({ error: "Who?" }, 400);
  const at = clockOf(calendarOf(chatId), chronicleOf(chatId));
  copyChronicle([normaliseChronicleEntry({ id: uid(), kind: "status", subject: who, field: "physical", title: "dead", source: "user",
    evidence: "Set down by the author: dead.", day: at.day, minute: at.minute, created_at: now(), data: { death: true } })], chatId);
  endGoalsOf(chatId, [who]);
  return c.json({ ok: true });
});

api.post("/chats/:id/offstage/goal/:goal", async (c) => {
  const chatId = c.req.param("id");
  const b = await c.req.json().catch(() => ({}));
  const status = ["active", "abandoned", "achieved"].includes(b.status) ? b.status : "abandoned";
  const entries = chronicleOf(chatId);
  if (!agendasOf(entries).some((g) => g.id === c.req.param("goal"))) return c.json({ error: "No such goal." }, 404);
  // Dated in the story, so a finished goal is put away when it is a few days old, not never.
  const at = clockOf(calendarOf(chatId), entries);
  copyChronicle([normaliseChronicleEntry({ id: uid(), kind: "agenda", title: "", visibility: "private", source: "user",
    day: at.day, minute: at.minute, created_at: now(), data: { of: c.req.param("goal"), status, how: String(b.how ?? "").slice(0, 240) } })], chatId);
  return c.json({ ok: true });
});

/**
 * What has come to pass offstage since a moment: goals achieved by what someone did — not those the author
 * marked done, which they know of already. For the little notices under the cast bar. The author's only, like
 * the ledger: a guest cannot reach it.
 */
api.get("/chats/:id/offstage/news", (c) => {
  const chatId = c.req.param("id");
  const since = Number(c.req.query("since")) || 0;
  const entries = chronicleOf(chatId);
  const goals = new Map(agendasOf(entries).map((g) => [g.id, g]));
  const news = liveEntries(entries).filter((e) => e.kind === "agenda" && e.created_at > since && e.source !== "user" && dataOf(e).status === "achieved")
    .map((e) => { const g = goals.get(String(dataOf(e).of)); return g ? { id: e.id, at: e.created_at, who: g.who, goal: g.goal, how: String(dataOf(e).how ?? "") } : null; })
    .filter(Boolean).slice(-5);
  return c.json({ news, now: now() });
});

/** The author's hand on what is coming: bring it in on the next reply, or let it go. */
api.post("/chats/:id/offstage/news/:news", async (c) => {
  const chatId = c.req.param("id");
  const b = await c.req.json().catch(() => ({}));
  const entries = chronicleOf(chatId);
  const e = liveEntries(entries).find((x) => x.id === c.req.param("news") && x.kind === "news");
  if (!e) return c.json({ error: "No such thing on its way." }, 404);
  const d = dataOf(e);
  const day = clockOf(calendarOf(chatId), entries).day;
  const fresh = { ignored: [], rest_until: undefined };
  const next = b.action === "now" ? { ...d, ...fresh, state: "travelling", due: day, tries: 0, tried: [], first: true, accepted_at: now() }
    : b.action === "skip" ? { ...d, state: "skipped" }
    // Not yet: a day of the story's time, then it is asked about again, its patience whole.
    : b.action === "later" ? { ...d, ...fresh, state: "travelling", due: day + 1, tries: 0, tried: [], first: false, accepted_at: undefined }
    : null;
  if (!next) return c.json({ error: "Now, later or skip?" }, 400);
  db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify(next), e.id);
  return c.json({ ok: true });
});

/** A goal gone: never wanted, or no longer wanted on the page. It and every change to it, out of the ledger. */
api.delete("/chats/:id/offstage/goal/:goal", (c) => {
  const chatId = c.req.param("id"), goal = c.req.param("goal");
  const hit = db.query("UPDATE chronicle SET undone_at = ? WHERE chat_id = ? AND kind = 'agenda' AND undone_at IS NULL AND (id = ? OR json_extract(CASE WHEN json_valid(data) THEN data ELSE '{}' END, '$.of') = ?)")
    .run(now(), chatId, goal, goal);
  return hit.changes ? c.json({ ok: true }) : c.json({ error: "No such goal." }, 404);
});

/** Every goal that has ended — achieved, given up, ended by a death — out of the ledger at once. */
api.post("/chats/:id/offstage/goals/clear", (c) => {
  const chatId = c.req.param("id");
  const entries = chronicleOf(chatId);
  const ended = new Set(agendasOf(entries).filter((g) => g.status !== "active").map((g) => g.id));
  const gone = liveEntries(entries).filter((e) => e.kind === "agenda" && (ended.has(e.id) || ended.has(String(dataOf(e).of ?? ""))));
  const t = now();
  const undo = db.query("UPDATE chronicle SET undone_at = ? WHERE id = ?");
  db.transaction(() => { for (const e of gone) undo.run(t, e.id); })();
  return c.json({ cleared: ended.size });
});

/**
 * Rumours that could not have travelled, by the rules as they now stand: told across the realm by someone who would
 * not write, or to someone the teller had no reason to tell — and everything passed on from those. Before, anyone who
 * had shared a room was a listener, and Tywin Lannister heard the kitchen talk from Ser Arys.
 */
function untold(entries: ChronicleEntry[]): ChronicleEntry[] {
  const status = statusOf(entries);
  const where = (who: string) => String((status[who] as any)?.location?.title ?? "");
  const score = new Map(bondsOf(entries).map((b) => [`${b.from}\u0000${b.to}`, b.score]));
  const factions = factionsOf(entries).map((f) => f.members);
  const o = { closeness: (a: string, b: string) => score.get(`${a}\u0000${b}`) ?? 50, confides: confidants(entries),
    together: (a: string, b: string) => factions.some((m) => m.includes(a) && m.includes(b)) };
  const told = liveEntries(entries).filter((e) => e.kind === "knows" && e.subject && dataOf(e).source === "told");
  const bad = new Set<string>();
  const held = (who: string, of: string) => `${who}\u0000${of}`;
  const gone = new Set<string>();
  const home = homeFinder(entries);
  // Where a role held it: the place on its own knowing of the thing (servants are the household where they heard it).
  const roleAt = (who: string, of: string) => String(dataOf(liveEntries(entries).find((x) => x.kind === "knows" && x.subject === who && dataOf(x).of === of) ?? ({} as any)).at ?? "");
  for (const e of told) {
    const d = dataOf(e);
    const from = String(d.from ?? ""), to = e.subject!, of = String(d.of ?? "");
    if (!from) continue;
    let ok: boolean;
    if (d.arrives !== undefined) ok = listenerWeight(from, to, o, true) > 0; // a letter: sent under the route rule
    else {
      // In person (I-W27): both known to be in one place. Unknown is not near — the washerwoman at the Red Keep and a
      // lord the record places nowhere. A telling between the named with no place for one of them may still have been a
      // letter before letters were recorded: allowed only where one could have been sent, to a place or a home.
      const fromAt = isRole(from) ? roleAt(from, of) : where(from);
      const toAt = isRole(to) ? fromAt : where(to);
      const together = !!fromAt && !!toAt && samePlace(fromAt, toAt);
      const named = !isRole(from) && !isRole(to);
      ok = together ? (!named || listenerWeight(from, to, o, false) > 0)
        : named && !!(toAt || home(to)) && listenerWeight(from, to, o, true) > 0;
      // Records from before places counted at all — no place for anyone involved: judged as before.
      if (!together && !fromAt && !toAt && !(isRole(to) && roleAt(to, of))) ok = !named || listenerWeight(from, to, o, false) > 0;
    }
    if (!ok || gone.has(held(from, of))) { bad.add(e.id); gone.add(held(to, of)); }
  }
  return told.filter((e) => bad.has(e.id));
}

/**
 * Plant a rumour (D-0045): one knowing, in the gossip that is already there — whom it is told to, where if they are
 * nobody named, and whom it is said to come from. Where it really began is kept apart, on a hidden origin entry the
 * knowing points at: the player and the ledger see it; nobody in the story does, and nothing reads it as fact.
 */
api.post("/chats/:id/offstage/whispers/plant", async (c) => {
  const chatId = c.req.param("id");
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return c.json({ error: "No such chat." }, 404);
  const b = await c.req.json().catch(() => ({})) as any;
  const claim = String(b.claim ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
  const to = String(b.to ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const player = whoAmI(chat.persona_id)?.name ?? "";
  if (claim.length < 8) return c.json({ error: "Say what the rumour claims." }, 400);
  if (!to) return c.json({ error: "Say whom it is told to: someone, or someone at a place." }, 400);
  if (to === player) return c.json({ error: "Your own character already knows what you plant." }, 400);
  const s = getSettings();
  const g = gossipOf(s.gossip_level);
  if (g === "off") return c.json({ error: "Whispers & Rumours is off in Story World settings." }, 400);
  const entries = chronicleOf(chatId);
  const dead = deadIn(entries);
  const role = isRole(to);
  const cast = peopleOfChat(chatId).filter((p) => !dead.has(p));
  const named = role ? to : cast.find((p) => p.toLowerCase() === to.toLowerCase());
  if (!named) return c.json({ error: `${to} is not in this story's cast. Tell it to someone in it, or to someone at a place (a maid, a stable boy).` }, 400);
  // An unnamed recipient is one of that place's own people: where they heard it is where they are.
  const at = role ? String(b.at ?? "").replace(/\s+/g, " ").trim().slice(0, 120) || String(chat.location ?? "").trim() : "";
  if (role && !at) return c.json({ error: "Say where they are: the story has no place for the scene yet." }, 400);
  const mine = !!b.mine && !!player;
  // Whom it is said to come from: only a claim. If the player's character tells it themself, it comes from them.
  const claimed = String(b.from ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || (mine ? player : "");
  const day = clockOf(calendarOf(chatId), entries).day;
  const origin = uid();
  const t = now();
  const bonds = new Map(bondsOf(entries).map((x) => [`${x.from}\u0000${x.to}`, x.score]));
  const seed = knowingEntry({ holder: named, version: claim, of: origin, source: "told", from: claimed, distortion: 0, blames: "",
    spreads: willSpread(named, [], g, { rng: Math.random, closeness: (f, to) => bonds.get(`${f}\u0000${to}`) ?? 50, candour: candours(chat, entries) }),
    day, by: [], ...(at ? { at } : {}) }, { message_id: null, day, minute: null, source: "user", visibility: "private" }, t + 1);
  copyChronicle([normaliseChronicleEntry({ id: origin, kind: "rumour", title: claim, source: "user", visibility: "private", day, created_at: t,
    data: { planted: true, origin: mine ? player : "", claimed, to: named, ...(at ? { at } : {}) } }), seed], chatId);
  return c.json({ ok: true, of: origin, holder: named, spreads: !!dataOf(seed).spreads });
});

/** Take back a planted rumour before it has gone anywhere (D-0045). Once told on, it is the world's. */
api.post("/chats/:id/offstage/whispers/plant/:of/withdraw", (c) => {
  const chatId = c.req.param("id"), of = c.req.param("of");
  const entries = chronicleOf(chatId);
  const origin = liveEntries(entries).find((e) => e.id === of && e.kind === "rumour");
  if (!origin) return c.json({ error: "No such planted rumour." }, 404);
  const holders = knowingsOf(entries).filter((k) => k.of === of);
  if (holders.length > 1) return c.json({ error: "It has already been passed on: it is the world's now." }, 409);
  db.query("UPDATE chronicle SET undone_at = ? WHERE chat_id = ? AND (id = ? OR (kind = 'knows' AND data LIKE ?)) AND undone_at IS NULL").run(now(), chatId, of, `%"of":"${of}"%`);
  return c.json({ ok: true });
});

api.post("/chats/:id/offstage/whispers/tidy", (c) => {
  const gone = untold(chronicleOf(c.req.param("id")));
  const t = now();
  const undo = db.query("UPDATE chronicle SET undone_at = ? WHERE id = ?");
  db.transaction(() => { for (const e of gone) undo.run(t, e.id); })();
  return c.json({ cleared: gone.length });
});

/** A day offstage, now: for trying it, and for when the story wants the world to move. */
api.post("/chats/:id/offstage/run", async (c) => c.json(await offstageRun(c.req.param("id"), { manual: true })));

/** Stir the world by hand: what just happened, in the player's words or the Steward's latest, gives people new wants. */
api.post("/chats/:id/offstage/stir", async (c) => {
  const chatId = c.req.param("id");
  const b = await c.req.json().catch(() => ({}));
  const said = String(b?.what ?? "").trim().slice(0, 600);
  const lately = liveEntries(chronicleOf(chatId)).filter((e) => e.kind === "event").slice(-6).map((e) => e.title);
  const news = said ? [said] : lately.length ? lately : ["Nothing in particular: read where the story is now."];
  return c.json(await offstageStir(chatId, news, "manual stir"));
});

// ---- the Steward -----------------------------------------------------------
//
// The background model that keeps the chronicle. See src/steward.ts for why
// nothing it says is believed until it has been checked against the story.

/** The Steward's own connection, falling back to the story's for anything left empty. */
function stewardConnection(s: Record<string, string>) {
  const provider = s.steward_provider || s.provider;
  return { ...connectionFrom(s, provider), model: s.steward_model || modelFor(s, provider) };
}

/**
 * The Living World at the table works as it does in a story, with three differences. How hard the world is on
 * the players is the table's difficulty, not a second dial. A threat is never held back to ask about: at the
 * table the dice and the sheet decide, and a threat is a fight waiting to happen. And the narrator (the
 * Gamekeeper, or whoever founds a table chat) and the people at the table are not the world's to move: one
 * tells the story, the others play it.
 */
export function worldProtection(s: any): ReturnType<typeof protectionOf> {
  if (s.mode !== "tabletop") return protectionOf(s.offstage_protection);
  return ({ hearthlight: "sheltered", faircount: "fair", hardwinter: "grim" } as Record<string, ReturnType<typeof protectionOf>>)[s.tabletop_difficulty] ?? "fair";
}
export function threatsAsk(s: any): boolean {
  return s.mode !== "tabletop" && s.offstage_threat_ask === "1";
}
/**
 * Who the world is not to move. Everyone sitting at the chat's table, in any mode: a guest is a person playing,
 * whose turns, thoughts and plans are theirs — in a story with friends at the table, the Steward noting where Dan
 * stood made him one of the cast, and the Offstage was free to decide his day, give him a private take on the scene
 * and aims of his own, and pass him rumours. At the table (tabletop), the narrator too; in a story the founding
 * character is the story's own, and stays in it.
 */
function outsideTheWorld(chat: any, s: any): Set<string> {
  const out = new Set<string>();
  if (!chat) return out;
  if (s.mode === "tabletop") {
    const founder = db.query("SELECT name FROM characters WHERE id = ?").get(chat.character_id) as any;
    if (founder?.name) out.add(founder.name);
    out.add(STARTER.name);
  }
  for (const p of db.query("SELECT p.name, p.persona_id FROM players p JOIN shares sh ON sh.id = p.share_id WHERE sh.chat_id = ?").all(chat.id) as any[]) {
    if (p.name) out.add(p.name);
    const per = p.persona_id ? db.query("SELECT name FROM personas WHERE id = ?").get(p.persona_id) as any : null;
    if (per?.name) out.add(per.name);
  }
  return out;
}

/** Who the Steward may refer to, by number: the room, the people met on the way, and the player. */
function peopleOf(chat: any): Person[] {
  // A muted member is away from the scene: named, so events can mention them,
  // but not tracked, since nothing about them is being shown.
  const out: Person[] = membersOf(chat).map((m: any) => ({ name: m.name, present: !m.muted }));
  if (!out.length) {
    const founder = db.query("SELECT name FROM characters WHERE id = ?").get(chat.character_id) as any;
    if (founder?.name) out.push({ name: founder.name, present: true });
  }
  for (const n of db.query("SELECT name, seen FROM npcs WHERE chat_id = ? AND deleted_at IS NULL AND parked = 0 ORDER BY created_at").all(chat.id) as any[]) {
    out.push({ name: n.name, note: n.seen ? "met in the story" : "known of, not yet met", present: true });
  }
  const me = whoAmI(chat.persona_id);
  if (me?.name) out.push({ name: me.name, note: "the player", present: true });
  const seen = new Set<string>();
  return out.filter((p) => p.name && !seen.has(p.name.toLowerCase()) && seen.add(p.name.toLowerCase()));
}

/**
 * Branches made before a branch kept its Steward's place: theirs was 0, so every message copied from the
 * parent read as unread — a whole chat "since the Steward last read", to be read and paid for again. Put back
 * to where the parent's Steward had got to, never past the fork (the last message older than the branch).
 * Run at every start, where the library is surely open; once a branch has a place, it is left alone.
 */
/**
 * Branches made before their ledgers were copied with their links kept: an entry that points at another by id —
 * the end of a goal, a rumour of a clue, news of a plot — still points at the one in the chat it was copied from,
 * which this chat does not have. So the goal's end is there and the goal is wanted all over again. The copy kept
 * everything else about the entry it pointed at, so it is found again by that — what it is, its title, whose, and
 * when — and pointed at. Only a link that leads nowhere in its own chat is touched; one that cannot be matched is
 * left as it was. Safe to run every start: once mended there is nothing left for it to do.
 */
export function repairBranchLinks() {
  try {
    const rows = db.query(`SELECT id, chat_id, data FROM chronicle WHERE data LIKE '%"of":"%'`).all() as any[];
    const here = db.query("SELECT 1 FROM chronicle WHERE id = ? AND chat_id = ?");
    const source = db.query("SELECT kind, title, subject, created_at FROM chronicle WHERE id = ?");
    const twin = db.query("SELECT id FROM chronicle WHERE chat_id = ? AND kind = ? AND title IS ? AND subject IS ? AND created_at = ? LIMIT 1");
    const mend = db.query("UPDATE chronicle SET data = ? WHERE id = ?");
    let mended = 0;
    db.transaction(() => {
      for (const r of rows) {
        let d: any;
        try { d = JSON.parse(r.data); } catch { continue; }
        if (!d || typeof d.of !== "string" || here.get(d.of, r.chat_id)) continue;
        const was = source.get(d.of) as any;
        if (!was) continue;
        const now_ = twin.get(r.chat_id, was.kind, was.title, was.subject, was.created_at) as any;
        if (!now_) continue;
        mend.run(JSON.stringify({ ...d, of: now_.id }), r.id);
        mended++;
      }
    })();
    if (mended) console.log(`[startup] mended ${mended} links in branched chats' ledgers`);
  } catch (e) { console.error("[startup] could not mend branches' ledger links:", e); }
}

function repairBranchReading() {
  try {
    const stale = db.query(`SELECT c.id, c.created_at, p.steward_at AS parent_at FROM chats c JOIN chats p ON p.id = c.parent_chat_id
      WHERE c.steward_at = 0 AND c.branch_note != 'Summed up and carried on' AND p.steward_at > 0`).all() as any[];
    for (const c of stale) {
      const fork = (db.query("SELECT MAX(created_at) t FROM messages WHERE chat_id = ? AND created_at <= ?").get(c.id, c.created_at) as any)?.t ?? 0;
      if (fork) db.query("UPDATE chats SET steward_at = ? WHERE id = ? AND steward_at = 0").run(Math.min(c.parent_at, fork), c.id);
    }
  } catch (e) { console.error("[startup] could not repair branches' reading place:", e); }
}

/**
 * The Steward has read something that has since changed. What it recorded
 * from those words is taken back, and its place is wound back to before
 * them, so the new words are read in their turn. Taken back, not deleted:
 * the record of what it once thought stays, counting for nothing.
 */
/**
 * Each time words already in the story are changed or taken away — a swipe, an edit, a delete — the count moves
 * on, and the message is marked with where it stood. A reading that waits on a model (the Steward, a day offstage,
 * the ripple) notes the count before it asks and, before it writes, whether any message it read has moved on
 * since. If one has, what it made of them belongs to words that are no longer there: written after the swipe
 * had already undone everything from the old take, it was the one thing the swipe could never take back.
 */
let storyChanges = 0;
const changedAt = held_(new Map<string, number>());
const storyMark = () => storyChanges;
function movedOn(ids: (string | null | undefined)[], mark: number): boolean {
  return ids.some((id) => !!id && ((changedAt.get(id) ?? 0) > mark || !db.query("SELECT 1 FROM messages WHERE id = ?").get(id)));
}

/**
 * The world as it would be had these words never been said: what forgetSteward does when a take is swiped away,
 * done to a copy for the take that is to replace it. A swipe is the same turn again, so it is written from the
 * world before the take it replaces — not after it: not from where that take left everyone, not three days on
 * because it opened "Three days later", and still handed the threat and the news that take had played.
 */
function asIfUnsaid(entries: ChronicleEntry[], id: string | null): ChronicleEntry[] {
  if (!id) return entries;
  const t = now();
  return entries.map((e) => {
    if (e.message_id === id && !e.undone_at && (e.source === "steward" || e.source === "narrator" || e.source === "offstage")) return { ...e, undone_at: t };
    if (e.kind === "threat" && e.undone_at && e.message_id !== id && dataOf(e).played_by === id) return { ...e, undone_at: null };
    if (e.kind === "news" && !e.undone_at && dataOf(e).by === id && dataOf(e).state === "arrived") {
      return { ...e, data: JSON.stringify({ ...dataOf(e), state: "travelling", tries: 0, tried: [], by: "" }) };
    }
    return e;
  });
}

/**
 * A take swiped away: what it brought — the chronicle's readings and marks, the people — is parked under its swipe
 * number rather than unmade (Q-1, R6). Rows not yet stamped belong to the take being left.
 */
function parkTake(id: string, from: number, t = now()) {
  db.query(`UPDATE chronicle SET swipe = COALESCE(swipe, ?), parked = 1, undone_at = ?
            WHERE message_id = ? AND source IN ('steward', 'narrator', 'offstage') AND undone_at IS NULL`).run(from, t, id);
  db.query(`UPDATE npcs SET swipe = COALESCE(swipe, ?), parked = 1
            WHERE message_id = ? AND source IN ('steward', 'narrator') AND parked = 0 AND deleted_at IS NULL`).run(from, id);
}

/** A take chosen again: what it had brought stands again, as it was. Returns how many rows came back. */
function unparkTake(id: string, to: number): number {
  return db.query("UPDATE chronicle SET parked = 0, undone_at = NULL WHERE message_id = ? AND parked = 1 AND swipe = ?").run(id, to).changes
    + db.query("UPDATE npcs SET parked = 0 WHERE message_id = ? AND parked = 1 AND swipe = ?").run(id, to).changes;
}

/** Whether a take has anything parked to come back to — then it needs no reading again. */
const takeParked = (id: string, at: number) =>
  !!(db.query("SELECT 1 FROM chronicle WHERE message_id = ? AND parked = 1 AND swipe = ? LIMIT 1").get(id, at)
    || db.query("SELECT 1 FROM npcs WHERE message_id = ? AND parked = 1 AND swipe = ? LIMIT 1").get(id, at));

/**
 * R7: auto-lore notes go with the takes they were written from. Swiped away, a take's notes are set aside (switched
 * off, marked why); deleted, every take of the message is gone; chosen again, they come back. Never a typo's edit.
 */
function setNotesAside(messageId: string, swipe: number | null) {
  const chat = (db.query("SELECT chat_id FROM messages WHERE id = ?").get(messageId) as any)?.chat_id;
  const bookId = chat ? notesBookOf(chat) : null;
  if (!bookId) return;
  const gone = (ref: string) => swipe === null ? ref.startsWith(`${messageId}@`) : ref === `${messageId}@${swipe}`;
  const book = db.query("SELECT entries FROM lorebooks WHERE id = ?").get(bookId) as any;
  const entries = readEntries(book);
  if (supersedeNotes(entries, gone, swipe === null ? "its message was deleted" : "its take was swiped away"))
    db.query("UPDATE lorebooks SET entries = ? WHERE id = ?").run(JSON.stringify(entries), bookId);
}

function bringNotesBack(messageId: string, swipe: number) {
  const chat = (db.query("SELECT chat_id FROM messages WHERE id = ?").get(messageId) as any)?.chat_id;
  const bookId = chat ? notesBookOf(chat) : null;
  if (!bookId) return;
  // Gone still: a note's other take that is no longer the chosen one, or whose message is no more.
  const current = new Map((db.query("SELECT id, swipe_index FROM messages WHERE chat_id = ?").all(chat) as any[]).map((m) => [m.id, Number(m.swipe_index ?? 0)]));
  const stillGone = (ref: string) => { const [id, n] = [ref.slice(0, ref.lastIndexOf("@")), Number(ref.slice(ref.lastIndexOf("@") + 1))];
    return id === messageId ? n !== swipe : !current.has(id) || current.get(id) !== n; };
  const book = db.query("SELECT entries FROM lorebooks WHERE id = ?").get(bookId) as any;
  const entries = readEntries(book);
  if (restoreNotes(entries, (ref) => ref === `${messageId}@${swipe}`, stillGone))
    db.query("UPDATE lorebooks SET entries = ? WHERE id = ?").run(JSON.stringify(entries), bookId);
}

function forgetSteward(messageIds: string[], reread = true, narrator = true, take?: { from: number }) {
  const t = now();
  // The places these words set (I-D6), before they are taken back with them: the location is settled after.
  const placed = messageIds.flatMap((id) => db.query(`SELECT * FROM chronicle WHERE message_id = ? AND kind = 'place' AND undone_at IS NULL AND source IN (${narrator ? "'steward', 'narrator'" : "'steward'"})`).all(String(id)) as any[]);
  // Only a change to the words — a swipe, a regeneration, a delete — not the Steward reading them again, nor an edit.
  if (narrator) for (const id of messageIds) setNotesAside(String(id), take && messageIds.length === 1 ? take.from : null);
  if (take && messageIds.length === 1) parkTake(String(messageIds[0]), take.from, t);
  // The Steward reading the same words again replaces its own; only a change to the words moves the story on.
  if (narrator) for (const id of messageIds) changedAt.set(String(id), ++storyChanges);
  // The narrator's own marks go with the words they were written in, as the Steward's readings do —
  // when the words change. The Steward reading the same words again replaces only its own.
  const undo = db.query(`UPDATE chronicle SET undone_at = ? WHERE message_id = ? AND source IN (${narrator ? "'steward', 'narrator', 'offstage'" : "'steward'"}) AND undone_at IS NULL`);
  const rewind = db.query("UPDATE chats SET steward_at = MIN(steward_at, ?) WHERE id = ?");
  // People are not readings: the Steward reading the same words again does not unmake someone it found in them —
  // a model that names Lord Mace on one reading and passes him over on the next has not changed the story, and he
  // would vanish with whatever the world had made of him. Only a change to the words takes back whom they brought.
  const retract = narrator ? db.query("DELETE FROM npcs WHERE message_id = ? AND source IN ('steward', 'narrator') AND parked = 0") : null;
  // A day the Offstage acted on because of these words is a day it has not acted on any more:
  // its marker goes back with them, so the day gets its turn again from whatever replaces them.
  const offstageDays = db.query("SELECT data FROM chronicle WHERE message_id = ? AND kind = 'offstage' AND (undone_at IS NULL OR (parked = 1 AND undone_at = ?))");
  const unturn = db.query("UPDATE chats SET offstage_day = MIN(offstage_day, ?) WHERE id = ? AND offstage_day >= 0");
  const chats = new Set<string>();
  db.transaction(() => {
    for (const id of messageIds) {
      const m = db.query("SELECT chat_id, created_at FROM messages WHERE id = ?").get(id) as any;
      if (!m) continue;
      if (narrator) {
        const days = (offstageDays.all(id, t) as any[]).map((r) => { try { return Number(JSON.parse(r.data || "{}").day); } catch { return NaN; } })
          .filter(Number.isFinite);
        if (days.length) unturn.run(Math.min(...days) - 1, m.chat_id);
      }
      undo.run(t, id);
      // And the people these words brought into the cast, if something automatic brought them — never anyone the
      // user wrote, edited or put away. Read again, the Steward brings back whoever is still there to be found.
      retract?.run(id);
      // News these words brought in has not arrived after all: back on the road, with its patience whole again. Only
      // when the words themselves changed — swiped, edited, removed — never when the Steward reads them again: that
      // is the same reply, and what it brought in is still brought in.
      if (narrator) for (const n of db.query("SELECT id, data FROM chronicle WHERE chat_id = ? AND kind = 'news' AND undone_at IS NULL").all(m.chat_id) as any[]) {
        const d = (() => { try { return JSON.parse(n.data || "{}"); } catch { return {}; } })();
        if (d.by === id && d.state === "arrived") db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify({ ...d, state: "travelling", tries: 0, tried: [], by: "" }), n.id);
        // And a chance these words let go by is given back — and news they let go for good is on the road again.
        else if (Array.isArray(d.tried) && d.tried.includes(id) && (d.state === "travelling" || d.state === "lost")) {
          const tried = d.tried.filter((x: string) => x !== id);
          db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify({ ...d, tried, tries: tried.length, state: "travelling" }), n.id);
        }
      }
      // So is a threat these words played: it has not come after all, and the next take is handed it again.
      if (narrator) for (const n of db.query("SELECT id, data FROM chronicle WHERE chat_id = ? AND kind = 'threat' AND undone_at IS NOT NULL AND (message_id IS NULL OR message_id != ?)").all(m.chat_id, id) as any[]) {
        const d = (() => { try { return JSON.parse(n.data || "{}"); } catch { return {}; } })();
        if (d.played_by === id) { const { played_by: _, ...rest } = d; db.query("UPDATE chronicle SET undone_at = NULL, data = ? WHERE id = ?").run(JSON.stringify(rest), n.id); }
      }
      // One these same words both sent and played goes with them, for good: nothing is left to give back.
      if (narrator) for (const n of db.query("SELECT id, data FROM chronicle WHERE kind = 'threat' AND message_id = ? AND undone_at IS NOT NULL").all(id) as any[]) {
        const d = (() => { try { return JSON.parse(n.data || "{}"); } catch { return {}; } })();
        if (d.played_by) { const { played_by: _, ...rest } = d; db.query("UPDATE chronicle SET data = ? WHERE id = ?").run(JSON.stringify(rest), n.id); }
      }
      if (reread) rewind.run(m.created_at - 1, m.chat_id);
      chats.add(m.chat_id);
    }
  })();
  for (const id of new Set(placed.map((p) => p.chat_id as string))) settlePlace(id, placed.filter((p) => p.chat_id === id));
  for (const id of chats) worldChanged(id);
}

/**
 * One reading: the Steward is shown these messages, and whatever survives
 * the checks goes into the chronicle.
 *
 * Its place moves on before it is asked, as the note-taker's does, so that a
 * Steward that keeps failing is not asked again on every turn forever. What
 * it recorded earlier from these same messages is taken back only once a new
 * answer has actually arrived — a failed call never costs a good record.
 */
/**
 * What the background models — the Steward, the Offstage, the scene finder — may spend on an answer.
 * It was 700, which a model that thinks before it answers (and on most services there is no telling
 * it not to) spends on thinking alone: the answer came back empty, every time, and was read as
 * "nothing happened". Room to think, and then to answer.
 */
const BACKGROUND_TOKENS = 4000;

/**
 * The room a background asking may give its answer: what it wants, but never more than the Context size leaves
 * once what it sends is counted — so it fits a small model without the server having to refuse it first. Never less
 * than a short answer needs.
 */
function answerRoom(want: number, sent: string): number {
  const context = Number(getSettings().context_tokens) > 0 ? Number(getSettings().context_tokens) : 0;
  if (!context) return want;
  return Math.max(512, Math.min(want, context - estimateTokens(sent) - 64));
}

/**
 * As many of these messages, oldest first, as a reading can hold within the Context size, with the room its answer
 * needs and the rest of what it is sent (its rules, the people, what is known of them). Always at least one.
 */
function thatFit<M extends { content?: string }>(rows: M[], s: Record<string, string>): M[] {
  const context = Number(s.context_tokens) > 0 ? Number(s.context_tokens) : 8000;
  const room = Math.max(1500, context - BACKGROUND_TOKENS - 2500);
  const out: M[] = [];
  let used = 0;
  for (const m of rows) {
    const cost = estimateTokens(String(m.content ?? "")) + 12;
    if (out.length && used + cost > room) break;
    out.push(m);
    used += cost;
  }
  return out;
}

/**
 * More room, once earned (I-W25): when this chat's last reading with this model ran out of room while still thinking
 * (finish "length" and no answer — its diagnostics say so), the next try has twice that room, up to STEWARD_ROOM_CAP.
 * Nothing else earns it: a reading that answered, failed the checks, or could not be reached tries again with the
 * usual room. Set-aside rows are not readings. The Context size still bounds it (answerRoom); a provider that will not
 * give so much refuses, and that refusal (no thinking-out) sends the next try back to the usual room.
 */
const STEWARD_ROOM_CAP = 8192;
type Conn = { provider: string; model: string };
const usualRoom = (conn: Conn) => thinkingRoom(conn.provider, conn.model) ?? BACKGROUND_TOKENS;
/**
 * What a provider and model have shown they need (I-W25, author's ruling): the room of a reading that succeeded on
 * more than the usual, kept per provider+model in the settings (`steward_room_learned`, JSON) so it lasts across
 * sessions and chats, never more than STEWARD_ROOM_CAP. Another model or provider has its own entry, or none.
 * Learned only from readings that happen anyway; never by asking.
 */
const roomKey = (conn: Conn) => `${conn.provider}|${conn.model}`;
function learnedRooms(): Record<string, number> {
  try { const o = JSON.parse(getSettings().steward_room_learned || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; }
}
function learnedRoom(conn: Conn): number {
  const n = Number(learnedRooms()[roomKey(conn)]);
  return Number.isFinite(n) && n > 0 ? Math.min(STEWARD_ROOM_CAP, Math.floor(n)) : 0;
}
function learnRoom(conn: Conn, room: number) {
  if (room <= usualRoom(conn) || room <= learnedRoom(conn)) return;
  setSettings({ steward_room_learned: JSON.stringify({ ...learnedRooms(), [roomKey(conn)]: Math.min(STEWARD_ROOM_CAP, room) }) });
}
/**
 * The background readers' own "ran out while thinking" (D-0041): the room of the last reading of this provider and
 * model that ran out of room while still thinking, doubled for its next reading, to STEWARD_ROOM_CAP; cleared by one that
 * answers. Kept in the settings (`room_thinking_out`), so a restart does not lose it.
 */
function thinkingOutRooms(): Record<string, number> {
  try { const o = JSON.parse(getSettings().room_thinking_out || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; }
}
function thinkingOutRoom(conn: Conn): number {
  const n = Number(thinkingOutRooms()[roomKey(conn)]);
  return Number.isFinite(n) && n > 0 ? Math.min(STEWARD_ROOM_CAP, Math.floor(n) * 2) : 0;
}
function roomRanOut(conn: Conn, room: number) {
  const all = thinkingOutRooms();
  if (!room && !(roomKey(conn) in all)) return;
  if (room) all[roomKey(conn)] = room; else delete all[roomKey(conn)];
  setSettings({ room_thinking_out: JSON.stringify(all) });
}
function roomAfterThinkingOut(chatId: string, conn: Conn): number {
  const last = db.query(`SELECT model, diagnostics FROM steward_runs WHERE chat_id = ? AND problem NOT LIKE '${SET_ASIDE}%' ORDER BY created_at DESC, rowid DESC LIMIT 1`).get(chatId) as any;
  if (!last || last.model !== conn.model) return 0;
  let d: any; try { d = JSON.parse(last.diagnostics || "{}"); } catch { return 0; }
  if (d.provider !== conn.provider) return 0;
  const ranOut = /^(length|max_tokens|max_output_tokens)$/i.test(String(d.finish ?? "")) && d.source === "thinking only" && Number(d.room) > 0;
  return ranOut ? Math.min(STEWARD_ROOM_CAP, Number(d.room) * 2) : 0;
}

function stewardRun(chat: any, rows: any[], s: Record<string, string>) {
  return metered(() => stewardRunNow(chat, rows, s));
}
async function stewardRunNow(chat: any, rows: any[], s: Record<string, string>) {
  const asOf = storyMark();
  if (!rows.length) return { kept: 0, proposed: 0, dropped: 0, problem: "" };
  const readFrom = Number((db.query("SELECT steward_at FROM chats WHERE id = ?").get(chat.id) as any)?.steward_at ?? 0);
  const upTo = rows[rows.length - 1].created_at;
  db.query("UPDATE chats SET steward_at = MAX(steward_at, ?) WHERE id = ?").run(upTo, chat.id);

  const me = whoAmI(chat.persona_id);
  const passages: Passage[] = rows.map((m, i) => ({
    id: m.id,
    who: m.role === "user" ? me?.name || "The player" : m.name || "The narrator",
    text: readAs("steward", m, rows.length - 1 - i),
  }));
  const cal = calendarOf(chat.id);
  const tracking = s.tracker_source !== "preset";
  /*
   * The world as it stood before these messages: without whatever the Steward
   * made of them last time it read them. Otherwise a second reading would find
   * its own earlier answer already "known", skip it as no change, and then
   * take the original back — and the date would count the same days twice.
   */
  const reading = new Set(rows.map((m) => m.id));
  const before = chronicleOf(chat.id).filter((e) => !(e.source === "steward" && e.message_id && reading.has(e.message_id)));
  const known = statusOf(before);
  // Who is in the scene, as the narrator is told it (see inScene): anyone of the cast last known somewhere else is
  // marked so, still trackable — they may walk in — but no longer all "here", which laid the scene at their door.
  // As things stood before the messages it reads: what they say is the Steward's to report.
  const whereNow = presenceOf(chat, before, rows[0]?.id ?? null);
  const people = peopleOf(chat).map((p) => ({
    ...p,
    elsewhere: p.present && whereNow(p.name) !== "here"
      ? String((known[p.name] as any)?.location?.title ?? "").slice(0, 80) || (p.note === "known of, not yet met" || whereNow(p.name) === "away" ? "away from this scene" : undefined)
      : undefined,
    unplaced: p.present && whereNow(p.name) === "unknown" && !String((known[p.name] as any)?.location?.title ?? "") && p.note !== "known of, not yet met",
    known: Object.fromEntries(Object.entries(known[p.name] ?? {}).map(([f, e]) => [f, e!.title])),
  }));
  // Factions it should not propose again: those that exist, and those already waiting on a person.
  const groups = [...factionsOf(before).map((f) => f.name),
    ...pending(before).filter((e) => e.kind === "faction").map((e) => e.title)];
  // Threads already open, by name, so it settles them rather than opening them again.
  const threads = threadsOf(before).filter((t) => t.open).map((t) => t.title);
  // Matters moving out of sight that the story may have brought into the open: named so that, if the
  // passage plainly shows one, it comes out under the same name — and is the same thread.
  const surfacing = threadsOf(before, { hidden: true }).filter((t) => t.hidden && t.open).slice(0, 8).map((t) => t.title);
  // The planned scene, if the chat follows a story and nobody has been asked about this one yet.
  const { book: taleBook, mark: taleMark } = taleOf(chat.id);
  const planned = taleBook && taleMark?.scene ? scenesOf(taleBook).find(({ scene }) => scene.id === taleMark.scene)?.scene : undefined;
  const askedAlready = planned && pending(before).some((e) => e.kind === "scene" && e.scene_id === planned.id);
  const scene = planned && !askedAlready
    ? { title: planned.title, ending: planned.ending.trim() || planned.purpose.trim() || "its purpose is fulfilled",
        ahead: scenesAhead(taleBook!, taleMark!).slice(0, 8) }
    : undefined;
  // Aims (D-0038): those held as the world stood before these messages — the one ledger the Offstage keeps too — and
  // who may take up a new one: the chat's own characters, wherever they are. The latest twelve, numbered.
  const player = whoAmI(chat.persona_id)?.name ?? "";
  const dead = deadIn(before);
  const aimsAsked = {
    aims: agendasOf(before).filter((g) => g.status === "active" && g.who && g.who !== player && !dead.has(g.who)).slice(-12).map((g) => ({ id: g.id, who: g.who, goal: g.goal, horizon: g.horizon })),
    aimHolders: (membersOf(chat) as any[]).map((m) => String(m.name ?? "")).filter((n) => n && n !== player && !dead.has(n)),
  };
  const conn = stewardConnection(s);
  const start = clockOf(cal, before);
  const req = stewardRequest(conn.model, people, formatDate(cal, start), passages, { tracking, factions: groups, threads, surfacing, scene, world: getSettings().mode !== "tabletop", presence: presenceAskedFor(chat, passages), narrator: narratorCardOf(chat) || undefined, ...aimsAsked });

  let said = "";
  let thought = "";
  let problem = "";
  // Why it ended, as the provider said, and how much of it was thinking (I-W25).
  let stop = "";
  let thoughtTokens = 0;
  // Its room: the author's own setting if there is one; else more for a model that always thinks (THINKING_ROOM,
  // per model); else the usual. Never more than the Context size leaves (answerRoom).
  const room = answerRoom(Number(s.steward_max_tokens) > 0 ? Math.floor(Number(s.steward_max_tokens))
      : Math.max(usualRoom(conn), learnedRoom(conn), roomAfterThinkingOut(chat.id, conn)),
    JSON.stringify((req as any).messages ?? "") + String((req as any).system ?? ""));
  try {
    for await (const chunk of generate({
      ...conn,
      ...req,
      // Low and short: it reports, it does not write. No reasoning asked for;
      // what a model thinks anyway arrives as reasoning, or is cut out of the
      // text by steward.ts.
      sampling: { temperature: 0.1, maxTokens: room, topP: 1, minP: 0,
                  repetitionPenalty: 1, frequencyPenalty: 0, presencePenalty: 0,
                  stream: false, reasoningEffort: "off" },
    })) {
      if (chunk.kind === "text") said += chunk.text;
      else if (chunk.kind === "reasoning") thought += chunk.text;
      else if (chunk.kind === "stop") stop = chunk.reason;
      else if (chunk.kind === "usage") thoughtTokens += chunk.thought ?? 0;
      if (said.length > 8000) break;
    }
  } catch (e: any) {
    // Set aside for a story reply: not a failed reading. Its place is put back, so these messages are read next
    // time, and nothing is recorded that would make it wait before trying again.
    if (e instanceof YieldedToReply) {
      db.query("UPDATE chats SET steward_at = ? WHERE id = ? AND steward_at = ?").run(readFrom, chat.id, upTo);
      return { kept: 0, proposed: 0, dropped: 0, problem: "", yielded: true };
    }
    problem = e?.message || "The Steward could not be reached.";
  }
  // Where its text came from, and whether it finished (I-W25). Unfinished thinking is never the Story World's: a
  // reading cut off while it thought has no answer, whatever its drafts say. Its thinking stands for the answer only
  // when the reading finished and the thinking ends in whole lines of the answer's form (completedAnswer) — some
  // services hand a thinking model's answer back that way. Cut off mid-answer, its last line may be half a line.
  const cut = /^(length|max_tokens|max_output_tokens)$/i.test(stop);
  const finished = !!stop && !cut;
  let source = "";
  if (!problem) {
    if (said.trim()) {
      source = "answer";
      if (cut) said = said.replace(/\n?[^\n]*\s*$/, "");
    } else if (thought.trim()) {
      const tail = finished ? completedAnswer(thought) : "";
      if (tail) { said = tail; source = "the final lines of its thinking"; }
      else {
        source = "thinking only";
        problem = cut ? `Its model ran out of room while thinking (${thoughtTokens || "all"} of ${room} tokens) and wrote no answer.`
          : "Its model only thought, and wrote no answer.";
      }
    } else problem = cut ? `Its model ran out of room (${room} tokens) before writing anything.` : "Its model sent back an empty answer.";
  }

  const askDays = Number(s.steward_ask_days);
  const limits = {
    askAboveMinutes: s.steward_ask_days !== "" && Number.isFinite(askDays) && askDays >= 0 ? askDays * minutesPerDay(cal) : -1,
    maxEvents: 5,
    maxStatus: 12,
    maxBonds: 6,
    maxFactions: 3,
    maxThreads: 3,
  };
  const checked = problem
    ? { claims: [] as Claim[], dropped: [], none: false, noise: 0 }
    : checkAnswer(said, passages, people, cal, start, limits, { tracking, factions: groups, threads, surfacing, scene, world: getSettings().mode !== "tabletop", presence: presenceAskedFor(chat, passages), narrator: narratorCardOf(chat) || undefined, ...aimsAsked });
  // Nothing kept: lines of the form that all failed the checks are a reading that found nothing it could prove — the
  // reasons are in the log — and an answer with no such lines at all is one the Steward could not read. NONE, or a
  // reading whose lines were all already known, is a reading with nothing new: not a failure.
  if (!problem && !checked.claims.length && !checked.none)
    problem = checked.dropped.length ? `Every line failed the checks (${checked.dropped.length} set aside; the reasons are in the log).`
      : "The answer had no lines in the expected form.";
  // A reading that worked on more than the usual room teaches the room to keep — not one set by the author's own
  // setting, and not a failure of any kind.
  if (!problem && !(Number(s.steward_max_tokens) > 0)) learnRoom(conn, room);
  const diagnostics = JSON.stringify({ provider: conn.provider, finish: stop || "not given", source: source || "none", room, tokens: spent().tokens, thinking: thoughtTokens, read: spent().read, answer_chars: said.length, thinking_chars: thought.length });
  // A reading that failed has not read these messages: they are read again next time, not skipped for good.
  if (problem) db.query("UPDATE chats SET steward_at = ? WHERE id = ? AND steward_at = ?").run(readFrom, chat.id, upTo);

  // The words changed under the reading — a swipe, an edit, a delete while it was asked: none of it is kept, and
  // nothing it read before is taken back either. Checked before the old reading goes, not after: taken back first
  // and then found stale, the messages before the changed one lost what was known of them, and were never read
  // again (the swipe sends the Steward back only to the message it changed).
  const set = await charges();
  const stale = movedOn(rows.map((m) => m.id), asOf);
  // The whole stretch is read again next time — the messages before the changed one too, which may never have been
  // read at all: the swipe sends the Steward back only as far as the message it changed.
  if (stale) db.query("UPDATE chats SET steward_at = MIN(steward_at, ?) WHERE id = ?").run(readFrom, chat.id);
  if (!problem && !stale) {
    // Read again, so whatever it made of these messages before is replaced. From here to the writing nothing waits,
    // so nobody can see the world between the old reading taken back and the new one written.
    forgetSteward(rows.map((m) => m.id), false, false);
    const order = new Map(passages.map((p, i) => [p.id, i]));
    // Time a message already moved the clock by — its opening line, the
    // narrator's mark, a person — is not counted a second time.
    const timed = new Set(liveEntries(chronicleOf(chat.id))
      .filter((e) => e.kind === "time" && e.source !== "steward" && e.message_id).map((e) => e.message_id));
    // In story order, and within one message: time first, then what happened, then how everyone is after it.
    const rank = { time: 0, person: 1, event: 1, status: 2, death: 2, bond: 3, faction: 4, standing: 4, thread: 5, scene: 6, place: 7, who: 8, aim: 9 } as const;
    const story = [...checked.claims].filter((c) => !(c.kind === "time" && timed.has(c.message_id))).sort((a, b) =>
      order.get(a.message_id)! - order.get(b.message_id)! || rank[a.kind] - rank[b.kind]);
    let at = start;
    let t = now();
    const entries: ChronicleEntry[] = [];
    for (const claim of story) {
      if (claim.kind === "standing") {
        // The same record the table's [[standing:]] mark makes, tied to its message so a swipe takes it back.
        const f = factionsOf(chronicleOf(chat.id)).find((x) => groupKey(x.name) === groupKey(claim.faction));
        if (f) entries.push(normaliseChronicleEntry({
          id: uid(), kind: "standing", message_id: claim.message_id, day: at.day, minute: at.minute,
          subject: f.key, amount: claim.step * STANDING_STEP, title: f.name,
          evidence: claim.evidence, source: "steward", created_at: t++,
        }));
        continue;
      }
      if (claim.kind === "place") {
        // The same place the table's [[scene:]] mark sets, and the scene's ambience follows it the same way.
        placeFrom(chat.id, claim.where, "steward", claim.message_id);
        dressTheScene(chat.id, claim.where);
        continue;
      }
      if (claim.kind === "time") {
        entries.push(normaliseChronicleEntry({
          id: uid(), kind: "time", message_id: claim.message_id, span: claim.span, title: claim.said,
          evidence: claim.evidence, source: "steward", created_at: t++, proposed: claim.proposed,
        }));
        if (!claim.proposed) at = later(cal, at, claim.span);
      } else if (claim.kind === "event") {
        entries.push(normaliseChronicleEntry({
          id: uid(), kind: "event", message_id: claim.message_id, day: at.day, minute: at.minute, title: claim.title,
          body: claim.people.length ? `With ${claim.people.join(", ")}.` : "",
          evidence: claim.evidence, source: "steward", created_at: t++,
          ...(claim.by ? { data: { by: claim.by, saw: claim.saw ?? [] } } : {}),
        }));
      } else if (claim.kind === "bond") {
        entries.push(normaliseChronicleEntry({
          id: uid(), kind: "bond", message_id: claim.message_id, day: at.day, minute: at.minute,
          subject: claim.from, object: claim.to, amount: claim.amount, title: claim.label,
          evidence: claim.evidence, source: "steward", created_at: t++,
        }));
      } else if (claim.kind === "faction") {
        // Proposed, never made: a person says yes. Its arms are derived from its
        // name, with the emblem the story gave it if that is one Hearth has.
        const arms = armsFromName(claim.name, set.ids);
        const emblem = chargeFor(claim.symbol, set.ids);
        if (emblem && arms.charge) arms.charge = { ...arms.charge, type: emblem };
        entries.push(normaliseChronicleEntry({
          id: uid(), kind: "faction", message_id: claim.message_id, day: at.day, minute: at.minute,
          subject: uid(), title: claim.name, body: claim.description, data: { arms: withContrast(arms), members: [] },
          evidence: claim.evidence, source: "steward", created_at: t++, proposed: true,
        }));
      } else if (claim.kind === "scene") {
        // Proposed, never done here: moving on is the person's, with one tap.
        entries.push(sceneProposal(taleBook!, taleMark!, claim.to, claim.message_id, claim.evidence, at, t++));
      } else if (claim.kind === "thread") {
        entries.push(normaliseChronicleEntry({
          id: uid(), kind: "thread", message_id: claim.message_id, day: at.day, minute: at.minute,
          subject: groupKey(claim.name), title: claim.name, amount: claim.open ? 1 : -1,
          evidence: claim.evidence, source: "steward", created_at: t++,
          data: { people: namedIn(`${claim.name} ${claim.evidence}`, people.map((p) => p.name)) },
        }));
      } else if (claim.kind === "who") {
        // Gathered below into one reading of who is where, at its message (A17).
        continue;
      } else if (claim.kind === "aim") {
        // The one ledger (D-0038), checked as it stands now, with what this reading has already written: an aim that
        // has ended since — by the Offstage, by hand — is not ended again, and an aim its holder already has, or has
        // just been given, is not given twice.
        const ledger = agendasOf([...chronicleOf(chat.id), ...entries]);
        const base = { message_id: claim.message_id, day: at.day, minute: at.minute, source: "steward", visibility: "private" as const, evidence: claim.evidence, created_at: t++ };
        if (claim.change === "new") {
          if (ledger.some((g) => g.status === "active" && g.who === claim.subject && alike(g.goal, claim.goal!))) continue;
          entries.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "agenda", subject: claim.subject, title: claim.goal!, body: claim.why ?? "",
            data: { horizon: claim.horizon ?? "goal" } }));
        } else {
          if (!ledger.some((g) => g.id === claim.aim && g.status === "active")) continue;
          entries.push(normaliseChronicleEntry({ ...base, id: uid(), kind: "agenda", subject: claim.subject, title: "",
            data: { of: claim.aim, status: claim.change, how: clip(claim.why || claim.evidence, 200) } }));
        }
      } else if (claim.kind === "person") {
        // Into the running cast, which is the one list of people the story has met or knows of — not a second one.
        castPerson(chat.id, claim);
      } else if (claim.kind === "death") {
        // A death is asked about, never simply taken: read wrong — "I'll see you dead", a dream, a lie told to a
        // guard — it would end everything that person wanted and set the world after revenge. Accepted, it is
        // dead, and what follows a death follows then (see the accept route). Not asked twice: not of the dead,
        // and not while the same question is still waiting.
        const waiting = pending(chronicleOf(chat.id)).some((e) => e.kind === "status" && e.title === "dead" && e.subject === claim.subject);
        if (waiting || deadIn(chronicleOf(chat.id)).has(claim.subject)) continue;
        // At the table a player's life is the sheet's to end, at 0 hit points, and the narrator does not die.
        if (getSettings().mode === "tabletop" && (outsideTheWorld(chat, getSettings()).has(claim.subject) || claim.subject === whoAmI(chat.persona_id)?.name)) continue;
        entries.push(normaliseChronicleEntry({
          id: uid(), kind: "status", message_id: claim.message_id, day: at.day, minute: at.minute,
          subject: claim.subject, field: "physical", title: "dead",
          evidence: claim.evidence, source: "steward", created_at: t++, proposed: true, data: { death: true },
        }));
      } else {
        entries.push(normaliseChronicleEntry({
          id: uid(), kind: "status", message_id: claim.message_id, day: at.day, minute: at.minute,
          subject: claim.subject, field: claim.field, title: claim.value,
          evidence: claim.evidence, source: "steward", created_at: t++,
        }));
      }
    }
    // Who is where, as this reading found it (A17): its WHO lines and the here or away of each new person, one
    // entry for each message they were read at. Only those it named; whoever it left out keeps what they had. It is
    // a complete assessment when it named every one of the chat's own characters it was asked about.
    const byMessage = new Map<string, { here: string[]; away: string[]; unsure: string[] }>();
    const slot = (id: string) => byMessage.get(id) ?? (byMessage.set(id, { here: [], away: [], unsure: [] }), byMessage.get(id)!);
    for (const claim of story) {
      if (claim.kind === "who") slot(claim.message_id)[claim.state].push(claim.subject);
      else if (claim.kind === "person") slot(claim.message_id)[claim.here ? "here" : "away"].push(claim.name);
    }
    const asked = presenceAsked(chat);
    const named = new Set(story.filter((c) => c.kind === "who").map((c) => (c as any).subject));
    for (const [message_id, d] of byMessage) {
      entries.push(normaliseChronicleEntry({ id: uid(), kind: "presence", message_id, title: "", source: "steward", visibility: "private",
        created_at: t++, data: { ...d, complete: asked.length > 0 && asked.every((n) => named.has(n)) } }));
    }
    copyChronicle(entries, chat.id);
    witnessScene(chat, entries, s);
  }

  // Set aside, it kept nothing, and says so: its count would be a reading the page shows as done.
  if (stale && !problem) return { kept: 0, proposed: 0, dropped: 0, problem: "", stale: true };
  const proposed = checked.claims.filter((c) => (c.kind === "time" && c.proposed) || c.kind === "faction" || c.kind === "scene").length;
  db.query(
    `INSERT INTO steward_runs (id, chat_id, model, kept, proposed, dropped, problem, answer, created_at, tokens, read_tokens, diagnostics)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(uid(), chat.id, conn.model, checked.claims.length - proposed, proposed,
        JSON.stringify(checked.dropped.slice(0, 40)), problem.slice(0, 500),
        // With no answer, the end of its thinking, marked as such: kept to be read by a person, never as findings.
        (said.trim() ? said : thought.trim() ? `[thinking, not an answer]\n${thought.slice(-3500)}` : "").slice(0, 4000), now(), spent().tokens, spent().read, diagnostics);
  if (problem) console.error(`[steward] ${chat.id}: ${problem} (${said.length} chars)`);
  return { kept: checked.claims.length - proposed, proposed, dropped: checked.dropped.length, problem };
}

/** After a reply: read the new messages if enough of them have arrived. */
/** Failed readings in a row before the messages they failed on are set aside (I-W25). */
const STEWARD_TRIES = 3;
const SET_ASIDE = "Set aside";

export async function stewardTurn(chatId: string) {
  const s = getSettings();
  if (s.steward_on !== "1" || s.story_world === "0") return;
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return;
  const fresh = db.query(
    "SELECT id, role, name, content, created_at FROM messages WHERE chat_id = ? AND created_at > ? ORDER BY created_at, rowid",
  ).all(chatId, chat.steward_at ?? 0) as any[];
  if (!isDue(fresh.length, Number(s.steward_every) || 0)) return;
  // After a failed reading, the usual wait again before the next try: the messages it failed on are kept to be
  // read, but a model that is down is not asked again after every single reply, each ask paid for.
  // Failures in a row (I-W25), each paid for: the wait doubles after each, and after STEWARD_TRIES the stretch is set
  // aside — those messages are not read again automatically ("Read now" still reads them) — so a model that cannot
  // answer them is not asked again and again. A reading that works, or a stretch set aside, ends the run of failures.
  const recent = db.query("SELECT problem, created_at FROM steward_runs WHERE chat_id = ? ORDER BY created_at DESC LIMIT ?").all(chatId, STEWARD_TRIES) as any[];
  let fails = 0;
  for (const r of recent) { if (!r.problem || String(r.problem).startsWith(SET_ASIDE)) break; fails++; }
  if (fails >= STEWARD_TRIES) {
    // The stretch is remembered, not dropped: its bounds go in the run's diagnostics, the Story World panel counts
    // it until it is read, and "Read now" reads it first (asideStretches) — never a silent, permanent gap.
    const left = fresh.filter((m) => m.created_at <= recent[0].created_at);
    const upTo = left.at(-1)?.created_at;
    if (upTo) db.query("UPDATE chats SET steward_at = MAX(steward_at, ?) WHERE id = ?").run(upTo, chatId);
    const aside = upTo ? JSON.stringify({ aside_from: Number(chat.steward_at ?? 0), aside_to: upTo, messages: left.length }) : "";
    db.query("INSERT INTO steward_runs (id, chat_id, model, kept, proposed, dropped, problem, answer, created_at, tokens, read_tokens, diagnostics) VALUES (?,?,?,0,0,'[]',?,'',?,0,0,?)")
      .run(uid(), chatId, stewardConnection(s).model,
        `${SET_ASIDE} after ${STEWARD_TRIES} failed readings in a row: ${left.length} message${left.length === 1 ? "" : "s"} not yet read ("Read now" reads them). The last failure: ${String(recent[0].problem).slice(0, 300)}`,
        now(), aside);
    return;
  }
  if (fails) {
    const since = fresh.filter((m) => m.created_at > recent[0].created_at).length;
    if (!isDue(since, (Number(s.steward_every) || 0) * 2 ** (fails - 1))) return;
  }
  // A long silence is read in its latest stretch, not handed over whole — and only as much of it as the model can
  // hold with room to answer: the rest is read next time. Sent whole, forty long replies were more than a phone's
  // model holds; it refused, the reading was put back to be tried again, and it was refused again, every time — the
  // Steward stuck for good on the one stretch, the story's date with it.
  const total = await stewardRun(chat, thatFit(fresh.slice(-40), s), s);
  // What the people there made of what it found: before the Offstage, so a day turning reads it too.
  if (!total.problem && !(total as any).yielded) await sceneTakes(chatId).catch(() => {});
  // The day it may just have turned is the Offstage's cue. Asked after each reply too, it asked before this
  // reading was done — so a new day was only ever noticed a reply late.
  if (!total.problem && !(total as any).yielded) await offstageTurn(chatId).catch(() => {});
  // Last, who the story's own sources name — read again only where a source changed (src/census.ts), so after the
  // aims and takes just written, which are one of its sources.
  if (!total.problem && !(total as any).yielded) await censusTurn(chatId).catch(() => {});
}

/**
 * The census's sources for a chat (D-0006): the room's cards and the persona, lore bound to the chat or the room,
 * the Apocrypha scene the story is in now (never a later one), and what the story's people want, think and feel.
 */
/** The user's own material about this story, for reconciling what the models say (D-0007): not the model-made relation lines. */
function authoritativeText(chatId: string): string[] {
  return censusSources(chatId).filter((s) => s.kind !== "relation").map((s) => s.text);
}

function censusSources(chatId: string): CensusSource[] {
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return [];
  const room = [chat.character_id, ...(db.query("SELECT character_id FROM chat_members WHERE chat_id = ?").all(chatId) as any[]).map((r) => r.character_id)]
    .filter(Boolean) as string[];
  const out: CensusSource[] = [];
  const clipTo = (t: string, n: number) => (t.length > n ? t.slice(0, n) : t);
  for (const id of [...new Set(room)]) {
    const c = db.query("SELECT name, description, scenario FROM characters WHERE id = ? AND deleted_at IS NULL").get(id) as any;
    if (c) out.push({ key: `card:${id}`, kind: "card", label: `who ${c.name} is`, text: clipTo(`${c.description ?? ""}\n${c.scenario ?? ""}`.trim(), 6000) });
  }
  const persona = chat.persona_id ? db.query("SELECT name, description FROM personas WHERE id = ?").get(chat.persona_id) as any : null;
  if (persona?.description) out.push({ key: "persona", kind: "card", label: `who ${persona.name} (the player's character) is`, text: clipTo(persona.description, 4000) });
  const books = new Set<string>([
    ...(db.query("SELECT book_id FROM lorebook_links WHERE scope = 'chat' AND target_id = ?").all(chatId) as any[]).map((r) => r.book_id),
    ...(room.length ? db.query(`SELECT book_id FROM lorebook_links WHERE scope = 'character' AND target_id IN (${room.map(() => "?").join(",")})`).all(...room) as any[] : []).map((r: any) => r.book_id),
  ]);
  for (const b of books) {
    const row = db.query("SELECT name, entries FROM lorebooks WHERE id = ? AND deleted_at IS NULL").get(b) as any;
    if (!row) continue;
    let text = "";
    try { text = (JSON.parse(row.entries || "[]") as any[]).filter((e) => !e?.disable && !e?.recap).map((e) => String(e?.content ?? "")).join("\n\n"); } catch {}
    if (text.trim()) out.push({ key: `lore:${b}`, kind: "lore", label: `the lorebook "${row.name}"`, text: clipTo(text, 12000) });
  }
  // Only the scene the story is in now: a later scene's people are the plan, not yet the story (spoilers).
  const { book, mark } = taleOf(chatId);
  const scene = book && mark?.scene ? scenesOf(book).find(({ scene }) => scene.id === mark.scene)?.scene : null;
  if (scene && (scene.cast || scene.setting)) out.push({ key: `scene:${scene.id}`, kind: "apocrypha", label: "the scene the story is in now", text: `${scene.setting}\n${scene.cast}`.trim() });
  // What the story's people want, think and feel: the names they care about.
  const entries = chronicleOf(chatId);
  const live = liveEntries(entries);
  const lines = [
    ...agendasOf(entries).filter((g) => g.status === "active").map((g) => `${g.who} wants: ${g.goal}${g.why ? ` (${g.why})` : ""}`),
    ...live.filter((e) => e.kind === "take" && e.subject && e.title).slice(-12).map((e) => `${e.subject} thinks: ${e.title}`),
    ...bondsOf(entries).filter((b) => b.label || b.memory).map((b) => `${b.from} on ${b.to}: ${b.label}${b.memory ? ` — ${b.memory}` : ""}`),
  ];
  // Only the lines naming someone not yet known: takes change every reading, and the rest would ask for nothing new.
  const known = [...room.map((id) => (db.query("SELECT name FROM characters WHERE id = ?").get(id) as any)?.name ?? ""), persona?.name ?? "",
    ...(db.query("SELECT name FROM npcs WHERE chat_id = ? AND parked = 0").all(chatId) as any[]).map((r) => r.name)].filter(Boolean);
  const unknown = unknownNamesIn(lines, known);
  if (unknown.length) out.push({ key: "relation", kind: "relation", label: "what the story's people want, think and feel", text: clipTo(unknown.join("\n"), 6000) });
  return out;
}

/** The census for one chat: reads the sources that changed and puts who they name into the cast, as known of. */
export async function censusTurn(chatId: string): Promise<{ found: number; read: number; problem?: string }> {
  const s = getSettings();
  if (s.story_world === "0" || s.steward_on !== "1") return { found: 0, read: 0 };
  const chat = db.query("SELECT persona_id, census FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return { found: 0, read: 0 };
  const seen: Record<string, string> = (() => { try { return JSON.parse(chat.census || "{}"); } catch { return {}; } })();
  retractHomes(chatId);
  const fresh = censusChanged(censusSources(chatId), seen).slice(0, 4);   // the rest next time
  if (!fresh.length) return { found: 0, read: 0 };
  const player = whoAmI(chat.persona_id)?.name ?? "";
  const roomNames = ((db.query(`SELECT name FROM characters WHERE id IN (SELECT character_id FROM chats WHERE id = ? UNION SELECT character_id FROM chat_members WHERE chat_id = ?)`)
    .all(chatId, chatId)) as any[]).map((r) => r.name);
  const cast = (db.query("SELECT name FROM npcs WHERE chat_id = ? AND parked = 0").all(chatId) as any[]).map((r) => r.name);
  const known = [...roomNames, ...cast];
  const conn = stewardConnection(s);
  let asked: OffstageAnswer;
  try {
    asked = await askOffstage(conn, needsFoldedSystem(conn.model), CENSUS_SYSTEM, censusPrompt(fresh, known, player),
      (x, th) => /(?:PERSON|HOME)\s*\||^\W*NONE\W*$/im.test(x + th), { reader: "the census" });
  } catch (e: any) {
    return { found: 0, read: 0, problem: e?.message || "Story World could not be reached." };
  }
  const answer = fielded(asked.answer);
  if (!answer.trim()) return { found: 0, read: 0, problem: emptyAnswer(asked) };
  const found = readCensus(answer, fresh, known, player);
  let t = now();
  const add = db.query("INSERT INTO npcs (id, chat_id, name, brief, avatar, created_at, source, message_id, seen, character_id) VALUES (?,?,?,?,?,?,?,?,?,?)");
  db.transaction(() => {
    for (const f of found) add.run(uid(), chatId, f.name, f.who, null, t++, f.from.kind, null, 0, null);
    const next = { ...seen };
    for (const src of fresh) next[src.key] = fingerprint(src.text);
    db.query("UPDATE chats SET census = ? WHERE id = ?").run(JSON.stringify(next), chatId);
  })();
  for (const f of found) resolveIdentity(chatId, f.name);
  // Homes the sources state (I-W27): a status entry each, from the census, with the source and words it rests on.
  const homes = readHomes(answer, fresh);
  if (homes.length) {
    const entries = chronicleOf(chatId);
    const have = statusOf(entries);
    const add = homes.filter((h) => (have[h.name] as any)?.home?.title !== h.place)
      .map((h) => normaliseChronicleEntry({ id: uid(), kind: "status", subject: h.name, field: "home", title: h.place, source: "steward",
        visibility: "table", created_at: t++, data: { census: h.from.key, evidence: h.evidence } }));
    if (add.length) copyChronicle(add, chatId);
  }
  if (found.length || homes.length) worldChanged(chatId);
  return { found: found.length, read: fresh.length };
}

/**
 * Census homes whose source no longer says so (I-W27), undone — the home only: a place the story established, a home
 * the story or the author gave, and everything learned or told meanwhile stay. Gossip routed by a withdrawn home is
 * not erased; the rumour audit flags what can no longer have travelled. No model call: the words are looked for.
 */
function retractHomes(chatId: string): number {
  const sources = new Map(censusSources(chatId).map((s) => [s.key, s.text]));
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  const gone = liveEntries(chronicleOf(chatId)).filter((e) => e.kind === "status" && e.field === "home" && dataOf(e).census
    && !norm(sources.get(String(dataOf(e).census)) ?? "").includes(norm(String(dataOf(e).evidence ?? ""))));
  const undo = db.query("UPDATE chronicle SET undone_at = ? WHERE id = ?"), t = now();
  db.transaction(() => { for (const e of gone) undo.run(t, e.id); })();
  if (gone.length) worldChanged(chatId);
  return gone.length;
}

/**
 * Reads the whole background again (the explicit per-chat refresh, I-W27): forgets which sources were read, so each
 * is read once more for who it names and where they live. Never automatic: only the author's "Build from this chat's
 * history" asks for it. A few calls at most.
 */
async function refreshCensus(chatId: string): Promise<{ found: number; read: number; problem?: string }> {
  db.query("UPDATE chats SET census = '{}' WHERE id = ?").run(chatId);
  const total = { found: 0, read: 0 } as { found: number; read: number; problem?: string };
  for (let i = 0; i < 4; i++) {
    const r = await censusTurn(chatId);
    total.found += r.found; total.read += r.read;
    if (r.problem) { total.problem = r.problem; break; }
    if (!r.read) break;
  }
  return total;
}

/**
 * Stretches the automatic Steward set aside after failing on them (I-W25) and nobody has read since, oldest first,
 * with the messages still in them — only those it has passed (a swipe or edit that sent it back reads them anyway).
 */
function asideStretches(chatId: string) {
  const at = Number((db.query("SELECT steward_at FROM chats WHERE id = ?").get(chatId) as any)?.steward_at ?? 0);
  const out: { run: string; diag: any; rows: any[] }[] = [];
  for (const r of db.query("SELECT id, diagnostics FROM steward_runs WHERE chat_id = ? AND problem LIKE ? AND diagnostics != '' ORDER BY created_at").all(chatId, `${SET_ASIDE}%`) as any[]) {
    let diag: any; try { diag = JSON.parse(r.diagnostics); } catch { continue; }
    if (!diag?.aside_to || diag.recovered) continue;
    const rows = db.query("SELECT id, role, name, content, created_at FROM messages WHERE chat_id = ? AND created_at > ? AND created_at <= ? ORDER BY created_at, rowid")
      .all(chatId, diag.aside_from, Math.min(diag.aside_to, at)) as any[];
    out.push({ run: r.id, diag, rows });
  }
  return out;
}
function asideRead(run: string, diag: any) {
  db.query("UPDATE steward_runs SET diagnostics = ? WHERE id = ?").run(JSON.stringify({ ...diag, recovered: now() }), run);
}

/** Whether the Steward is on, what became of its last reading, and how many messages until the next. */
function stewardHealth(chatId: string) {
  const s = getSettings();
  const chat = db.query("SELECT steward_at FROM chats WHERE id = ?").get(chatId) as any;
  const last = db.query("SELECT kept, proposed, problem, created_at FROM steward_runs WHERE chat_id = ? ORDER BY created_at DESC LIMIT 1").get(chatId) as any;
  const fresh = (db.query("SELECT COUNT(*) n FROM messages WHERE chat_id = ? AND created_at > ?").get(chatId, chat?.steward_at ?? 0) as any)?.n ?? 0;
  const every = Number(s.steward_every) || 0;
  const aside = asideStretches(chatId).reduce((n, a) => n + a.rows.length, 0);
  return { on: s.steward_on === "1" && s.story_world !== "0", every, unread: fresh, aside, next: every > 0 ? Math.max(0, every - fresh) : null,
    last: last ? { at: last.created_at, kept: last.kept, proposed: last.proposed, problem: last.problem || "" } : null };
}

/** Reading now, whatever the count: what has been said since it last read. */
api.post("/chats/:id/steward/now", async (c) => {
  const chatId = c.req.param("id");
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return c.json({ error: "No such chat." }, 404);
  const s = getSettings();
  if (s.story_world === "0") return c.json({ error: "Story World is off." }, 400);
  const fresh = db.query("SELECT id, role, name, content, created_at FROM messages WHERE chat_id = ? AND created_at > ? ORDER BY created_at, rowid")
    .all(chatId, chat.steward_at ?? 0) as any[];
  // First what was set aside after failed readings, oldest first: read now, or still counted and offered.
  const total = { kept: 0, proposed: 0, dropped: 0, problem: "" };
  let read = 0;
  const STRETCH = 20, MOST = 100;
  const asides = asideStretches(chatId);
  for (const a of asides) {
    for (let i = 0; i < a.rows.length && !total.problem;) {
      const stretch = thatFit(a.rows.slice(i, i + STRETCH), s);
      const r = await stewardRun(db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any, stretch, s);
      if (r.problem || (r as any).stale || (r as any).yielded) { total.problem = r.problem || "The story changed while it read; press again."; break; }
      total.kept += r.kept; total.proposed += r.proposed; total.dropped += r.dropped;
      read += stretch.length; i += stretch.length;
    }
    if (total.problem) break;
    asideRead(a.run, a.diag);
  }
  if (total.problem) return c.json({ ...chronicleState(chatId), read: { ...total, read, left: asides.reduce((n, a) => n + a.rows.length, 0) - read + fresh.length } });
  if (!fresh.length) {
    if (asides.length) {
      await sceneTakes(chatId).catch(() => {}); await offstageTurn(chatId).catch(() => {}); await censusTurn(chatId).catch(() => {});
      return c.json({ ...chronicleState(chatId), read: { ...total, read, left: 0 } });
    }
    return c.json({ ...chronicleState(chatId), note: "Nothing new since it last read." });
  }
  // Everything unread, oldest first, in stretches it can read well — not just the latest forty, with the rest
  // skipped for good. A hundred at a press; what is left is said, for another press.
  // Each stretch no more than the model holds (see thatFit): a long one is read in as many as it takes.
  for (let i = 0; i < Math.min(fresh.length, MOST);) {
    const stretch = thatFit(fresh.slice(i, Math.min(i + STRETCH, MOST)), s);
    const r = await stewardRun(db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any, stretch, s);
    if (r.problem) { total.problem = r.problem; break; }
    total.kept += r.kept; total.proposed += r.proposed; total.dropped += r.dropped;
    read += stretch.length;
    i += stretch.length;
  }
  if (!total.problem) await sceneTakes(chatId).catch(() => {});
  if (!total.problem) await offstageTurn(chatId).catch(() => {});
  if (!total.problem) await censusTurn(chatId).catch(() => {});
  return c.json({ ...chronicleState(chatId), read: { ...total, read, left: Math.max(0, fresh.length - read) } });
});

/** What the Steward has done in a chat lately, for whoever wants to know why Story World says what it says. */
api.get("/chats/:id/steward", (c) => {
  const rows = db.query("SELECT * FROM steward_runs WHERE chat_id = ? ORDER BY created_at DESC LIMIT 20")
    .all(c.req.param("id")) as any[];
  return c.json(rows.map((r) => ({ ...r, dropped: (() => { try { return JSON.parse(r.dropped || "[]"); } catch { return []; } })() })));
});

/**
 * Building Story World from a chat's whole history, when asked — never on its
 * own, since on a long chat it is many calls. Read from the start in stretches,
 * in order, so the clock builds as the story did. Replaces what the Steward
 * recorded before, stretch by stretch; leaves alone everything a person wrote.
 */
api.post("/chats/:id/steward/history", async (c) => {
  const chatId = c.req.param("id");
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return c.json({ error: "No such chat." }, 404);
  const s = getSettings();
  const all = db.query("SELECT id, role, name, content, created_at FROM messages WHERE chat_id = ? ORDER BY created_at, rowid")
    .all(chatId) as any[];
  const STRETCH = 20;
  const MAX_STRETCHES = 100;
  // Nothing is cleared first: each stretch replaces what the Steward made of
  // those same messages only once it has a new answer for them, so a rebuild
  // that fails halfway leaves the old record standing where it failed.
  db.query("UPDATE chats SET steward_at = 0 WHERE id = ?").run(chatId);
  const total = { runs: 0, kept: 0, proposed: 0, failed: 0 };
  for (let i = 0; i < all.length && total.runs < MAX_STRETCHES; i += STRETCH) {
    const r = await stewardRun(chat, all.slice(i, i + STRETCH), s);
    total.runs++;
    total.kept += r.kept;
    total.proposed += r.proposed;
    if (r.problem) total.failed++;
  }
  // And the background, read again from the start too: who the cards, persona and lore name, and where they live
  // (I-W27). This is the census's only refresh; it never reruns on its own beyond a changed source.
  const census = await refreshCensus(chatId).catch((e: any) => ({ found: 0, read: 0, problem: e?.message || "" }));
  return c.json({ ...total, census, unread: Math.max(0, all.length - total.runs * STRETCH), ...chronicleState(chatId) });
});

/**
 * Whether this chat's notes book is also another chat's — a branch made before
 * branches got a copy of their own, and still writing into its parent's.
 */
api.get("/chats/:id/own-notes", (c) => {
  const chatId = c.req.param("id");
  const book = notesBookOf(chatId);
  if (!book) return c.json({ book: null, shared: false });
  const other = db.query(
    `SELECT 1 FROM chats WHERE id != ? AND auto_lore_book_id = ?
     UNION SELECT 1 FROM lorebook_links WHERE book_id = ? AND scope = 'chat' AND ifnull(target_id,'') != ?`,
  ).get(chatId, book, book, chatId);
  return c.json({ book, shared: !!other });
});

/** Splitting a branch that already shares its parent's notes book, when asked. */
api.post("/chats/:id/own-notes", (c) => {
  const chatId = c.req.param("id");
  if (!db.query("SELECT 1 FROM chats WHERE id = ?").get(chatId)) return c.json({ error: "No such chat." }, 404);
  const book = ownNotesBook(chatId);
  if (!book) return c.json({ error: "This chat does not keep notes." }, 400);
  return c.json({ book });
});

/**
 * Following a book, choosing a scene, or putting the book down.
 *
 * `{ book }` opens one at its first scene — or carries on from wherever this
 * chat already was in it. `{ book, scene }` moves the bookmark by hand. An
 * empty `book` stops following anything.
 */
api.put("/chats/:id/apocrypha", async (c) => {
  const chatId = c.req.param("id");
  if (!db.query("SELECT id FROM chats WHERE id = ?").get(chatId)) return c.json({ error: "Chat not found." }, 404);
  const b = await c.req.json().catch(() => ({}));
  const wanted = String(b.book ?? "");
  if (!wanted) { setTale(chatId, null); return c.json({ book: null, mark: null }); }
  const book = apocryphon(wanted);
  if (!book) return c.json({ error: "That book is not on the shelf any more." }, 404);
  const current = taleOf(chatId).mark;
  const fresh = current?.book !== book.id;
  let mark = fresh ? startBookmark(book) : current!;
  if (b.scene) {
    // Chosen by a person. Later than where the story was: everything before
    // it happened. Earlier: that scene is reopened and played again.
    const ids = scenesOf(book).map(({ scene }) => scene.id);
    const to = String(b.scene);
    mark = ids.indexOf(to) > ids.indexOf(mark.scene) && mark.scene ? catchUpTo(book, mark, to)
      : !mark.scene && ids.includes(to) ? catchUpTo(book, mark, to)
      : jumpTo(book, mark, to);
    // Whatever the plan was asking about its scenes is answered.
    db.query("UPDATE chronicle SET undone_at = ? WHERE chat_id = ? AND kind = 'scene' AND proposed = 1 AND undone_at IS NULL").run(now(), chatId);
  }
  setTale(chatId, mark);
  // A chat already under way that starts following a book is probably not at
  // its first scene: find out where it is, and ask. Not awaited; a failure is
  // simply no question.
  const said = (db.query("SELECT COUNT(*) AS n FROM messages WHERE chat_id = ?").get(chatId) as any)?.n ?? 0;
  if (fresh && !b.scene && said >= 4) locateTale(chatId).catch(() => {});
  return c.json({ book, mark });
});

/** The scene is over, one way or the other; on to the next. */
api.post("/chats/:id/apocrypha/advance", async (c) => {
  const chatId = c.req.param("id");
  if (!taleOf(chatId).book) return c.json({ error: "This chat is not following a story." }, 400);
  const b = await c.req.json().catch(() => ({}));
  return c.json(advanceTale(chatId, b.how === "skipped" ? "skipped" : "done"));
});

/** A scene the person has not reached yet, in a story they are playing blind: not to be named to them. */
function blindAhead(chatId: string, sceneId: string | null) {
  if (getSettings().apocrypha_blind !== "1" || !sceneId) return false;
  const { book, mark } = taleOf(chatId);
  if (!book || !mark) return false;
  return mark.scene !== sceneId && !mark.done.includes(sceneId) && !mark.skipped.includes(sceneId);
}

/** The scenes still to come after the current one, in order: neither played nor passed over. */
function scenesAhead(book: Apocryphon, mark: Bookmark) {
  const all = scenesOf(book);
  const at = all.findIndex(({ scene }) => scene.id === mark.scene);
  const closed = new Set([...mark.done, ...mark.skipped]);
  return all.slice(at + 1).filter(({ scene }) => !closed.has(scene.id))
    .map(({ scene }) => ({ id: scene.id, title: scene.title, setting: scene.setting.slice(0, 80) }));
}

/**
 * A question for the person about the plan, never an answer: "this scene is
 * over, move on?" or, with `to`, "the story is already at that scene, jump
 * there?". What the popup by the writing line shows is kept on it.
 */
function sceneProposal(book: Apocryphon, mark: Bookmark, to: string | undefined, messageId: string | null,
                       evidence: string, at: { day: number; minute: number }, createdAt: number): ChronicleEntry {
  const all = scenesOf(book);
  const here = all.find(({ scene }) => scene.id === mark.scene)?.scene;
  const target = to ? all.find(({ scene }) => scene.id === to)?.scene : undefined;
  const next = scenesAhead(book, mark)[0];
  return normaliseChronicleEntry({
    id: uid(), kind: "scene", message_id: messageId, day: at.day, minute: at.minute,
    scene_id: mark.scene, title: here?.title || "This scene",
    data: { to: target?.id ?? "", toTitle: target?.title ?? "", next: next?.title ?? "" },
    evidence, source: "steward", created_at: createdAt, proposed: true,
  });
}

/**
 * Where the story is in its plan, read from the latest messages: for a chat
 * that started following a book partway through, or that has run ahead of
 * it. Every scene of the book is offered, numbered; the answer is checked
 * like any of the Steward's, and is a question for the person, not a move.
 */
async function locateTale(chatId: string): Promise<{ asked: boolean; here?: boolean; problem?: string }> {
  const { book, mark } = taleOf(chatId);
  if (!book || !mark) return { asked: false, problem: "This chat is not following a story." };
  const rows = (db.query("SELECT id, role, name, content FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 12")
    .all(chatId) as any[]).reverse();
  if (!rows.length) return { asked: false };
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  const me = whoAmI(chat.persona_id);
  const passages: Passage[] = rows.map((m, i) => ({ id: m.id, who: m.role === "user" ? me?.name || "The player" : m.name || "The narrator", text: readAs("steward", m, rows.length - 1 - i) }));
  const scenes = scenesOf(book).map(({ scene }) => ({ id: scene.id, title: scene.title, setting: scene.setting.slice(0, 80) }));
  const s = getSettings();
  const conn = stewardConnection(s);
  const system = "You find where a story is in its plan. You read the latest part of the story and a numbered list of planned scenes, and say which scene is happening now. You never continue the story and never explain yourself.";
  const prompt = `Planned scenes:\n${scenes.map((x, i) => `${i + 1}. ${x.title || "untitled"}${x.setting ? ` (${x.setting})` : ""}`).join("\n")}` +
    `\n\nThe story, latest part:\n\n${passages.map((p) => `${p.who}: ${storyOnly(p.text)}`).join("\n\n")}` +
    `\n\nWrite one line, exactly like this:\nSCENE | the number of the scene happening now | "four to twenty-five words copied exactly from the story that show it"\nIf none of them fits, write only: NONE`;
  const fold = needsFoldedSystem(conn.model);
  let said = "";
  try {
    for await (const chunk of generate({
      ...conn, system: fold ? "" : system,
      messages: [{ role: "user", content: fold ? `${system}\n\n---\n\n${prompt}` : prompt }],
      sampling: { temperature: 0.1, maxTokens: answerRoom(BACKGROUND_TOKENS, system + prompt), topP: 1, minP: 0, repetitionPenalty: 1, frequencyPenalty: 0, presencePenalty: 0, stream: false, reasoningEffort: "off" },
    })) {
      if (chunk.kind === "text") said += chunk.text;
      if (said.length > 4000) break;
    }
  } catch (e: any) {
    return { asked: false, problem: e?.message || "The model could not be reached." };
  }
  const cal = calendarOf(chatId);
  const entries = chronicleOf(chatId);
  const at = clockOf(cal, entries);
  const checked = checkAnswer(said, passages, [], cal, at, { ...DEFAULT_LIMITS }, { tracking: false, scene: { title: "", ending: "", ahead: scenes } });
  const found = checked.claims.find((c) => c.kind === "scene" && c.to) as { to: string; evidence: string; message_id: string } | undefined;
  if (!found) return { asked: false };
  if (found.to === mark.scene) return { asked: false, here: true };
  db.query("UPDATE chronicle SET undone_at = ? WHERE chat_id = ? AND kind = 'scene' AND proposed = 1 AND undone_at IS NULL").run(now(), chatId);
  copyChronicle([sceneProposal(book, mark, found.to, found.message_id, found.evidence, at, now())], chatId);
  return { asked: true };
}

api.post("/chats/:id/apocrypha/locate", async (c) => {
  const r = await locateTale(c.req.param("id"));
  if (r.problem) return c.json({ error: r.problem }, 400);
  return c.json({ ...r, ...chronicleState(c.req.param("id")) });
});

/** The scene is over, one way or the other: on to the next, and a scene played goes in the chronicle. */
function advanceTale(chatId: string, how: "done" | "skipped") {
  const { book, mark } = taleOf(chatId);
  if (!book || !mark) return { book: null, mark: null };
  // Any open question about this scene is answered by moving on, either way.
  db.query("UPDATE chronicle SET undone_at = ? WHERE chat_id = ? AND kind = 'scene' AND proposed = 1 AND undone_at IS NULL")
    .run(now(), chatId);
  const moved = advance(book, mark, how);
  setTale(chatId, moved);
  // A scene played is something that happened, so the chronicle says so. A
  // scene passed over did not happen, and is left out of it.
  const played = how === "done" && scenesOf(book).find(({ scene }) => scene.id === mark.scene);
  if (played) {
    recordEvent(chatId, {
      title: played.scene.title || "A scene of the story",
      body: played.chapter.title ? `From "${played.chapter.title}".` : "",
      source: "scene",
      scene_id: played.scene.id,
    });
  }
  return { book, mark: moved };
}

// ---- lorebooks ------------------------------------------------------------

const readEntries = (row: any): LoreEntry[] => {
  try { return normaliseBook(JSON.parse(row.entries || "[]")); } catch { return []; }
};

api.get("/lorebooks", (c) => {
  const books = db
    .query(
      `SELECT * FROM lorebooks WHERE deleted_at IS NULL AND ${worldWhere("lorebooks")}
       ORDER BY name COLLATE NOCASE`,
    )
    .all() as any[];
  const links = db.query("SELECT * FROM lorebook_links").all() as any[];
  return c.json(books.map((b) => ({
    id: b.id,
    name: b.name,
    entries: readEntries(b),
    links: links.filter((l) => l.book_id === b.id),
  })));
});

api.post("/lorebooks", async (c) => {
  const b = await c.req.json();
  const id = uid();
  // Whatever shape the book came in — SillyTavern's entries keyed by number, a list, Hearth's own export:
  // normaliseBook reads them all, and anything else as nothing. Narrowed to lists only, every SillyTavern book
  // came in empty.
  const entries = normaliseBook(b.entries ?? []);
  db.query("INSERT INTO lorebooks (id, name, entries, created_at, world) VALUES (?,?,?,?,?)")
    .run(id, text(b.name, "New lorebook").trim() || "New lorebook", JSON.stringify(entries), now(), currentWorld());
  // What the file asks of SillyTavern that Hearth keeps but does not do, for the import's notice.
  return c.json({ id, unhonoured: stUnhonoured(entries) });
});

/** Every book that is not on this shelf, for the picker that moves them. */
api.get("/lorebooks/elsewhere", (c) => {
  const rows = db.query(
    `SELECT id, name, entries FROM lorebooks
     WHERE deleted_at IS NULL AND NOT ${worldWhere("lorebooks")}
     ORDER BY name COLLATE NOCASE`,
  ).all() as any[];
  /*
   * How much is in each, which the picker that starts a campaign from a book
   * needs in order not to offer an empty one. Counted rather than sent whole:
   * this is a list for choosing from, and a shelf of long books would be a
   * megabyte of entries nobody is going to read here.
   */
  return c.json(rows.map((b) => ({
    id: b.id,
    name: b.name,
    entry_count: readEntries(b).length,
  })));
});

/** Bringing one to the table, or sending it home. Same rules as everything else. */
api.put("/lorebooks/:id/world", async (c) => {
  const id = c.req.param("id");
  const row = db.query("SELECT world FROM lorebooks WHERE id = ?").get(id) as any;
  if (!row) return c.json({ error: "No such lorebook." }, 404);
  const { at } = await c.req.json().catch(() => ({}));
  const here = currentWorld();
  const world = at
    ? (row.world === "both" || row.world === here ? row.world : "both")
    : (here === "tabletop" ? "story" : "tabletop");
  db.query("UPDATE lorebooks SET world = ? WHERE id = ?").run(world, id);
  return c.json({ world });
});

api.put("/lorebooks/:id", async (c) => {
  const b = await c.req.json();
  const cur = db.query("SELECT * FROM lorebooks WHERE id = ?").get(c.req.param("id")) as any;
  if (!cur) return c.json({ error: "Lorebook not found." }, 404);
  db.query("UPDATE lorebooks SET name = ?, entries = ? WHERE id = ?").run(
    text(b.name, cur.name).trim() || cur.name,
    Array.isArray(b.entries) ? JSON.stringify(stampEntries(readEntries(cur), b.entries.map(normaliseEntry), now())) : cur.entries,
    cur.id,
  );
  return c.json({ ok: true });
});

api.delete("/lorebooks/:id", (c) => softDelete("lorebooks", [c.req.param("id")]));

/**
 * Several at once. An import brings in dozens of books, and clearing them one
 * request at a time — each followed by a full reload of the list — took long
 * enough that it read as the app having hung.
 */
api.post("/lorebooks/delete", async (c) => {
  const { ids } = await c.req.json().catch(() => ({ ids: [] }));
  const list: string[] = Array.isArray(ids) ? ids.filter((x) => typeof x === "string") : [];
  if (!list.length) return c.json({ error: "Nothing to delete." }, 400);
  return softDelete("lorebooks", list);
});

/* ---- notes the story keeps on itself --------------------------------------
   Every so often the recent scene is handed back to the model with one job:
   say what changed. What comes back is filed as an ordinary lorebook entry, so
   from here on it is read by the same machinery as a hand-written one. The
   deciding and the parsing live in src/autolore.ts, where they can be tested
   without a provider. */

/**
 * The book this chat's notes go into, found again if it has gone.
 *
 * A chat remembers its book by id, and an id does not survive the obvious way
 * of fixing a book: export it, correct it, import it, delete the old one. The
 * import is a new book with a new id and the same name, the old one is gone,
 * and the chat used to respond by quietly forgetting it had a book at all —
 * no more notes, no word about it, and never asked again. Or, carrying on,
 * by making yet another "— notes" book beside the one you had just fixed.
 *
 * So a missing book is looked for by name first: a live book called what the
 * old one was called is, in every case anyone has hit, the same book come
 * back. It is adopted and attached to the chat. Only if there is none does
 * the chat let go — and then it asks again next time it is opened, rather
 * than keeping notes nowhere in silence.
 */
function notesBookOf(chatId: string): string | null {
  const chat = db.query("SELECT auto_lore_book_id FROM chats WHERE id = ?").get(chatId) as any;
  const id = chat?.auto_lore_book_id;
  if (!id) return null;
  if (db.query("SELECT id FROM lorebooks WHERE id = ? AND deleted_at IS NULL").get(id)) return id;

  const gone = db.query("SELECT name FROM lorebooks WHERE id = ?").get(id) as any;
  const heir = gone?.name
    ? (db.query(
        "SELECT id FROM lorebooks WHERE name = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1",
      ).get(gone.name) as any)
    : null;
  if (heir) {
    db.query("UPDATE chats SET auto_lore_book_id = ? WHERE id = ?").run(heir.id, chatId);
    attachToChat(heir.id, chatId);
    return heir.id;
  }
  db.query("UPDATE chats SET auto_lore_book_id = NULL, auto_lore_asked = 0 WHERE id = ?").run(chatId);
  return null;
}

/**
 * Gives a chat a notes book of its own: a copy of the one it writes into now,
 * named "— BRANCH", which it writes into from then on. The book it shared is
 * left exactly as it was for whoever else is using it. Returns the copy's id,
 * or null for a chat that keeps no notes.
 */
function ownNotesBook(chatId: string): string | null {
  const bookId = notesBookOf(chatId);
  if (!bookId) return null;
  const book = db.query("SELECT * FROM lorebooks WHERE id = ?").get(bookId) as any;
  // A branch of a branch is still "— BRANCH", not "— BRANCH — BRANCH";
  // freeBookName tells the copies apart.
  const base = String(book.name ?? "Notes").replace(/\s+— BRANCH\b.*$/, "");
  const copy = uid();
  db.transaction(() => {
    db.query("INSERT INTO lorebooks (id, name, entries, created_at, world) VALUES (?,?,?,?,?)")
      .run(copy, freeBookName(`${base} — BRANCH`), book.entries ?? "[]", now(), book.world ?? "story");
    db.query("DELETE FROM lorebook_links WHERE book_id = ? AND scope = 'chat' AND ifnull(target_id,'') = ?")
      .run(bookId, chatId);
    attachToChat(copy, chatId);
    db.query("UPDATE chats SET auto_lore_book_id = ? WHERE id = ?").run(copy, chatId);
  })();
  return copy;
}

/** Links a book to one chat, once. */
function attachToChat(bookId: string, chatId: string) {
  db.query("DELETE FROM lorebook_links WHERE book_id = ? AND scope = 'chat' AND ifnull(target_id,'') = ?")
    .run(bookId, chatId);
  db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES (?,?,?,?)")
    .run(uid(), bookId, "chat", chatId);
}

/**
 * Writes a note for this chat if enough has happened since the last one.
 *
 * Deliberately quiet: every failure path leaves the chat exactly as it was and
 * says nothing. A note is a nicety, and nothing about a roleplay should break
 * because the note-taker had a bad day.
 */
export async function takeNote(chatId: string) {
  const bookId = notesBookOf(chatId);
  if (!bookId) return;
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  const book = db.query("SELECT * FROM lorebooks WHERE id = ?").get(bookId) as any;

  const s = getSettings();
  const every = Number(s.auto_lore_every) || 0;
  const scope: Scope = s.auto_lore_scope === "window" ? "window" : "since";

  const all = db
    .query("SELECT id, swipe_index, role, name, content, created_at FROM messages WHERE chat_id = ? ORDER BY created_at, rowid")
    .all(chatId) as any[];
  if (!isDue(freshCount(all, chat.auto_lore_at ?? 0), every)) return;

  const picked = messagesForNote(all, scope, every, chat.auto_lore_at ?? 0);
  if (!picked.length) return;

  const speaker = db.query("SELECT name FROM characters WHERE id = ?").get(chat.character_id) as any;

  /*
   * The clock moves before the model is asked, not after.
   *
   * If it moved only on success, a chat whose notes keep failing — no credit,
   * a model that will not answer in JSON — would try again on every single
   * message from then on, quietly making a request per turn forever. Better to
   * miss a note than to bill for one every turn.
   */
  const mark = picked[picked.length - 1].created_at;
  db.query("UPDATE chats SET auto_lore_at = ? WHERE id = ?").run(mark, chatId);

  let said = "";
  for await (const chunk of generate({
    ...notesConnection(s),
    system: NOTE_SYSTEM,
    messages: [{ role: "user", content: notePrompt(picked.map((m: any, i: number) => ({ ...m, content: readAs("notes", m, picked.length - 1 - i) })), speaker?.name ?? "Character") }],
    // A note is a small structured answer, so: no streaming, no reasoning, and
    // a temperature low enough that it reports rather than embroiders.
    sampling: { temperature: 0.2, maxTokens: 400, topP: 1, minP: 0,
                repetitionPenalty: 1, frequencyPenalty: 0, presencePenalty: 0,
                stream: false, reasoningEffort: "off" },
  })) {
    if (chunk.kind === "text") said += chunk.text;
    if (said.length > 4000) break;
  }

  const note = parseNote(said);
  if (!note) {
    // Quiet for the reader, but not invisible to whoever has to work out why
    // a chat stopped taking notes. "It said nothing worth recording" and "it
    // would not answer in JSON" look identical from the outside otherwise.
    console.error(`[note] unusable answer (${said.length} chars): ${said.slice(0, 300)}`);
    return;
  }

  const entries = readEntries(book);
  db.query("UPDATE lorebooks SET entries = ? WHERE id = ?")
    .run(JSON.stringify(stampEntries(entries, [...entries, entryFromNote(note, picked.map((m: any) => `${m.id}@${m.swipe_index ?? 0}`))], now())), book.id);
}

/**
 * Where this chat files its notes: an existing book, a new one, or nowhere.
 *
 * Answering at all marks the chat as asked, including "nowhere" — the point of
 * the question is to be asked once.
 */
/**
 * A name no other book already has.
 *
 * The book a chat keeps its own notes in is named after the character by
 * default, so a third game with the same narrator produced a third "The
 * Gamekeeper — notes" and no way to tell later which evening was in which.
 * The date first, because that is the thing you actually remember about a
 * game; a plain counter after it, for two started the same day.
 *
 * Only the automatic ones go through this. A book you sat down and named
 * yourself is yours to call whatever you like, including the same as another.
 */
export function freeBookName(wanted: string): string {
  const taken = (n: string) =>
    !!db.query("SELECT id FROM lorebooks WHERE name = ? COLLATE NOCASE AND deleted_at IS NULL").get(n);
  if (!taken(wanted)) return wanted;

  const day = new Date(now()).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const dated = `${wanted} (${day})`;
  if (!taken(dated)) return dated;

  for (let n = 2; n < 100; n++) {
    const numbered = `${wanted} (${day}, ${n})`;
    if (!taken(numbered)) return numbered;
  }
  // A hundred books called the same thing on one day is somebody testing.
  return `${wanted} (${now()})`;
}

api.put("/chats/:id/autolore", async (c) => {
  const chatId = c.req.param("id");
  const chat = db.query("SELECT id FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return c.json({ error: "No such chat." }, 404);

  const { book_id, name } = await c.req.json();
  let bookId: string | null = null;

  if (typeof name === "string" && name.trim()) {
    bookId = uid();
    db.query("INSERT INTO lorebooks (id, name, entries, created_at, world) VALUES (?,?,?,?,?)")
      .run(bookId, freeBookName(name.trim().slice(0, 120)), "[]", now(), currentWorld());
  } else if (typeof book_id === "string" && book_id) {
    const found = db
      .query("SELECT id FROM lorebooks WHERE id = ? AND deleted_at IS NULL")
      .get(book_id) as any;
    if (!found) return c.json({ error: "No such lorebook." }, 404);
    bookId = found.id;
  }

  // A book nothing reads is a book nothing reads: attach it to this chat so
  // the notes it collects actually come back into the story.
  if (bookId) attachToChat(bookId, chatId);

  /*
   * Start the clock now, so the first note covers what happens next rather
   * than everything that came before the question was answered — but only
   * the first time. Moving the notes to a different book later is a change
   * of where they go, not a fresh start: resetting here would quietly skip
   * everything that happened since the last note.
   */
  const before = db.query("SELECT auto_lore_book_id, auto_lore_at FROM chats WHERE id = ?").get(chatId) as any;
  const last = db
    .query("SELECT created_at FROM messages WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1")
    .get(chatId) as any;
  const clock = before?.auto_lore_book_id && before?.auto_lore_at ? before.auto_lore_at : last?.created_at ?? 0;
  db.query("UPDATE chats SET auto_lore_book_id = ?, auto_lore_asked = 1, auto_lore_at = ? WHERE id = ?")
    .run(bookId, clock, chatId);

  return c.json({ ok: true, book_id: bookId });
});

/** Where this chat's notes go — found again by name if the book was replaced. */
api.get("/chats/:id/autolore", (c) => {
  const id = notesBookOf(c.req.param("id"));
  const book = id ? (db.query("SELECT id, name FROM lorebooks WHERE id = ?").get(id) as any) : null;
  return c.json({ book });
});

/** Attach or detach a book from everything, a character, or one chat. */
api.post("/lorebooks/:id/link", async (c) => {
  const { scope, target_id, on } = await c.req.json();
  const bookId = c.req.param("id");
  if (!["global", "character", "chat"].includes(scope)) return c.json({ error: "Bad scope." }, 400);

  db.query("DELETE FROM lorebook_links WHERE book_id = ? AND scope = ? AND ifnull(target_id,'') = ?")
    .run(bookId, scope, target_id ?? "");
  if (on) {
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES (?,?,?,?)")
      .run(uid(), bookId, scope, target_id ?? null);
  }
  return c.json({ ok: true });
});

/** Every entry in play for this chat, from books linked at any level. */
function loreFor(chat: any): LoreEntry[] {
  // Every member's own books fire, not just the founder's — `chat.character_id`
  // is only ever the first seat, and a group where three of four characters'
  // lorebooks never activated would fail silently, which is the worst way for
  // a lorebook to fail.
  const memberIds = membersOf(chat).map((m) => m.id as string);
  const charIds = memberIds.length ? memberIds : [chat.character_id];
  const placeholders = charIds.map(() => "?").join(",");
  const rows = db
    .query(
      `SELECT lorebooks.* FROM lorebooks
        JOIN lorebook_links ON lorebook_links.book_id = lorebooks.id
       WHERE lorebooks.deleted_at IS NULL
         AND (lorebook_links.scope = 'global'
              OR (lorebook_links.scope = 'character' AND lorebook_links.target_id IN (${placeholders}))
              OR (lorebook_links.scope = 'chat' AND lorebook_links.target_id = ?))
       GROUP BY lorebooks.id`,
    )
    .all(...charIds, chat.id) as any[];
  /**
   * Entry ids are only unique *within* a book — SillyTavern numbers them from
   * zero in every book it exports, so two books attached at once both claim
   * "0", "1", "2"… `activate()` keys its chosen set by id, so the second
   * book's entries all looked already-taken and silently never fired. Running
   * two lorebooks worked for exactly one of them. Namespacing by book id here
   * keeps the ids stable within a request without touching what is stored.
   */
  return rows.flatMap((row) =>
    readEntries(row).map((e) => ({ ...e, id: `${row.id}:${e.id}` })),
  );
}

/** Dry run so the Lore tab can show what would fire right now. */
api.get("/chats/:id/lore", (c) => {
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(c.req.param("id")) as any;
  if (!chat) return c.json({ error: "Chat not found." }, 404);
  const s = getSettings();
  const history = db
    .query("SELECT role, content FROM messages WHERE chat_id = ? ORDER BY created_at, rowid")
    .all(chat.id) as any[];
  const active = activate(loreInPlay(chat), history, {
    scanDepth: Number(s.lore_scan_depth),
    maxChars: Number(s.lore_budget),
  });
  return c.json(active.map((a) => ({
    id: a.entry.id, comment: a.entry.comment, keys: a.entry.keys,
    via: a.via, position: a.entry.position, chars: a.entry.content.length,
  })));
});

// ---- regex scripts --------------------------------------------------------

/** A script as the API hands it out: where it lives, and whether it is running now. */
type LiveScript = RegexScript & { presetId: string | null; presetName: string; active: boolean; position: number };

/**
 * The preset whose scripts are live. None while the table's built-in preset is
 * on, since that preset has no scripts and a story preset's scripts are aimed
 * at a story's output.
 */
function activePresetId(): string | null {
  if (tablePresetOn(getSettings())) return null;
  const p = db.query("SELECT id FROM presets WHERE is_active = 1 AND deleted_at IS NULL LIMIT 1").get() as
    | { id: string } | undefined;
  return p?.id ?? null;
}

/**
 * Every live script, in list order. Read on each assembly rather than cached:
 * a script you have just switched off should stop applying to the next reply,
 * not to the one after a restart.
 *
 * `active` is whether it runs at all right now: shared scripts always do, and
 * a preset's own only while that preset is the one in use. Switching presets
 * therefore brings each one's scripts with it without anything being copied
 * or toggled — a script's own on/off switch is left exactly as the person set
 * it.
 */
/**
 * A message as a background reader reads it (A11): the scripts chosen for that reader, and only those. `depth` is
 * from the end of what it reads, the newest 0. No script names a reader unless the user chose it.
 */
function readAs(system: BackgroundSystem, m: { role?: string; content?: string | null }, depth = 0): string {
  const text = String(m.content ?? "");
  const mine = liveScripts().filter((r) => r.active && r.enabled && r.systems.includes(system));
  if (!mine.length) return text;
  return applyForSystem(text, mine, system, m.role === "user" ? PLACEMENT.userInput : PLACEMENT.aiOutput, depth);
}

function liveScripts(): LiveScript[] {
  const rows = db
    .query(`SELECT r.*, p.name AS preset_name, p.deleted_at AS preset_gone FROM regex_scripts r
            LEFT JOIN presets p ON p.id = r.preset_id
            WHERE r.deleted_at IS NULL ORDER BY r.position, r.created_at`)
    .all() as any[];
  const current = activePresetId();
  return rows.flatMap((r) => {
    try {
      return [{
        ...normaliseScript(JSON.parse(r.script), r.source),
        id: r.id,
        enabled: !!r.enabled,
        presetId: r.preset_id ?? null,
        presetName: r.preset_id ? String(r.preset_name ?? "") : "",
        active: !r.preset_id || (r.preset_id === current && !r.preset_gone),
        position: r.position,
      }];
    } catch {
      return [];
    }
  });
}

const nextScriptPosition = () =>
  ((db.query("SELECT MAX(position) AS n FROM regex_scripts WHERE deleted_at IS NULL").get() as any)?.n ?? -1) + 1;

/**
 * Stores one, keeping SillyTavern's own id so a re-import updates in place.
 *
 * With a preset, the script is bound to it — unless the same script is
 * already here and shared, in which case it stays shared: binding it as well
 * would leave it running twice whenever that preset is on. If it is already
 * bound to some other preset that is still around, the newcomer is a copy of
 * its own rather than a theft from the first.
 */
function saveScript(raw: any, source: string, position: number, presetId: string | null = null) {
  let script = normaliseScript(raw, source);
  const existing = db.query(
    `SELECT r.id, r.preset_id, r.deleted_at, p.deleted_at AS preset_gone FROM regex_scripts r
     LEFT JOIN presets p ON p.id = r.preset_id WHERE r.id = ?`,
  ).get(script.id) as any;
  const elsewhere = existing && !existing.deleted_at && existing.preset_id && existing.preset_id !== presetId &&
    !existing.preset_gone;
  if (existing && !elsewhere) {
    const keepShared = !existing.deleted_at && !existing.preset_id;
    db.query("UPDATE regex_scripts SET name = ?, script = ?, source = ?, preset_id = ?, deleted_at = NULL WHERE id = ?")
      .run(script.name, JSON.stringify(script), source, keepShared ? null : presetId, script.id);
    return script;
  }
  if (elsewhere) script = { ...script, id: crypto.randomUUID() };
  db.query(
    "INSERT INTO regex_scripts (id, name, script, enabled, source, position, created_at, preset_id) VALUES (?,?,?,?,?,?,?,?)",
  ).run(script.id, script.name, JSON.stringify(script), script.enabled ? 1 : 0, source, position, now(), presetId);
  return script;
}

/**
 * Pulls any regex scripts a preset carries. DEUS EX MACHINA and its kind ship
 * sixty of them inside `extensions.regex_scripts`, and half the preset does
 * not work without them — importing the preset and silently dropping them is
 * how you get a preset that "does nothing". They come in bound to the preset
 * they arrived with.
 */
function importScriptsFrom(json: any, source: string, presetId: string | null = null): number {
  const list = json?.extensions?.regex_scripts ?? json?.regex_scripts;
  if (!Array.isArray(list) || !list.length) return 0;
  const base = nextScriptPosition();
  list.forEach((r: any, i: number) => saveScript(r, source, base + i, presetId));
  return list.length;
}

/** A preset's own scripts, in SillyTavern's shape, for its export. */
function presetScripts(presetId: string): Record<string, unknown>[] {
  return liveScripts().filter((r) => r.presetId === presetId).map(scriptToSillyTavern);
}

/* ---- extensions -------------------------------------------------------------
   Other people's code, in two halves: `client` runs in the page, `server` runs
   around the prompt. See src/extensions.ts, which also explains why there is
   no sandbox and why that is stated rather than pretended otherwise. */

const liveExtensions = (): Extension[] =>
  (db.query("SELECT * FROM extensions WHERE deleted_at IS NULL ORDER BY position, created_at").all() as any[])
    .map((r) => normaliseExtension({ ...r, enabled: !!r.enabled }));

/**
 * Rolls dice for the composer.
 *
 * The frontend asks rather than rolling for itself, so there is one
 * implementation of what "2d6+3" means and one place the limits live. It also
 * means a roll you make and a roll a character makes are produced by the same
 * code, which is the least surprising way for a table to work.
 */
/**
 * Makes sure there is somebody to play with before the doors open.
 *
 * Called when entering tabletop mode. An empty library gets the narrator on
 * first run, but a library full of characters and no game master would open
 * onto a table with nobody sitting at it. Idempotent, and it respects a
 * deletion: see narratorMissing().
 */
api.post("/tabletop/narrator", (c) => {
  /*
   * A narrator that already exists is brought through the door rather than
   * made again.
   *
   * Every copy of Hearth from before the two libraries existed has its
   * Gamekeeper filed under 'story', and creating a second one for the table
   * would leave two identical narrators in the list with no way to tell which
   * was which. So the one that is here comes along.
   */
  const standing = db.query(
    "SELECT id, world FROM characters WHERE name = ? AND deleted_at IS NULL LIMIT 1",
  ).get(STARTER.name) as any;
  if (standing) {
    if (standing.world !== "both") {
      db.query("UPDATE characters SET world = 'both' WHERE id = ?").run(standing.id);
    }
    return c.json({ added: false, name: STARTER.name });
  }

  // Deleted on purpose stays deleted, here as everywhere.
  if (!narratorMissing(db)) return c.json({ added: false });
  db.query(
    `INSERT INTO characters
     (id, name, description, personality, scenario, first_message, avatar, created_at,
      mes_example, system_prompt, post_history, alternate_greetings, tags, creator, raw_card,
      world)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(uid(), STARTER.name, STARTER.description, STARTER.personality, STARTER.scenario,
        STARTER.first_message, "", now(), "", STARTER.system_prompt, "",
        JSON.stringify(STARTER.alternate_greetings), JSON.stringify(STARTER.tags),
        STARTER.creator, "", "both");
  return c.json({ added: true, name: STARTER.name });
});

/* ---- character sheets -------------------------------------------------------
   Tabletop mode's other half. A sheet belongs to whoever it is for — a persona
   for the player, a character for anyone the narrator makes — and goes into
   the prompt so the narrator works from the numbers rather than from what it
   remembers deciding. See src/tabletop.ts. */

function sheetFor(ownerId: string | null | undefined): Sheet | null {
  if (!ownerId) return null;
  const row = db.query("SELECT sheet FROM sheets WHERE owner_id = ? AND deleted_at IS NULL").get(ownerId) as any;
  if (!row) return null;
  try { return normaliseSheet(JSON.parse(row.sheet)); } catch { return null; }
}

function saveSheet(ownerId: string, kind: string, sheet: Sheet) {
  db.query(
    `INSERT INTO sheets (owner_id, owner_kind, sheet, updated_at) VALUES (?,?,?,?)
     ON CONFLICT(owner_id) DO UPDATE SET sheet = excluded.sheet, updated_at = excluded.updated_at, deleted_at = NULL`,
  ).run(ownerId, kind, JSON.stringify(sheet), now());
}

/** The classes on offer, for the chooser. */
/*
 * The classes on offer, which are now rows rather than a constant — the
 * shipped six seeded alongside anything written since, so there is one list
 * rather than "ours" and "yours".
 */
api.get("/tabletop/classes", (c) => c.json(kitsOf("class")));
api.get("/tabletop/races", (c) => c.json(kitsOf("race")));

/*
 * And tabletop.ts is told where classes live now, so that rolling a Warden
 * makes a Warden and — the quieter half — reading one back does not turn it
 * into a Fighter.
 */
provideClasses((id) => {
  const k = kitById(id);
  return k && k.kind === "class" ? (k as any) : null;
});
provideRaces((id) => raceForPrompt(id ? kitById(id) : null));
// ---- classes and races ----------------------------------------------------

/**
 * Six classes in the code was fine for a first evening and wrong for a
 * campaign: everybody's table has a thing in it nobody else's has. These are
 * rows now, the shipped ones seeded alongside anything you write, so the game
 * offers you one list rather than "ours" and "yours".
 */
const RACES_ON_FIRST_RUN = [
  { id: "human", name: "Human", blurb: "Adaptable, everywhere, and rarely the strangest thing in the room.",
    bonus: { con: 1, cha: 1 },
    traits: ["They are found in most places and belong to none of them particularly."] },
  { id: "dwarf", name: "Dwarf", blurb: "Built low and patient, and hard to move once decided.",
    bonus: { con: 2, str: 1, dex: -1 },
    traits: ["They see in the dark as well as most people see at dusk.",
             "Stone and metalwork tell them things other people have to be told."] },
  { id: "elf", name: "Elf", blurb: "Long-lived enough to be unhurried about nearly everything.",
    bonus: { dex: 2, int: 1, con: -1 },
    traits: ["They do not sleep so much as stop paying attention for a few hours.",
             "They remember conversations that everyone else has forgotten happened."] },
  { id: "halfling", name: "Halfling", blurb: "Small, lucky, and consistently underestimated.",
    bonus: { dex: 2, cha: 1, str: -1 },
    traits: ["They are easy to overlook, and have made a habit of it.",
             "Their luck is not magic, but it is remarked upon."] },
  { id: "tiefling", name: "Tiefling", blurb: "Somebody's old bargain, still being paid off in the face.",
    bonus: { cha: 2, int: 1, wis: -1 },
    traits: ["Fire does not trouble them, and they are quietly used to that being noticed.",
             "Strangers decide something about them before they have spoken.",
             "The bargain was not theirs. Everyone assumes it was."] },
];

/** The definition of a built-in class or race, by id, as Hearth ships it; null for anything else. */
function builtinKit(id: string): Kit | null {
  for (const [kind, source] of [["class", CLASSES], ["race", RACES_ON_FIRST_RUN]] as const) {
    for (const raw of source) {
      const kit = normaliseKit({ ...raw, kind, builtin: true });
      if (kit.id === id) return kit;
    }
  }
  return null;
}

function seedKits() {
  /*
   * One at a time, and only ones this database has never heard of.
   *
   * All-or-nothing on an empty table meant a built-in added later never
   * reached anybody who had already run the app once — which is how the chain
   * ended up with a horned pip and no Tiefling behind it. Checked against
   * every row *including* the soft-deleted ones, so a built-in you have
   * thrown away stays thrown away rather than coming back each restart.
   */
  const known = db.query("SELECT id FROM kits WHERE id = ?");
  const ins = db.query(
    "INSERT INTO kits (id, kind, name, data, builtin, position, created_at) VALUES (?,?,?,?,1,?,?)",
  );
  const place = db.query("SELECT ifnull(MAX(position), -1) p FROM kits WHERE kind = ?");

  for (const [kind, source] of [["class", CLASSES], ["race", RACES_ON_FIRST_RUN]] as const) {
    for (const raw of source) {
      const kit = normaliseKit({ ...raw, kind, builtin: true });
      if (known.get(kit.id)) continue;
      const at = ((place.get(kind) as any).p ?? -1) + 1;
      ins.run(kit.id, kind, kit.name, JSON.stringify(kit), at, now());
    }
  }
}

/** Everything of one kind, in order, built-ins and yours together. */
function kitsOf(kind: "class" | "race"): Kit[] {
  seedKits();
  return (db.query(
    "SELECT data FROM kits WHERE kind = ? AND deleted_at IS NULL ORDER BY position, created_at",
  ).all(kind) as any[]).map((r) => {
    try { return normaliseKit(JSON.parse(r.data)); } catch { return null; }
  }).filter(Boolean) as Kit[];
}

function kitById(id: string): Kit | null {
  seedKits();
  const row = db.query("SELECT data FROM kits WHERE id = ? AND deleted_at IS NULL").get(id) as any;
  if (!row) return null;
  try { return normaliseKit(JSON.parse(row.data)); } catch { return null; }
}

api.get("/kits", (c) => {
  const kind = c.req.query("kind") === "race" ? "race" : "class";
  return c.json(kitsOf(kind));
});

api.post("/kits", async (c) => {
  const kit = normaliseKit(await c.req.json().catch(() => ({})));
  if (!kitWritten(kit)) {
    return c.json({ error: "Give it a name and at least one thing that makes it itself." }, 400);
  }
  /*
   * A name that is already taken gets a suffix rather than an error.
   *
   * Somebody importing a pack of six classes over a pack of five should end up
   * with eleven and a duplicate to tidy, not a failed import halfway through
   * and no way to tell which ones landed.
   */
  let id = kit.id;
  for (let n = 2; db.query("SELECT id FROM kits WHERE id = ?").get(id); n++) id = `${kit.id}-${n}`;

  const at = (db.query("SELECT ifnull(MAX(position), -1) p FROM kits WHERE kind = ?")
    .get(kit.kind) as any).p + 1;
  const saved = { ...kit, id, builtin: false };
  db.query("INSERT INTO kits (id, kind, name, data, builtin, position, created_at) VALUES (?,?,?,?,0,?,?)")
    .run(id, saved.kind, saved.name, JSON.stringify(saved), at, now());
  return c.json(saved);
});

api.put("/kits/:id", async (c) => {
  const before = kitById(c.req.param("id"));
  if (!before) return c.json({ error: "No such class or race." }, 404);
  const kit = normaliseKit({ ...before, ...(await c.req.json().catch(() => ({}))), id: before.id });
  if (!kitWritten(kit)) return c.json({ error: "There is nothing left in it." }, 400);
  // Editing a built-in makes it yours. It stays edited, and stops being
  // something the app claims to have provided.
  const saved = { ...kit, builtin: false };
  db.query("UPDATE kits SET name = ?, data = ?, builtin = 0 WHERE id = ?")
    .run(saved.name, JSON.stringify(saved), saved.id);
  return c.json(saved);
});

api.delete("/kits/:id", (c) => {
  const kit = kitById(c.req.param("id"));
  if (!kit) return c.json({ error: "No such class or race." }, 404);
  return softDelete("kits", [kit.id]);
});

/**
 * Back as it came with Hearth: a built-in class or race, edited, binned, or deleted for good. Anyone already playing
 * it keeps the sheet they have, as with an edit.
 */
api.post("/kits/:id/reset", (c) => {
  const original = builtinKit(c.req.param("id"));
  if (!original) return c.json({ error: "That one did not come with Hearth." }, 404);
  const row = db.query("SELECT id FROM kits WHERE id = ?").get(original.id);
  if (row) {
    db.query("UPDATE kits SET name = ?, data = ?, builtin = 1, deleted_at = NULL WHERE id = ?")
      .run(original.name, JSON.stringify(original), original.id);
  } else {
    seedKits();
  }
  return c.json(original);
});

/**
 * Importing a file somebody else made.
 *
 * Takes one, or an array, or the shape this exports — so a pack and a single
 * class are the same button. Each is normalised on the way in, and one bad
 * entry is skipped rather than failing the lot: an import that refuses six
 * good classes because the seventh has a typo is an import nobody uses twice.
 */
api.post("/kits/import", async (c) => {
  const body = await c.req.json().catch(() => null);
  const raw = Array.isArray(body) ? body
    : Array.isArray(body?.kits) ? body.kits
    : body ? [body] : [];
  if (!raw.length) return c.json({ error: "There was nothing in that file." }, 400);

  const added: Kit[] = [];
  const skipped: string[] = [];
  for (const one of raw.slice(0, 200)) {
    const kit = normaliseKit(one);
    if (!kitWritten(kit)) { skipped.push(kit.name); continue; }
    let id = kit.id;
    for (let n = 2; db.query("SELECT id FROM kits WHERE id = ?").get(id); n++) id = `${kit.id}-${n}`;
    const at = (db.query("SELECT ifnull(MAX(position), -1) p FROM kits WHERE kind = ?")
      .get(kit.kind) as any).p + 1;
    const saved = { ...kit, id, builtin: false };
    db.query("INSERT INTO kits (id, kind, name, data, builtin, position, created_at) VALUES (?,?,?,?,0,?,?)")
      .run(id, saved.kind, saved.name, JSON.stringify(saved), at, now());
    added.push(saved);
  }
  return c.json({ added: added.length, skipped, kits: added });
});

/** Everything, as a file to hand somebody. */
api.get("/kits/export", (c) =>
  c.json({ hearth: "kits", version: 1, kits: [...kitsOf("class"), ...kitsOf("race")] }));

api.get("/tabletop/difficulties", (c) =>
  c.json(LEVELS.map(({ id, name, blurb, dc }) => ({ id, name, blurb, dc }))));

/* ---- what the game is about -------------------------------------------------
   Asked once, at the top of a new game, straight after the memory book — see
   src/campaigns.ts for why a table needs somebody to have done the reading. */

api.get("/campaigns", (c) => c.json(CAMPAIGNS));

/** One dreamed up on the spot, for the button on the storybook page. */
api.get("/campaigns/dream", (c) => c.json(dreamCampaign()));

/**
 * A few words, written out properly.
 *
 * The die gives you one of Hearth's; this gives you yours. One short call on
 * whatever provider is already configured — the same one the chats use, so
 * there is no second key to set up and no surprise about who is being paid.
 */
api.post("/campaigns/write", async (c) => {
  const { seed, length } = await c.req.json().catch(() => ({}));
  const idea = String(seed ?? "").trim().slice(0, 600);
  if (!idea) return c.json({ error: "Write a few words first." }, 400);

  const s = getSettings();
  let text = "";
  try {
    for await (const chunk of generate({
      ...connectionFrom(s),
      model: s.model,
      system: WRITE_SYSTEM,
      messages: [{ role: "user", content: writePrompt(idea, length) }],
      // Warm enough to be worth reading, short enough to be cheap, and never
      // streamed: nothing can use half of this.
      sampling: { temperature: 0.95, maxTokens: 600, topP: 1, minP: 0,
                  repetitionPenalty: 1, frequencyPenalty: 0, presencePenalty: 0,
                  stream: false, reasoningEffort: "off" },
    })) {
      if (chunk.kind === "text") text += chunk.text;
    }
  } catch (err: any) {
    return c.json({ error: err?.message ?? "The model could not be reached." }, 502);
  }

  const written = parseWritten(text, length);
  if (!looksWritten(written)) {
    return c.json({ error: "The model did not write a campaign. Try saying a little more." }, 502);
  }
  return c.json({ campaign: normaliseCampaign(written) });
});

/**
 * A campaign out of a memory book.
 *
 * You have already written the world down. Starting a game in it should not
 * mean typing it all out again in a box, so the book becomes the idea and the
 * same ghostwriter turns it into a brief — and the book comes with it, bound
 * to the campaign, because a game set in a world you wrote should have that
 * world in its context without you going and ticking it.
 */
api.post("/campaigns/from-book", async (c) => {
  const { book_id, length } = await c.req.json().catch(() => ({}));
  const book = db.query("SELECT * FROM lorebooks WHERE id = ? AND deleted_at IS NULL")
    .get(String(book_id ?? "")) as any;
  if (!book) return c.json({ error: "No such lorebook." }, 404);

  let entries: any[] = [];
  try { entries = JSON.parse(book.entries ?? "[]"); } catch { entries = []; }
  if (!bookIsUsable(entries)) {
    return c.json({ error: "That book has nothing written in it yet." }, 400);
  }

  const idea = seedFromBook(book.name, entries);
  const s = getSettings();
  let text = "";
  try {
    for await (const chunk of generate({
      ...connectionFrom(s),
      model: s.model,
      system: WRITE_SYSTEM,
      messages: [{ role: "user", content: writePrompt(idea, length) }],
      sampling: { temperature: 0.95, maxTokens: 600, topP: 1, minP: 0,
                  repetitionPenalty: 1, frequencyPenalty: 0, presencePenalty: 0,
                  stream: false, reasoningEffort: "off" },
    })) {
      if (chunk.kind === "text") text += chunk.text;
    }
  } catch (err: any) {
    return c.json({ error: err?.message ?? "The model could not be reached." }, 502);
  }

  const written = parseWritten(text, length);
  if (!looksWritten(written)) {
    return c.json({ error: "The model did not write a campaign from that book." }, 502);
  }
  // Bound, not merely mentioned: the point of starting here is that the world
  // is already written and should be in the prompt without being asked for.
  const campaign = normaliseCampaign({ ...written, books: [book.id] });
  return c.json({ campaign });
});

/**
 * The room follows the story, if you have asked it to.
 *
 * When the narrator moves the scene it has just described what the place
 * sounds and looks like, and nothing was reading that: a game walking from a
 * tavern into a storm sounded identical in both. This reads it.
 *
 * Off unless switched on, and picking only from wallpapers already in your own
 * folder — it does not fetch one, generate one, or invent one. That limit is
 * deliberate and not negotiable: nobody's wallpapers get messed with, and a
 * room that silently redecorates is worse than one that does not, because you
 * cannot tell whether you did it.
 *
 * A weak match changes nothing. See scenery.ts.
 */
function readdirSyncSafe(dir: string): string[] {
  try { return require("node:fs").readdirSync(dir) as string[]; } catch { return []; }
}

function dressTheScene(chatId: string, where: string) {
  const s = getSettings();
  if (s.scene_follows !== "1") return;

  const sound = soundFor(where);
  if (sound) { db.query("UPDATE chats SET ambience = ? WHERE id = ?").run(sound, chatId); mediaChanged(chatId); }

  let files: string[] = [];
  try {
    // Only real pictures, and only the ones already here.
    files = readdirSyncSafe(WALLS).filter((f) => /\.(png|jpe?g|webp|gif|avif)$/i.test(f));
  } catch { files = []; }
  const paper = wallpaperFor(where, files);
  if (paper) {
    db.query("UPDATE chats SET wallpaper = ? WHERE id = ?")
      .run(`/uploads/wallpapers/${paper}`, chatId);
  }
}

function campaignIn(chatId: string): Campaign | null {
  const row = db.query("SELECT campaign FROM chats WHERE id = ?").get(chatId) as any;
  if (!row?.campaign) return null;
  try { return normaliseCampaign(JSON.parse(row.campaign)); } catch { return null; }
}

/**
 * Settling on one — or on none, which is a real answer and is remembered as
 * firmly as any other.
 */
api.put("/chats/:id/campaign", async (c) => {
  const chatId = c.req.param("id");
  if (!db.query("SELECT id FROM chats WHERE id = ?").get(chatId)) {
    return c.json({ error: "Chat not found." }, 404);
  }
  const body = await c.req.json().catch(() => ({}));
  // A prefab arrives by name; the storybook arrives whole. Either way what is
  // stored is the campaign, so editing a prefab afterwards is possible and
  // changing the prefab later cannot rewrite somebody's running game.
  const chosen = body.id ? campaignById(String(body.id)) : null;
  const campaign = normaliseCampaign(chosen ? { ...chosen, ...body.edits } : body.campaign);

  db.query("UPDATE chats SET campaign = ?, campaign_asked = 1 WHERE id = ?")
    .run(campaign ? JSON.stringify(campaign) : "", chatId);

  /*
   * Books the game asked for, bound to the game.
   *
   * Replaced rather than added to, so choosing again in the storybook is not a
   * way to accumulate every book you ever considered — and scoped to the chat,
   * which is the existing mechanism and means nothing here is special.
   */
  db.query("DELETE FROM lorebook_links WHERE scope = 'chat' AND target_id = ?").run(chatId);
  for (const bookId of campaign?.books ?? []) {
    if (!db.query("SELECT id FROM lorebooks WHERE id = ? AND deleted_at IS NULL").get(bookId)) continue;
    db.query("INSERT INTO lorebook_links (id, book_id, scope, target_id) VALUES (?,?,?,?)")
      .run(uid(), bookId, "chat", chatId);
  }
  return c.json({ campaign });
});

api.get("/sheets/:ownerId", (c) => {
  const sheet = sheetFor(c.req.param("ownerId"));
  return c.json({ sheet });
});

/** Makes one: pick a class, and either roll for it or take the even spread. */
api.post("/sheets/:ownerId/roll", async (c) => {
  const { klass, race, how, kind } = await c.req.json().catch(() => ({}));
  const sheet = makeSheet(String(klass ?? ""), how === "array" ? "array" : "roll");
  if (!sheet) return c.json({ error: "No such class." }, 400);
  const withRace = dressWithRace(sheet, String(race ?? ""));
  saveSheet(c.req.param("ownerId"), String(kind ?? "persona"), withRace);
  return c.json({ sheet: withRace });
});

/**
 * A race's contribution, applied after the class has rolled.
 *
 * After, never before: rolling against a total that already includes the bonus
 * is how a +2 becomes a +2 *and* a better roll, and then a Dwarf Fighter is
 * not a Fighter who is a Dwarf, it is a better Fighter. The hit points are
 * recomputed because constitution may have moved, and the character is given
 * the same fraction of health they had rather than being quietly healed.
 */
function dressWithRace(sheet: Sheet, raceId: string): Sheet {
  const race = raceId ? kitById(raceId) : null;
  if (!race || race.kind !== "race") return sheet;
  const abilities = applyRace(sheet.abilities, race);
  const conBefore = modifier(sheet.abilities.con);
  const conAfter = modifier(abilities.con);
  const maxHp = Math.max(1, sheet.maxHp + (conAfter - conBefore));
  return {
    ...sheet,
    race: race.id,
    abilities,
    maxHp,
    hp: Math.max(1, Math.round(maxHp * (sheet.hp / Math.max(1, sheet.maxHp)))),
  };
}

/** Editing one by hand — damage taken, something picked up, a note. */
api.put("/sheets/:ownerId", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const sheet = normaliseSheet(body.sheet ?? body);
  if (!sheet) return c.json({ error: "That is not a sheet." }, 400);
  saveSheet(c.req.param("ownerId"), String(body.kind ?? "persona"), sheet);
  return c.json({ sheet });
});

/**
 * Rolls a check the player asked for, rather than one the narrator asked for.
 *
 * Same code and same sheet as [[check: dex]] in a reply — pressing your own
 * Dexterity on the sheet and being told to roll it by the story should not be
 * two different dice.
 */
api.post("/sheets/:ownerId/check", async (c) => {
  // `chat` is optional: pressing an ability on the sheet with no chat open is
  // a legitimate thing to do and there is nowhere to file the result.
  const { ability, chat } = await c.req.json().catch(() => ({}));
  const key = String(ability ?? "").toLowerCase() as Ability;
  if (!(key in ABILITY_NAMES)) return c.json({ error: "No such ability." }, 400);
  const sheet = sheetFor(c.req.param("ownerId"));
  if (!sheet) return c.json({ error: "No sheet to roll against." }, 400);
  const check = abilityCheck(sheet, key);
  if (chat) {
    logRoll(String(chat), "check", `${ABILITY_NAMES[key]} check`,
            describeCheck(check), check.total, whoAmI().name);
  }
  return c.json({ check, text: describeCheck(check) });
});

api.delete("/sheets/:ownerId", (c) => {
  // To the bin (I-D15). A new sheet made for them before it is put back replaces it.
  return softDelete("sheets", [c.req.param("ownerId")]);
});

/* ---- the people and places a narrator invents -------------------------------
   The other half of the bracket protocol: dice and checks let a narrator ask
   Hearth to settle something, and these let it ask Hearth to *keep* something.
   Parsing lives in src/verbs.ts, where it is tested without a database; the
   database is here, because that is what a side effect is. */


/**
 * Someone the Steward found the story naming, into the running cast — the one list of people the story has met or
 * knows of. Not a second registry: the same rows the narrator's [[npc:]] marks make, marked as the Steward's and tied
 * to the message, so a swipe or an edit takes them back. Someone already in it is left as they are, except that
 * someone known of who is now here has been met. Someone the user put away stays away.
 */
function castPerson(chatId: string, claim: { name: string; who: string; here: boolean; message_id: string }) {
  const row = db.query("SELECT id, brief, seen, deleted_at FROM npcs WHERE chat_id = ? AND name = ? COLLATE NOCASE AND parked = 0 ORDER BY deleted_at IS NOT NULL LIMIT 1")
    .get(chatId, claim.name) as any;
  if (row) {
    if (row.deleted_at) return;
    if (claim.here && !row.seen) db.query("UPDATE npcs SET seen = 1 WHERE id = ?").run(row.id);
    const r = reconcileBrief(claim.name, row.brief, claim.who, authoritativeText(chatId));
    if (r.brief !== String(row.brief ?? "").trim()) db.query("UPDATE npcs SET brief = ? WHERE id = ?").run(r.brief, row.id);
    return;
  }
  const who = reconcileBrief(claim.name, "", claim.who, authoritativeText(chatId)).brief;
  db.query("INSERT INTO npcs (id, chat_id, name, brief, avatar, created_at, source, message_id, seen, character_id) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .run(uid(), chatId, claim.name, who, null, now(), "steward", claim.message_id, claim.here ? 1 : 0, null);
  resolveIdentity(chatId, claim.name);
}

/**
 * Links a story person to a library card when this story's evidence says it is them (src/identity.ts, D-0019).
 * Only people with no link yet (character_id NULL — '' is the user's "not a card"). Returns the card linked, or null.
 */
function resolveIdentity(chatId: string, name: string): string | null {
  const npc = db.query("SELECT id, brief FROM npcs WHERE chat_id = ? AND name = ? COLLATE NOCASE AND character_id IS NULL AND parked = 0 LIMIT 1").get(chatId, name) as any;
  if (!npc) return null;
  const chat = db.query("SELECT character_id, persona_id FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return null;
  const room = [chat.character_id, ...(db.query("SELECT character_id FROM chat_members WHERE chat_id = ?").all(chatId) as any[]).map((r) => r.character_id)]
    .filter(Boolean) as string[];
  const cands = (db.query(`SELECT id, name, description, personality, scenario FROM characters
      WHERE lower(trim(name)) = lower(trim(?)) AND deleted_at IS NULL`).all(name) as any[]).filter((c) => !room.includes(c.id));
  if (!cands.length) return null;
  const roomCards = room.map((id) => db.query("SELECT name, description, personality, scenario FROM characters WHERE id = ?").get(id) as any).filter(Boolean);
  const persona = chat.persona_id ? db.query("SELECT name, description FROM personas WHERE id = ?").get(chat.persona_id) as any : null;
  const booksOf = (scope: string, ids: string[]) => ids.length
    ? (db.query(`SELECT DISTINCT book_id FROM lorebook_links WHERE scope = ? AND target_id IN (${ids.map(() => "?").join(",")})`).all(scope, ...ids) as any[]).map((r) => r.book_id)
    : [];
  const books = [...new Set([...booksOf("chat", [chatId]), ...booksOf("character", room)])];
  const loreText = books.map((b) => {
    const row = db.query("SELECT entries FROM lorebooks WHERE id = ? AND deleted_at IS NULL").get(b) as any;
    try { return (JSON.parse(row?.entries ?? "[]") as any[]).map((e) => `${(e.keys ?? []).join(" ")} ${e.content ?? ""}`).join("\n"); } catch { return ""; }
  }).join("\n");
  const story: Story = {
    roomNames: [...roomCards.map((c) => String(c.name)), persona?.name ?? ""],
    roomText: [...roomCards.map((c) => `${c.description}\n${c.personality}\n${c.scenario}`), persona?.description ?? ""].join("\n"),
    books, loreText,
  };
  const verdict = decideIdentity(cands.map((c) => ({
    id: c.id, name: c.name, text: `${c.description}\n${c.personality}\n${c.scenario}`,
    books: booksOf("character", [c.id]),
    sharedChat: !!room.length && !!db.query(`SELECT 1 FROM chats h WHERE h.id != ? AND (h.character_id = ? OR EXISTS (SELECT 1 FROM chat_members m WHERE m.chat_id = h.id AND m.character_id = ?))
        AND (h.character_id IN (${room.map(() => "?").join(",")}) OR EXISTS (SELECT 1 FROM chat_members m2 WHERE m2.chat_id = h.id AND m2.character_id IN (${room.map(() => "?").join(",")}))) LIMIT 1`)
      .get(chatId, c.id, c.id, ...room, ...room),
  })), story, String(npc.brief ?? ""));
  if (!verdict.id) return null;
  db.query("UPDATE npcs SET character_id = ? WHERE id = ? AND character_id IS NULL").run(verdict.id, npc.id);
  return verdict.id;
}

/**
 * Who someone is, for whoever has to play them offstage: their own card if they are in the room; the card the cast
 * links them to; else the few words the story gave when they were met — Lord Leyton is "Yvenna's father, lord of the
 * Hightower", not a blank the model fills from what a name suggests; and only then a card by that name, as before.
 */
function cardOf(chatId: string, who: string): { description: string; personality: string } | null {
  const pick = (id: string | null) => id ? db.query("SELECT description, personality FROM characters WHERE id = ?").get(id) as any : null;
  const member = db.query(
    `SELECT ch.id FROM characters ch WHERE ch.name = ? AND (ch.id = (SELECT character_id FROM chats WHERE id = ?)
       OR ch.id IN (SELECT character_id FROM chat_members WHERE chat_id = ?)) LIMIT 1`).get(who, chatId, chatId) as any;
  const npc = db.query("SELECT id, brief, character_id FROM npcs WHERE chat_id = ? AND name = ? COLLATE NOCASE AND deleted_at IS NULL AND parked = 0 LIMIT 1").get(chatId, who) as any;
  const card = pick(member?.id ?? null) ?? pick(npc?.character_id ?? null);
  if (card) return { description: String(card.description ?? ""), personality: String(card.personality ?? "") };
  // No card found by name alone (R3): a library holds people from many stories. The story's own evidence may link one.
  if (npc && npc.character_id === null) {
    const id = resolveIdentity(chatId, who);
    const found = pick(id);
    if (found) return { description: String(found.description ?? ""), personality: String(found.personality ?? "") };
  }
  if (npc && String(npc.brief ?? "").trim()) return { description: String(npc.brief), personality: "" };
  return null;
}


/** Everyone this game has met, oldest first — the order they walked in. */
function npcsIn(chatId: string) {
  return db.query(
    "SELECT * FROM npcs WHERE chat_id = ? AND deleted_at IS NULL AND parked = 0 ORDER BY created_at",
  ).all(chatId) as any[];
}

/**
 * Does what the narrator asked for, and rewrites the reply to what happened.
 *
 * Only in tabletop mode. In a story chat a model that has learnt the notation
 * would start casting the scene — and someone talking to one character does
 * not want a sidebar filling up with everyone that character mentions.
 *
 * Naming somebody twice does not make two of them. It cannot: the narrator
 * will write [[npc: Marla]] again the moment Marla says anything, and a
 * second row would be a second Marla with the same face and half the history.
 * So a name already in this game is a reference to the person, not a new one —
 * though a later, fuller description does update her, since the narrator
 * learning more about its own character is exactly what should be kept.
 */
/**
 * How many alternates a tabletop reply may have, beyond the one it got.
 *
 * Clamped rather than trusted: the setting is a number in a text column and
 * ten is the top of it, so a hand-edited row cannot buy back the unlimited
 * swipes the mode exists to remove.
 */
export const MAX_TABLE_SWIPES = 10;

export function swipeAllowance(): number {
  const n = Number(getSettings().tabletop_swipes);
  if (!Number.isFinite(n)) return 3;
  return Math.max(0, Math.min(MAX_TABLE_SWIPES, Math.round(n)));
}

/* ---- the roll log -----------------------------------------------------------
   Every table keeps one, and for the same reason: it is the only proof a
   player has that the dice were not quietly decided by whoever is narrating.
   Hearth's dice were already honest — rolled server-side, never by the model —
   but "trust me" is not evidence and a scrollback is. */

export function logRoll(
  chatId: string,
  kind: "dice" | "check" | "attack" | "initiative",
  label: string,
  detail: string,
  total: number,
  who = "",
) {
  if (!chatId) return;
  db.query(
    "INSERT INTO rolls (id, chat_id, kind, label, detail, total, who, created_at) VALUES (?,?,?,?,?,?,?,?)",
  ).run(uid(), chatId, kind, label.slice(0, 80), detail.slice(0, 200), Math.round(total), who.slice(0, 60), now());
}

api.get("/chats/:id/rolls", (c) =>
  c.json(db.query(
    "SELECT * FROM rolls WHERE chat_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 200",
  ).all(c.req.param("id"))),
);

/** The fight this chat is in the middle of, if it is in the middle of one. */
function fightIn(chatId: string): Fight | null {
  const row = db.query("SELECT fight FROM chats WHERE id = ?").get(chatId) as any;
  if (!row?.fight) return null;
  try { return normaliseFight(JSON.parse(row.fight)); } catch { return null; }
}

function saveFight(chatId: string, fight: Fight | null) {
  db.query("UPDATE chats SET fight = ? WHERE id = ?")
    .run(fight ? JSON.stringify(fight) : "", chatId);
}

/**
 * The player as a combatant: their name, their sheet's health, their reflexes.
 *
 * Null when there is no sheet, and a fight with no player row is still a
 * fight — a narrator describing two wolves tearing into each other should not
 * be refused because nobody has rolled a character yet.
 */
function playerInFight(playerId: string | null | undefined) {
  const sheet = playerId ? sheetFor(playerId) : null;
  if (!sheet) return null;
  const row = db.query("SELECT name FROM personas WHERE id = ?").get(playerId!) as any;
  return {
    name: row?.name || getSettings().persona_name || "You",
    hp: sheet.hp,
    maxHp: sheet.maxHp,
    initiativeBonus: modifier(sheet.abilities.dex),
    sheet: { owner: playerId!, kind: "persona" },
  };
}

/**
 * Everyone who fights: the host's character, and each guest at this chat's
 * table who is actually there and has a sheet. A guest without a sheet has no
 * hit points to track and stays out, as the host would without one.
 */
function partyInFight(chatId: string, hostPersonaId: string | null | undefined) {
  const party: NonNullable<ReturnType<typeof playerInFight>>[] = [];
  const host = playerInFight(hostPersonaId);
  if (host) party.push(host);
  const share = db.query("SELECT id FROM shares WHERE chat_id = ? AND open = 1 LIMIT 1").get(chatId) as any;
  if (share) {
    for (const p of seatOrder(share.id)) {
      if (p.id === HOST_SEAT) continue;
      const sheet = sheetFor(p.id);
      if (!sheet) continue;
      party.push({
        name: p.name, hp: sheet.hp, maxHp: sheet.maxHp,
        initiativeBonus: modifier(sheet.abilities.dex),
        sheet: { owner: p.id, kind: "player" },
      });
    }
  }
  return party;
}

/**
 * A fight is over: everyone who fought is back to full.
 *
 * Without it hit points only ever went down — the sheet kept the last fight's
 * damage into the next one and the one after, with no rest in the game to put
 * it back. The story can still say somebody is hurt; the numbers start fresh.
 */
/**
 * Something the narrator marked, written into the chronicle now and tied to
 * its message once the reply has been saved — it has no id until then. See
 * tieNarration.
 */
function recordNarrated(chatId: string, fields: Record<string, unknown>) {
  const at = clockOf(calendarOf(chatId), chronicleOf(chatId));
  copyChronicle([normaliseChronicleEntry({
    day: at.day, minute: at.minute, ...fields, id: uid(), message_id: null, source: "narrator", created_at: now(),
  })], chatId);
}

/** The reply is saved: whatever the narrator marked in it now belongs to it. */
/**
 * Where the scene is, set by a message's words (I-D6): the chat's location, and a private "place" entry tied to that
 * message with the place it replaced — so the words taken back (swipe, edit, delete) take the place back with them.
 */
function placeFrom(chatId: string, where: string, source: "steward" | "narrator", messageId: string | null) {
  const was = String((db.query("SELECT location FROM chats WHERE id = ?").get(chatId) as any)?.location ?? "");
  copyChronicle([normaliseChronicleEntry({ id: uid(), kind: "place", title: where, source, message_id: messageId, visibility: "private",
    created_at: now(), data: { was } })], chatId);
  db.query("UPDATE chats SET location = ? WHERE id = ?").run(where, chatId);
}

/**
 * The place a message set, taken back: unless the location has moved on since (by hand, or by later words), it goes
 * back to the latest place still standing, else to what the first taken-back place replaced.
 */
function settlePlace(chatId: string, gone: ChronicleEntry[]) {
  if (!gone.length) return;
  const loc = String((db.query("SELECT location FROM chats WHERE id = ?").get(chatId) as any)?.location ?? "");
  if (!gone.some((g) => g.title === loc)) return;
  const standing = liveEntries(chronicleOf(chatId)).filter((e) => e.kind === "place").sort((a, b) => a.created_at - b.created_at).at(-1);
  const back = standing?.title ?? String(dataOf([...gone].sort((a, b) => a.created_at - b.created_at)[0]).was ?? "");
  db.query("UPDATE chats SET location = ? WHERE id = ?").run(back, chatId);
}

/** A take chosen again: if the place it set is the latest standing, the scene is there again. */
function placeReturned(chatId: string, messageId: string) {
  const standing = liveEntries(chronicleOf(chatId)).filter((e) => e.kind === "place").sort((a, b) => a.created_at - b.created_at).at(-1);
  if (standing && standing.message_id === messageId) db.query("UPDATE chats SET location = ? WHERE id = ?").run(standing.title, chatId);
}

function tieNarration(chatId: string, messageId: string, since: number) {
  db.query("UPDATE chronicle SET message_id = ? WHERE chat_id = ? AND source = 'narrator' AND message_id IS NULL AND created_at >= ?")
    .run(messageId, chatId, since);
  // So are the people its [[npc:]] marks brought in: swiped away, the reply takes them with it.
  db.query("UPDATE npcs SET message_id = ? WHERE chat_id = ? AND source = 'narrator' AND message_id IS NULL AND created_at >= ?")
    .run(messageId, chatId, since);
}

/**
 * Time a reply opens on: "Three days later, …", "The next morning, …".
 *
 * Read the moment the reply is saved, so a time skip moves the date at once
 * rather than whenever the Steward next reads (every so many messages, and
 * only with a model to read with). Only the opening clause, and only through
 * readSpan, which reads a plain span or nothing: "Some time later" and a
 * line of dialogue move nothing. Skipped where the narrator already marked
 * the time, so nothing is counted twice; recorded as the narrator's, so an
 * edit or a swipe of the reply takes it away with the words.
 */
export function openingClause(text: string): string {
  const start = String(text ?? "").replace(/^(?:\s|[*_>#~]|<[^>]*>)+/, "");
  if (/^["“'‘(\[]/.test(start)) return "";
  const clause = start.split(/[,.;:!?\n—–]/)[0]?.replace(/[*_~]/g, "").trim() ?? "";
  return clause.length <= 60 ? clause : "";
}

function openingTime(chatId: string, messageId: string, text: string) {
  if (getSettings().story_world === "0") return;
  const entries = chronicleOf(chatId);
  if (liveEntries(entries).some((e) => e.kind === "time" && e.message_id === messageId)) return;
  const said = openingClause(text);
  if (!said) return;
  const cal = calendarOf(chatId);
  const span = readSpan(cal, said, clockOf(cal, entries));
  if (!span) return;
  // A reply opening on the very skip the player's message just made ("Three days later," and "Three days later,")
  // is saying it again, not three more days.
  const before = db.query("SELECT m.id, m.role FROM messages m, messages me WHERE me.id = ? AND m.chat_id = me.chat_id AND (m.created_at < me.created_at OR (m.created_at = me.created_at AND m.rowid < me.rowid)) ORDER BY m.created_at DESC, m.rowid DESC LIMIT 1").get(messageId) as any;
  // Read against the clock as it stood before that skip: "The next morning," after the player's "The next morning,"
  // reads as a whole day from a clock already moved to morning, and the same twelve hours from where the player was.
  if (before?.role === "user") {
    const theirs = liveEntries(entries).filter((e) => e.kind === "time" && e.message_id === before.id);
    for (const e of theirs) {
      const prior = clockOf(cal, entries.filter((x) => x.id !== e.id));
      if (e.span === span || readSpan(cal, said, prior) === e.span) return;
    }
  }
  const t = now();
  recordNarrated(chatId, { kind: "time", span, title: said, day: null, minute: null });
  tieNarration(chatId, messageId, t);
}

/**
 * Time passing, by the narrator's word — and what it does to the party.
 *
 * Read by the calendar like every other span: "three days" moves the clock,
 * "a while" moves nothing and its brackets stay where they are. Then the
 * table's rules: a rest heals, and each night that passes eats a day of
 * rations (src/tabletop.ts, afterTime). Whoever healed gets the same hit
 * point chip a fight would give them, so the sheet and the story agree.
 */
function narrateTime(chatId: string, said: string, playerId?: string | null): string | null {
  const cal = calendarOf(chatId);
  const before = clockOf(cal, chronicleOf(chatId));
  const span = readSpan(cal, said, before);
  if (!span) return null;
  recordNarrated(chatId, { kind: "time", span, title: said, day: null, minute: null });
  const nights = later(cal, before, span).day - before.day;
  const marks = [`[[passed: ${said}]]`];
  for (const member of partyInFight(chatId, playerId)) {
    if (!member.sheet) continue;
    const sheet = sheetFor(member.sheet.owner);
    if (!sheet) continue;
    const after = afterTime(sheet, span, nights);
    if (after.healed || after.rations) saveSheet(member.sheet.owner, member.sheet.kind, after.sheet);
    if (after.healed) marks.push(`[[hp: ${member.name} +${after.healed}, ${after.sheet.hp}/${after.sheet.maxHp}]]`);
    if (after.rations) marks.push(`[[supplies: ${member.name} — ${after.rations}]]`);
  }
  return marks.join(" ");
}

/** A group the narrator named: put forward to the host, never made outright. */
function narrateFaction(chatId: string, name: string, brief: string): string | null {
  const entries = chronicleOf(chatId);
  const known = [...factionsOf(entries).map((f) => f.name), ...pending(entries).filter((e) => e.kind === "faction").map((e) => e.title)];
  if (known.some((n) => groupKey(n) === groupKey(name))) return `[[faction: ${name}]]`;
  const set = chargesNow();
  recordNarrated(chatId, {
    kind: "faction", subject: uid(), title: name, body: brief, proposed: true,
    data: { arms: withContrast(armsFromName(`${name} ${brief}`.trim(), set.ids)), members: [] },
  });
  return `[[faction: ${name}]]`;
}

/**
 * The party rose or fell in a faction's eyes: one step, whichever way the
 * narrator wrote it. A faction the chat does not have yet cannot be stood
 * with, and its brackets are left as written.
 */
function narrateStanding(chatId: string, who: string, way: string): string | null {
  const step = wayOf(way);
  const f = factionsOf(chronicleOf(chatId)).find((x) => groupKey(x.name) === groupKey(who));
  if (!step || !f) return null;
  recordNarrated(chatId, { kind: "standing", subject: f.key, amount: step * STANDING_STEP, title: f.name });
  return `[[standing: ${f.name} ${step > 0 ? "+" : "−"}${STANDING_STEP}]]`;
}

/** How far one mark moves the party's standing with a faction, on its -100 to 100 scale. */
const STANDING_STEP = 10;

function restoreAfterFight(fight: Fight | null) {
  for (const c of fight?.order ?? []) {
    if (!c.player || !c.sheet) continue;
    const sheet = sheetFor(c.sheet.owner);
    if (sheet && sheet.hp !== sheet.maxHp) saveSheet(c.sheet.owner, c.sheet.kind, { ...sheet, hp: sheet.maxHp });
  }
}

export function applyVerbs(chatId: string, text: string, playerId?: string | null): string {
  /*
   * Fights cannot be settled by reading words alone: initiative needs the
   * player's sheet and damage needs the fight already in progress, neither of
   * which src/verbs.ts is allowed to know about. So it hands them here.
   *
   * Anything this cannot answer comes back null and the brackets stay exactly
   * where the model put them — a [[hit: …]] with no fight running is a model
   * that got ahead of itself, and swallowing it would leave a reply quietly
   * missing a sentence.
   */
  const settle = (intent: Intent): string | null => {
    // Names and places settle themselves and never reach here; saying so is
    // what tells the compiler the rest of this function is about fights.
    if (intent.kind === "npc" || intent.kind === "scene") return null;

    // What the narrator says about the world goes into the chronicle.
    if (intent.kind === "time") return narrateTime(chatId, intent.said, playerId);
    if (intent.kind === "event") {
      recordNarrated(chatId, { kind: "event", title: intent.title });
      return `[[event: ${intent.title}]]`;
    }
    if (intent.kind === "faction") return narrateFaction(chatId, intent.name, intent.brief);
    if (intent.kind === "standing") return narrateStanding(chatId, intent.who, intent.way);

    if (intent.kind === "fight") {
      const fight = startFight(intent.foes, partyInFight(chatId, playerId));
      if (!fight) return null;
      saveFight(chatId, fight);
      logRoll(chatId, "initiative", "Initiative", describeInitiative(fight),
              fight.order[0]?.initiative ?? 0, fight.order[0]?.name ?? "");
      return `[[initiative: ${describeInitiative(fight)}]]`;
    }

    if (intent.kind === "endfight") {
      const ending = fightIn(chatId);
      if (!ending) return null;
      saveFight(chatId, null);
      restoreAfterFight(ending);
      return "[[fight over]]";
    }

    const fight = fightIn(chatId);
    if (!fight) return null;

    if (intent.kind === "turn") {
      const up = takeTurn(fight, intent.who);
      if (!up) return null;
      saveFight(chatId, fight);
      return `[[turn: ${up.name}]]`;
    }

    const who = hurt(fight, intent.who, intent.amount);
    if (!who) return null;
    saveFight(chatId, fight);

    /*
     * Damage to the player is damage to their sheet.
     *
     * This is the moment the whole tabletop apparatus pays for itself: the
     * narrator hit you for five, and the number on your sheet in the sidebar
     * went down by five, because they are the same number rather than two
     * accounts of it that drift apart over an evening.
     */
    const owner = who.sheet ?? (who.player && playerId ? { owner: playerId, kind: "persona" } : null);
    if (who.player && owner) {
      const sheet = sheetFor(owner.owner);
      if (sheet) saveSheet(owner.owner, owner.kind, { ...sheet, hp: who.hp });
    }

    const change = intent.amount < 0 ? `+${-intent.amount}` : `-${intent.amount}`;
    return `[[hp: ${who.name} ${change}, ${stateOf(who)}]]`;
  };

  const { text: out, intents } = resolveVerbs(text, settle);
  if (!intents.length) return out;

  for (const intent of intents) {
    if (intent.kind !== "npc" && intent.kind !== "scene") continue;
    if (intent.kind === "scene") {
      // The narrator's, with no message yet: tieNarration gives it the reply it was written in.
      placeFrom(chatId, intent.where, "narrator", null);
      dressTheScene(chatId, intent.where);
      continue;
    }
    const existing = db.query(
      "SELECT id, brief FROM npcs WHERE chat_id = ? AND name = ? COLLATE NOCASE AND deleted_at IS NULL AND parked = 0",
    ).get(chatId, intent.name) as any;
    if (existing) {
      const r = reconcileBrief(intent.name, existing.brief, intent.brief, authoritativeText(chatId), true);
      if (r.brief !== String(existing.brief ?? "").trim()) db.query("UPDATE npcs SET brief = ? WHERE id = ?").run(r.brief, existing.id);
      // Known of until now, and here at last.
      db.query("UPDATE npcs SET seen = 1 WHERE id = ?").run(existing.id);
      continue;
    }
    db.query(
      "INSERT INTO npcs (id, chat_id, name, brief, avatar, created_at, source, seen, character_id) VALUES (?,?,?,?,?,?,?,?,?)",
    ).run(uid(), chatId, intent.name, reconcileBrief(intent.name, "", intent.brief, authoritativeText(chatId)).brief, null, now(), "narrator", 1, null);
    resolveIdentity(chatId, intent.name);
  }

  /*
   * Nothing left standing ends it, whether or not the narrator says so.
   *
   * A model that has just described the last wolf dying will not always
   * remember to write [[fight: over]], and a fight left running is one that
   * keeps putting a table of corpses into every prompt afterwards. The mark
   * is appended rather than assumed, so the reply still says what happened.
   */
  const after = fightIn(chatId);
  if (after && foesDown(after)) {
    saveFight(chatId, null);
    restoreAfterFight(after);
    if (!out.includes("[[fight over]]")) return `${out.trimEnd()}\n\n[[fight over]]`;
  }
  return out;
}

/** Who a card is in which story: those linked to it, and same-named people first among the unlinked (D-0019). */
api.get("/characters/:id/people", (c) => {
  const ch = db.query("SELECT id, name FROM characters WHERE id = ? AND deleted_at IS NULL").get(c.req.param("id")) as any;
  if (!ch) return c.json({ error: "No such character." }, 404);
  const linked = db.query(`SELECT n.id, n.name, h.title chat_title FROM npcs n JOIN chats h ON h.id = n.chat_id
    WHERE n.character_id = ? AND n.deleted_at IS NULL AND n.parked = 0 ORDER BY n.created_at`).all(ch.id);
  const candidates = db.query(`SELECT n.id, n.name, h.title chat_title FROM npcs n JOIN chats h ON h.id = n.chat_id
    WHERE (n.character_id IS NULL OR n.character_id = '') AND n.deleted_at IS NULL AND n.parked = 0
    ORDER BY lower(n.name) = lower(?) DESC, h.updated_at DESC LIMIT 200`).all(ch.name);
  return c.json({ linked, candidates });
});

api.get("/chats/:id/npcs", (c) => {
  const id = c.req.param("id");
  const chat = db.query("SELECT location FROM chats WHERE id = ?").get(id) as any;
  return c.json({ npcs: npcsIn(id), location: chat?.location ?? "", fight: fightIn(id) });
});

/**
 * Calling a fight off by hand.
 *
 * The narrator ends one itself nearly always, and the auto-end catches the
 * rest — but a game that wandered off mid-scrap would otherwise carry a table
 * of half-dead wolves into every prompt forever, with no way to say enough.
 */
api.delete("/chats/:id/fight", (c) => {
  saveFight(c.req.param("id"), null);
  return c.json({ ok: true });
});

/**
 * Handing the turn to somebody yourself.
 *
 * The narrator moves the marker nearly always. This is for when it does not —
 * a reply that covered three combatants and named none of them leaves the
 * tracker a step behind, and being unable to nudge it would make the thing an
 * ornament rather than a tracker.
 */
api.put("/chats/:id/fight/turn", async (c) => {
  const chatId = c.req.param("id");
  const fight = fightIn(chatId);
  if (!fight) return c.json({ error: "No fight is happening." }, 400);
  const { name } = await c.req.json().catch(() => ({}));
  if (!takeTurn(fight, String(name ?? ""))) return c.json({ error: "Nobody by that name." }, 400);
  saveFight(chatId, fight);
  return c.json({ fight });
});

/** Editing one by hand: the narrator's first impression is not always right. */
api.put("/npcs/:id", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const cur = db.query("SELECT * FROM npcs WHERE id = ?").get(c.req.param("id")) as any;
  if (!cur) return c.json({ error: "No such person." }, 404);
  // Touched by hand, they are the user's: nothing automatic takes them away after this.
  if (b.character_id !== undefined) {
    // Linking is the user's word that this card is them; unlinking undoes it. Nothing links by itself.
    // Unlinked by the user is kept as '' — not a card, and not to be guessed again (D-0019).
    const to = b.character_id === null || b.character_id === "" ? "" : String(b.character_id);
    if (to && !db.query("SELECT 1 FROM characters WHERE id = ? AND deleted_at IS NULL").get(to))
      return c.json({ error: "No such card." }, 400);
    db.query("UPDATE npcs SET character_id = ? WHERE id = ?").run(to, c.req.param("id"));
  }
  db.query("UPDATE npcs SET name = ?, brief = ?, avatar = ?, source = 'user' WHERE id = ?").run(
    b.name !== undefined ? String(b.name).slice(0, 60) : cur.name,
    b.brief !== undefined ? String(b.brief).slice(0, 400) : cur.brief,
    b.avatar !== undefined ? String(b.avatar) : cur.avatar,
    c.req.param("id"),
  );
  return c.json(db.query("SELECT * FROM npcs WHERE id = ?").get(c.req.param("id")));
});

// Hidden rather than destroyed, like everything else here. Someone the party
// left behind three towns ago should stop crowding the prompt without being
// unmade — they may walk back in.
api.delete("/npcs/:id", (c) => {
  // Kept as the user's, hidden: so the Steward reading the story again does not bring back someone they put away.
  db.query("UPDATE npcs SET deleted_at = ?, source = 'user' WHERE id = ?").run(now(), c.req.param("id"));
  return c.json({ ok: true });
});

/** Where the party is, set by hand rather than by the story reaching it. */
api.put("/chats/:id/location", async (c) => {
  const { location } = await c.req.json().catch(() => ({}));
  db.query("UPDATE chats SET location = ? WHERE id = ?").run(
    String(location ?? "").slice(0, 160), c.req.param("id"));
  return c.json({ ok: true });
});

/**
 * The roll the moment calls for, decided rather than typed.
 *
 * At a table nobody says "one d twenty plus three" — the DM says roll for it
 * and you know which dice to pick up, because you were listening. Asking a
 * player to translate the last paragraph into notation is asking them to do
 * the bookkeeping the sheet exists to do for them.
 *
 * Three situations, in the order they beat each other:
 *
 *   1. A fight is happening, so this is a swing: a d20 and whichever of
 *      strength or dexterity you are actually better with.
 *   2. The narrator asked for something — by name, or by asking you to sneak,
 *      which is the same request without the word. That ability's check.
 *   3. Neither, so a plain d20 and no opinion about it.
 *
 * Story mode never reaches here; its die button still asks, because a chat
 * that is not a game has no situation to read.
 */
api.post("/chats/:id/roll", async (c) => {
  const chatId = c.req.param("id");
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  if (!chat) return c.json({ error: "Chat not found." }, 404);

  const me = whoAmI(chat.persona_id);
  const sheet = sheetFor(me.id);

  const last = db.query(
    "SELECT content FROM messages WHERE chat_id = ? AND role = 'assistant' ORDER BY created_at DESC, rowid DESC LIMIT 1",
  ).get(chatId) as any;

  const fight = fightIn(chatId);
  const inFight = !!fight?.order.some((x) => x.player && x.hp > 0);

  let ability: Ability | null = null;
  let label = "Roll";
  if (sheet && inFight) {
    ability = modifier(sheet.abilities.str) >= modifier(sheet.abilities.dex) ? "str" : "dex";
    label = "Attack";
  } else if (sheet) {
    // Named with the word the narrator used. Asked for perception and handed
    // a "Wisdom check", a table looks like a table with no perception in it —
    // the roll was always right, only its name was the stat's rather than the
    // skill's.
    const asked = askedFor(last?.content ?? "");
    ability = asked?.ability ?? null;
    if (asked) {
      label = `${asked.word.replace(/\b\w/g, (ch) => ch.toUpperCase())} check`;
    }
  }

  // No sheet, or nothing asked for: a die is still a die.
  if (!ability) {
    const roll = rollDice("1d20")!;
    logRoll(chatId, "dice", "1d20", describeRoll(roll), roll.total, me.name);
    return c.json({
      total: roll.total, die: roll.rolls[0], modifier: 0, label: "Roll",
      parts: [{ label: "d20", value: roll.rolls[0] }],
      text: `1d20: ${roll.total}`,
    });
  }

  const check = abilityCheck(sheet!, ability);
  logRoll(chatId, label === "Attack" ? "attack" : "check", label,
          describeCheck(check), check.total, me.name);
  return c.json({
    total: check.total,
    die: check.die,
    modifier: check.modifier,
    label,
    parts: [
      { label: "d20", value: check.die },
      { label: ABILITY_NAMES[ability], value: check.modifier },
    ],
    text: label === "Attack"
      ? `Attack: ${check.die} ${check.modifier < 0 ? "" : "+"}${check.modifier} = ${check.total}`
      : describeCheck(check),
  });
});

api.post("/dice", async (c) => {
  const { notation, chat } = await c.req.json().catch(() => ({ notation: "" }));
  const roll = rollDice(String(notation ?? ""));
  if (!roll) return c.json({ error: `"${String(notation ?? "").slice(0, 40)}" is not dice.` }, 400);
  if (chat) logRoll(String(chat), "dice", roll.notation, describeRoll(roll), roll.total, whoAmI().name);
  /*
   * The same shape the table's own roll answers in, so the die can be thrown
   * where you can watch it here too. A story chat has no situation to read and
   * still asks what to roll, but once it knows, a roll is a roll: it should
   * land rather than appear.
   *
   * `die` is the dice added up without the modifier — what the dice came up,
   * which is what belongs on a face. `faces` bounds the scramble so a d6 never
   * flickers through seventeen on its way down.
   */
  const dice = roll.rolls.reduce((a, b) => a + b, 0);
  return c.json({
    roll,
    text: describeRoll(roll),
    total: roll.total,
    die: dice,
    modifier: roll.modifier,
    label: roll.notation,
    faces: { min: roll.count, max: roll.count * roll.sides },
    parts: [
      { label: `${roll.count}d${roll.sides}`, value: dice },
      ...(roll.modifier ? [{ label: roll.modifier < 0 ? "penalty" : "bonus", value: roll.modifier }] : []),
    ],
  });
});

api.get("/extensions", (c) => c.json(liveExtensions()));

api.post("/extensions", async (c) => {
  const e = normaliseExtension(await c.req.json().catch(() => ({})));
  db.query(
    `INSERT INTO extensions (id, name, version, description, enabled, client, server, position, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  ).run(e.id, e.name, e.version, e.description, e.enabled ? 1 : 0, e.client, e.server,
        (db.query("SELECT COUNT(*) n FROM extensions WHERE deleted_at IS NULL").get() as any).n, now());
  return c.json(e);
});

api.put("/extensions/:id", async (c) => {
  const id = c.req.param("id");
  const cur = db.query("SELECT * FROM extensions WHERE id = ?").get(id) as any;
  if (!cur) return c.json({ error: "No such extension." }, 404);
  const e = normaliseExtension({ ...cur, enabled: !!cur.enabled, ...(await c.req.json().catch(() => ({}))), id });
  db.query(
    "UPDATE extensions SET name = ?, version = ?, description = ?, enabled = ?, client = ?, server = ? WHERE id = ?",
  ).run(e.name, e.version, e.description, e.enabled ? 1 : 0, e.client, e.server, id);
  return c.json(e);
});

// Hidden rather than destroyed, like everything else, but kept out of the
// recycle bin: the bin lists things you write — characters, chats, personas,
// presets — and an extension is a thing you install. Same treatment as regex
// scripts, which are the closest neighbour.
/**
 * Installs an extension from a GitHub repository.
 *
 * The only part of this feature that touches the network, deliberately kept in
 * one place: everything about *reading* a repository is pure and lives in
 * src/extinstall.ts, where it is tested without one.
 *
 * Three limits, none of them a security boundary — an extension runs with
 * Hearth's powers once installed, and no amount of care at download time
 * changes that. They are here so that a wrong URL fails quickly and clearly
 * instead of hanging or filling a phone: only GitHub, only so many megabytes,
 * and only files small and textual enough to be source code.
 */
api.post("/extensions/install", async (c) => {
  const { url } = await c.req.json().catch(() => ({ url: "" }));
  const ref = parseRepo(String(url ?? ""));
  if (!ref) return c.json({ error: "That is not a GitHub repository address." }, 400);

  const LIMIT = 8 * 1024 * 1024;
  let zip: Uint8Array | null = null;

  for (const address of archiveUrls(ref)) {
    try {
      const res = await fetch(address, { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) continue;
      const size = Number(res.headers.get("content-length") ?? 0);
      if (size > LIMIT) {
        return c.json({ error: `That repository is ${(size / 1048576).toFixed(0)}MB — too big to be an extension.` }, 400);
      }
      const buf = new Uint8Array(await res.arrayBuffer());
      // Servers do not always send a length; check what actually arrived too.
      if (buf.byteLength > LIMIT) {
        return c.json({ error: "That repository is too big to be an extension." }, 400);
      }
      zip = buf;
      break;
    } catch {
      // Try the next branch name, then give up with the message below.
    }
  }

  if (!zip) {
    return c.json({ error: `Could not download ${ref.owner}/${ref.repo}. Is it public, and is the branch right?` }, 400);
  }

  let files: RepoFile[] = [];
  try {
    const dec = new TextDecoder();
    for (const [path, bytes] of Object.entries(unzipSync(zip))) {
      if (path.endsWith("/") || !bytes.byteLength) continue;
      // Source code only. Skipping the rest keeps a repository with images or
      // a vendored dependency in it from being read as megabytes of noise.
      if (!/\.(js|mjs|cjs|json|css|txt|md)$/i.test(path)) continue;
      if (bytes.byteLength > 512 * 1024) continue;
      files.push({ path, text: dec.decode(bytes) });
    }
  } catch {
    return c.json({ error: "That download was not a readable zip." }, 400);
  }

  const built = buildFromRepo(files, `github.com/${ref.owner}/${ref.repo}`);
  if (!built.ok) return c.json({ error: built.reason }, 400);

  const e = built.extension;
  db.query(
    `INSERT INTO extensions (id, name, version, description, enabled, client, server, position, created_at)
     VALUES (?,?,?,?,?,?,?,?,?)`,
  ).run(e.id, e.name, e.version, e.description, e.enabled ? 1 : 0, e.client, e.server,
        (db.query("SELECT COUNT(*) n FROM extensions WHERE deleted_at IS NULL").get() as any).n, now());

  return c.json(e);
});

api.delete("/extensions/:id", (c) => softDelete("extensions", [c.req.param("id")]));

api.post("/extensions/delete", async (c) => {
  const { ids } = await c.req.json().catch(() => ({ ids: [] }));
  const list: string[] = Array.isArray(ids) ? ids.filter((x) => typeof x === "string") : [];
  if (!list.length) return c.json({ error: "Nothing to delete." }, 400);
  return softDelete("extensions", list);
});

api.get("/regex", (c) => c.json(liveScripts()));

/**
 * The display scripts that need the macro engine, evaluated for this chat (D-0057). The page cannot run the engine,
 * so it is handed each such script's find and replacement as they stand on the chat's variables now, and uses them in
 * place of the stored ones. Evaluated on copies: drawing a message changes nothing (no DEUS display script sets a
 * variable). Asked for when a chat opens and after each reply.
 */
api.get("/chats/:id/spells", (c) => {
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(c.req.param("id")) as any;
  if (!chat) return c.json({});
  const scripts = liveScripts().filter((r) => r.active && r.enabled && r.display && scriptUsesMacros(r));
  if (!scripts.length) return c.json({});
  const char = (membersOf(chat).find((m: any) => m.id === chat.character_id) ?? membersOf(chat)[0]) as any;
  const me = whoAmI(chat.persona_id);
  if (!engineOn(char, me.description)) return c.json({});
  const history = db.query("SELECT id, role, content, swipe_index, st_vars, created_at FROM messages WHERE chat_id = ? ORDER BY created_at, rowid")
    .all(chat.id) as any[];
  let globals: Vars = {};
  try { globals = JSON.parse(getSettings().st_globals || "{}") ?? {}; } catch {}
  const locals = baseVars(history);
  const lastAt = history.at(-1)?.created_at;
  const values = stValues(char ?? { name: "" }, me, history, withPreset(getSettings()), "reply");
  const macro = (t: string) => evaluateMacros(t, { locals: structuredClone(locals), globals: structuredClone(globals), values,
    pickKey: `${chat.id}:spell`, lastMessageAt: lastAt ? new Date(lastAt) : null }).text;
  const out: Record<string, { find: string; replace: string }> = {};
  for (const r of scripts) out[r.id] = { find: findWith(r, { char: char?.name, user: me.name, macro }), replace: macro(r.replace) };
  return c.json(out);
});

/** Which preset, if any, a request wants a script bound to; checked, so a typo cannot orphan one. */
function presetFor(v: unknown): { ok: true; id: string | null } | { ok: false } {
  if (v === null || v === undefined || v === "") return { ok: true, id: null };
  const row = db.query("SELECT id FROM presets WHERE id = ? AND deleted_at IS NULL").get(String(v)) as any;
  return row ? { ok: true, id: row.id } : { ok: false };
}

/** Import: one script, an array, or anything with `regex_scripts` inside it. */
api.post("/regex/import", async (c) => {
  const body = await c.req.json().catch(() => null);
  const source = String((body as any)?.source ?? "").trim();
  const owner = presetFor((body as any)?.presetId);
  if (!owner.ok) return c.json({ error: "That preset no longer exists." }, 400);
  const raw = (body as any)?.scripts ?? body;
  const list: any[] = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.regex_scripts) ? raw.regex_scripts
    : Array.isArray(raw?.extensions?.regex_scripts) ? raw.extensions.regex_scripts
    : raw && typeof raw === "object" ? [raw] : [];
  if (!list.length) return c.json({ error: "No regex scripts in that file." }, 400);

  const base = nextScriptPosition();
  list.forEach((r, i) => saveScript(r, source, base + i, owner.id));
  return c.json({ imported: list.length });
});

/**
 * A new script, or an edited one. The pattern is compiled before anything is
 * written: a script that cannot compile does nothing at all when it runs,
 * silently, and the place to find that out is the editor, not a chat that
 * looks wrong a week later.
 */
function writeScript(id: string | null, body: any): Response {
  const owner = presetFor(body?.presetId);
  if (!owner.ok) return Response.json({ error: "That preset no longer exists." }, { status: 400 });
  const script = normaliseScript({ ...body, id: id ?? body?.id ?? crypto.randomUUID() }, String(body?.source ?? ""));
  if (!script.name.trim()) return Response.json({ error: "A script needs a name." }, { status: 400 });
  const bad = compileError(script.find);
  if (bad) return Response.json({ error: `The find pattern does not compile: ${bad}` }, { status: 400 });
  if (script.minDepth !== null && script.maxDepth !== null && script.minDepth > script.maxDepth) {
    return Response.json({ error: "Minimum depth is deeper than maximum depth, so the script could never run." }, { status: 400 });
  }
  if (id) {
    const row = db.query("SELECT id FROM regex_scripts WHERE id = ? AND deleted_at IS NULL").get(id);
    if (!row) return Response.json({ error: "Script not found." }, { status: 404 });
    db.query("UPDATE regex_scripts SET name = ?, script = ?, enabled = ?, source = ?, preset_id = ? WHERE id = ?")
      .run(script.name, JSON.stringify(script), script.enabled ? 1 : 0, script.source, owner.id, id);
  } else {
    if (db.query("SELECT id FROM regex_scripts WHERE id = ?").get(script.id)) script.id = crypto.randomUUID();
    db.query(
      "INSERT INTO regex_scripts (id, name, script, enabled, source, position, created_at, preset_id) VALUES (?,?,?,?,?,?,?,?)",
    ).run(script.id, script.name, JSON.stringify(script), script.enabled ? 1 : 0, script.source,
          nextScriptPosition(), now(), owner.id);
  }
  return Response.json(liveScripts().find((r) => r.id === script.id) ?? null);
}

api.post("/regex", async (c) => writeScript(null, await c.req.json().catch(() => ({}))));
api.put("/regex/:id", async (c) => writeScript(c.req.param("id"), await c.req.json().catch(() => ({}))));

/** A copy placed straight after the original, switched off so it cannot run twice by surprise. */
api.post("/regex/:id/duplicate", (c) => {
  const src = liveScripts().find((r) => r.id === c.req.param("id"));
  if (!src) return c.json({ error: "Script not found." }, 404);
  const id = crypto.randomUUID();
  const copy = { ...src, id, name: `${src.name} (copy)`, enabled: false };
  db.transaction(() => {
    db.query("UPDATE regex_scripts SET position = position + 1 WHERE deleted_at IS NULL AND position > ?").run(src.position);
    db.query(
      "INSERT INTO regex_scripts (id, name, script, enabled, source, position, created_at, preset_id) VALUES (?,?,?,?,?,?,?,?)",
    ).run(id, copy.name, JSON.stringify(normaliseScript(copy, src.source)), 0, src.source, src.position + 1, now(), src.presetId);
  })();
  return c.json(liveScripts().find((r) => r.id === id));
});

/** The whole order at once. Scripts run in this order, so it is the order that matters. */
api.post("/regex/reorder", async (c) => {
  const { ids } = await c.req.json().catch(() => ({ ids: [] }));
  const list: string[] = Array.isArray(ids) ? ids.filter((x) => typeof x === "string") : [];
  if (!list.length) return c.json({ error: "Nothing to order." }, 400);
  // Anything the client did not mention keeps its relative place, after the rest.
  const rest = liveScripts().map((r) => r.id).filter((id) => !list.includes(id));
  const stmt = db.query("UPDATE regex_scripts SET position = ? WHERE id = ?");
  db.transaction(() => { [...list, ...rest].forEach((id, i) => stmt.run(i, id)); })();
  return c.json({ ok: true });
});

/** Switch several on or off together. */
api.post("/regex/enable", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const list: string[] = Array.isArray(b?.ids) ? b.ids.filter((x: unknown) => typeof x === "string") : [];
  if (!list.length) return c.json({ error: "Nothing chosen." }, 400);
  const stmt = db.query("UPDATE regex_scripts SET enabled = ? WHERE id = ?");
  db.transaction(() => { for (const id of list) stmt.run(b.enabled ? 1 : 0, id); })();
  return c.json({ changed: list.length });
});

/** Move several to a preset, or make them shared (`presetId: null`). */
api.post("/regex/assign", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const list: string[] = Array.isArray(b?.ids) ? b.ids.filter((x: unknown) => typeof x === "string") : [];
  if (!list.length) return c.json({ error: "Nothing chosen." }, 400);
  const owner = presetFor(b?.presetId);
  if (!owner.ok) return c.json({ error: "That preset no longer exists." }, 400);
  const stmt = db.query("UPDATE regex_scripts SET preset_id = ? WHERE id = ?");
  db.transaction(() => { for (const id of list) stmt.run(owner.id, id); })();
  return c.json({ changed: list.length });
});

/**
 * SillyTavern's own file shape: one script as an object, several as an array
 * — the two shapes its regex importer reads.
 */
api.get("/regex/export", (c) => {
  const want = String(c.req.query("ids") ?? "").split(",").filter(Boolean);
  const all = liveScripts();
  const picked = want.length ? want.map((id) => all.find((r) => r.id === id)).filter(Boolean) as LiveScript[] : all;
  if (!picked.length) return c.json({ error: "Nothing to export." }, 404);
  if (picked.length === 1) {
    return download(`regex-${picked[0].name || "script"}.json`, scriptToSillyTavern(picked[0]));
  }
  return download("regex-scripts.json", picked.map(scriptToSillyTavern));
});

/**
 * The test chamber. Runs a script — saved or still being edited — over sample
 * text with the same functions assembly uses, and returns what came out. It
 * reads nothing but the request and, for `pipeline`, the list of scripts, and
 * it writes nothing at all: no chat, no message, no script.
 */
api.post("/regex/test", async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const text = String(b?.text ?? "").slice(0, 200_000);
  const where: "prompt" | "display" = b?.where === "prompt" ? "prompt" : "display";
  const placement = b?.role === "user" ? PLACEMENT.userInput : PLACEMENT.aiOutput;
  const depth = Number.isFinite(+b?.depth) ? Math.max(0, Math.floor(+b.depth)) : 0;
  const names = { char: String(b?.names?.char ?? "") || undefined, user: String(b?.names?.user ?? "") || undefined };
  const script = normaliseScript(b?.script ?? {}, "");
  const error = compileError(script.find);

  // Why a script would sit this one out, in the order a person would check.
  const reasons: string[] = [];
  if (!script.enabled) reasons.push("The script is switched off.");
  if (where === "prompt" ? !script.prompt : !script.display) {
    reasons.push(where === "prompt" ? "It does not run on what the model is sent." : "It does not run on what is shown.");
  }
  if (!script.placement.includes(placement)) {
    reasons.push(placement === PLACEMENT.userInput ? "It does not target your messages." : "It does not target replies.");
  }
  if (script.minDepth !== null && depth < script.minDepth) reasons.push(`The message is newer than its minimum depth (${script.minDepth}).`);
  if (script.maxDepth !== null && depth > script.maxDepth) reasons.push(`The message is older than its maximum depth (${script.maxDepth}).`);
  if (!script.placement.some((p) => RUNS_HERE.has(p))) {
    reasons.push("Its only targets are ones Hearth has nothing to run on.");
  }

  const output = error ? text : runScript(text, script, names);
  // With every other live script in order around it — what a message would
  // actually go through. The edited version stands in for the saved one.
  let pipeline: string | null = null;
  if (b?.pipeline) {
    const others = liveScripts().filter((r) => r.active);
    const at = others.findIndex((r) => r.id === script.id);
    const list = at >= 0 ? others.map((r, i) => (i === at ? script : r)) : [...others, script];
    pipeline = applyScripts(text, list, where, placement, depth, names);
  }
  return c.json({
    error,
    applies: !error && applies(script, where, placement, depth),
    reasons,
    matches: error ? [] : matchesOf(text, script, names),
    output,
    pipeline,
  });
});

api.post("/regex/:id/toggle", (c) => {
  const id = c.req.param("id");
  db.query("UPDATE regex_scripts SET enabled = 1 - enabled WHERE id = ?").run(id);
  const row = db.query("SELECT enabled FROM regex_scripts WHERE id = ?").get(id) as any;
  return c.json({ enabled: !!row?.enabled });
});

api.delete("/regex/:id", (c) => softDelete("regex_scripts", [c.req.param("id")]));

api.post("/regex/delete", async (c) => {
  const { ids } = await c.req.json().catch(() => ({ ids: [] }));
  const list: string[] = Array.isArray(ids) ? ids.filter((x) => typeof x === "string") : [];
  if (!list.length) return c.json({ error: "Nothing to delete." }, 400);
  return softDelete("regex_scripts", list);
});

// ---- presets --------------------------------------------------------------

/** Preset values override the stored settings for sampling only. */
export function withPreset(s: Record<string, string>) {
  // The table runs on its own; see src/tablepreset.ts for why it is built in
  // rather than seeded into the list where it could be edited away.
  const d: any = tablePresetOn(s) ? TABLE_PRESET : readActivePreset();
  if (!d) return s;
  const out = { ...s };
  for (const f of PRESET_FIELDS) if (d[f] !== undefined && d[f] !== "") out[f] = String(d[f]);
  return out;
}

function readActivePreset(): any | null {
  const p = db.query("SELECT data FROM presets WHERE is_active = 1 AND deleted_at IS NULL LIMIT 1").get() as
    | { data: string } | undefined;
  if (!p) return null;
  try { return JSON.parse(p.data); } catch { return null; }
}

/**
 * Every block the active preset declares, enabled or not, in listed order.
 * The caller filters: whether a block is switched off is sometimes the point,
 * as with a `jailbreak` marker that exists only to be turned off.
 */
export function allBlocks(): PromptBlock[] {
  if (tablePresetOn(getSettings())) return normaliseBlocks(TABLE_PRESET.blocks);
  const d = readActivePreset();
  return d ? normaliseBlocks(d.blocks) : [];
}

/**
 * Whether a card's own system prompt and post-history instructions may take the place of the preset's, as the
 * preset says in SillyTavern's terms: `prefer_character_prompt` / `prefer_character_jailbreak` (on unless the file
 * turns them off, as in SillyTavern), and `forbid_overrides` on the prompt itself. A preset made in Hearth carries
 * neither, so the card's own text wins, as it always has.
 */
export function cardMayOverride(): { main: boolean; jailbreak: boolean } {
  const st = tablePresetOn(getSettings()) ? null : readActivePreset()?.st;
  const prompts: any[] = Array.isArray(st?.prompts) ? st.prompts : [];
  const forbidden = (id: string) => prompts.some((p) => p?.identifier === id && p.forbid_overrides === true);
  return {
    main: st?.prefer_character_prompt !== false && !forbidden("main"),
    jailbreak: st?.prefer_character_jailbreak !== false && !forbidden("jailbreak"),
  };
}

api.get("/presets", (c) =>
  c.json((db.query("SELECT * FROM presets WHERE deleted_at IS NULL ORDER BY is_active DESC, name COLLATE NOCASE").all() as any[])
    .map((p) => { let d: PresetData | null = null; try { d = JSON.parse(p.data); } catch {} return { ...p, st_kind: stKind(d) }; })),
);

/** The SillyTavern compatibility check for one preset (requirement 4): shown in its settings and after import. */
api.get("/presets/:id/compat", (c) => {
  const row = db.query("SELECT data FROM presets WHERE id = ? AND deleted_at IS NULL").get(c.req.param("id")) as { data: string } | undefined;
  if (!row) return c.json({ error: "Preset not found." }, 404);
  let data: PresetData = {};
  try { data = JSON.parse(row.data) ?? {}; } catch {}
  return c.json(stCheck(data));
});

/**
 * Attaches a preset's original SillyTavern file (requirement 1). Everything changed in Hearth stays as it is: the
 * prompts' text, names, roles, switches and order, and the sampling. The file adds only what Hearth's copy could not
 * keep, and is what goes back out on export. A file that is not the same preset is refused: most of the copy's own
 * prompts must be found in it by their SillyTavern identifier.
 */
api.post("/presets/:id/original", async (c) => {
  const id = c.req.param("id");
  const row = db.query("SELECT data FROM presets WHERE id = ? AND deleted_at IS NULL").get(id) as { data: string } | undefined;
  if (!row) return c.json({ error: "Preset not found." }, 404);
  let data: PresetData = {};
  try { data = JSON.parse(row.data) ?? {}; } catch {}
  const file = (await c.req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return c.json({ error: "Choose the preset's .json file from SillyTavern." }, 400);
  let json: any;
  try { json = JSON.parse(await file.text()); } catch { return c.json({ error: "That file is not a SillyTavern preset." }, 400); }
  if (isHearthPreset(json) || !Array.isArray(json?.prompts)) return c.json({ error: "That is not a SillyTavern preset file. Choose the one SillyTavern saved." }, 400);
  const original = fromSillyTavern(json).data;
  const theirs = new Set((json.prompts as any[]).map((p) => String(p?.identifier ?? "")));
  const own = (data.blocks ?? []).filter((b) => !b.marker);
  const found = own.filter((b) => theirs.has(b.id));
  if (own.length && found.length * 2 < own.length) {
    return c.json({ error: `That file does not look like the same preset: ${found.length} of this preset's ${own.length} prompts are in it.` }, 400);
  }
  data.st = original.st;
  db.query("UPDATE presets SET data = ? WHERE id = ?").run(JSON.stringify(data), id);
  const mine = new Set((data.blocks ?? []).map((b) => b.id));
  return c.json({
    ok: true,
    matched: found.length,
    onlyHere: own.filter((b) => !theirs.has(b.id)).map((b) => b.name),
    onlyThere: (json.prompts as any[]).filter((p) => !mine.has(String(p?.identifier)) && !p?.marker).map((p) => String(p?.name ?? p?.identifier)),
    check: stCheck(data),
  });
});

api.post("/presets", async (c) => {
  const b = await c.req.json();
  b.name = text(b.name);
  if (!b.name.trim()) return c.json({ error: "A preset needs a name." }, 400);
  const id = uid();
  const first = (db.query("SELECT COUNT(*) AS n FROM presets WHERE deleted_at IS NULL").get() as any).n === 0;
  db.query("INSERT INTO presets (id, name, data, is_active, created_at) VALUES (?,?,?,?,?)")
    .run(id, b.name.trim(), JSON.stringify(b.data ?? {}), first ? 1 : 0, now());
  return c.json({ id });
});

api.put("/presets/:id", async (c) => {
  const b = await c.req.json();
  const id = c.req.param("id");
  const row = db.query("SELECT name, data FROM presets WHERE id = ?").get(id) as { name: string; data: string } | undefined;
  if (!row) return c.json({ error: "Preset not found." }, 404);
  let old: PresetData = {};
  try { old = JSON.parse(row.data) ?? {}; } catch {}
  const data: PresetData = { ...(b.data ?? {}) };
  // The SillyTavern original rides along whether or not the page sent it back:
  // an editor that only knows about blocks must not be able to drop it.
  if (data.st === undefined && old.st !== undefined) data.st = old.st;
  const name = String(b.name ?? "").trim() || row.name;
  db.query("UPDATE presets SET name = ?, data = ? WHERE id = ?").run(name, JSON.stringify(data), id);
  return c.json({ ok: true });
});

api.post("/presets/:id/rename", async (c) => {
  const { name } = await c.req.json().catch(() => ({}));
  const clean = String(name ?? "").trim();
  if (!clean) return c.json({ error: "A preset needs a name." }, 400);
  const r = db.query("UPDATE presets SET name = ? WHERE id = ? AND deleted_at IS NULL").run(clean, c.req.param("id"));
  if (!r.changes) return c.json({ error: "Preset not found." }, 404);
  return c.json({ ok: true });
});

/**
 * A copy to experiment on. Its scripts come too, bound to the copy, so the
 * copy behaves like the original the moment it is switched on; it starts
 * inactive, so nothing changes until it is.
 */
api.post("/presets/:id/duplicate", (c) => {
  const src = db.query("SELECT * FROM presets WHERE id = ? AND deleted_at IS NULL").get(c.req.param("id")) as any;
  if (!src) return c.json({ error: "Preset not found." }, 404);
  const id = uid();
  const name = `${src.name} (copy)`;
  db.transaction(() => {
    db.query("INSERT INTO presets (id, name, data, is_active, created_at) VALUES (?,?,?,?,?)")
      .run(id, name, src.data, 0, now());
    const own = liveScripts().filter((r) => r.presetId === src.id);
    let at = nextScriptPosition();
    for (const r of own) {
      const copy = { ...r, id: crypto.randomUUID() };
      db.query(
        "INSERT INTO regex_scripts (id, name, script, enabled, source, position, created_at, preset_id) VALUES (?,?,?,?,?,?,?,?)",
      ).run(copy.id, copy.name, JSON.stringify(normaliseScript(copy, r.source)), r.enabled ? 1 : 0, name, at++, now(), id);
    }
  })();
  return c.json({ id, name });
});

/** What a preset holds that Hearth keeps for SillyTavern but does not use. */
api.get("/presets/:id/kept", (c) => {
  const row = db.query("SELECT data FROM presets WHERE id = ?").get(c.req.param("id")) as { data: string } | undefined;
  if (!row) return c.json({ error: "Preset not found." }, 404);
  let data: PresetData = {};
  try { data = JSON.parse(row.data) ?? {}; } catch {}
  const st = data.st ?? {};
  return c.json(keptOnly(data).map((k) => ({ key: k, value: st[k] })));
});

/**
 * Write sampling values back into a preset without touching its blocks.
 *
 * While a preset is active it overrides these fields, so editing the global
 * settings had no visible effect at all — the Sampling panel looked broken
 * because it was, from where the user was standing. This is what that panel
 * saves to instead when something is active.
 */
api.post("/presets/:id/sampling", async (c) => {
  const id = c.req.param("id");
  const row = db.query("SELECT data FROM presets WHERE id = ? AND deleted_at IS NULL").get(id) as
    | { data: string } | undefined;
  if (!row) return c.json({ error: "Preset not found." }, 404);
  const patch = await c.req.json().catch(() => ({}));
  let data: Record<string, unknown> = {};
  try { data = JSON.parse(row.data) ?? {}; } catch {}
  for (const f of PRESET_FIELDS) {
    const v = (patch as Record<string, unknown>)[f];
    if (v !== undefined) data[f] = String(v);
  }
  db.query("UPDATE presets SET data = ? WHERE id = ?").run(JSON.stringify(data), id);
  return c.json({ ok: true });
});

api.post("/presets/:id/activate", (c) => {
  db.query("UPDATE presets SET is_active = 0").run();
  db.query("UPDATE presets SET is_active = 1 WHERE id = ?").run(c.req.param("id"));
  return c.json({ ok: true });
});

/** No preset at all: the stored settings and the default blocks take over. */
api.post("/presets/none", (c) => {
  db.query("UPDATE presets SET is_active = 0").run();
  return c.json({ ok: true });
});

api.delete("/presets/:id", (c) => softDelete("presets", [c.req.param("id")]));

/** Several at once, with one undo ticket covering the lot. */
api.post("/presets/delete", async (c) => {
  const { ids } = await c.req.json().catch(() => ({ ids: [] }));
  const list: string[] = Array.isArray(ids) ? ids.filter((x) => typeof x === "string") : [];
  if (!list.length) return c.json({ error: "Nothing to delete." }, 400);
  return softDelete("presets", list);
});

api.post("/import/presets", async (c) => {
  const form = await c.req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File);
  const imported: string[] = [];
  const checks: any[] = [];
  for (const f of files) {
    try {
      const json = JSON.parse(await f.text());
      const { name, data } = isHearthPreset(json) ? fromHearth(json) : fromSillyTavern(json);
      const label = name === "Imported preset" ? f.name.replace(/(\.preset)?\.json$/i, "") : name;
      const pid = uid();
      db.query("INSERT INTO presets (id, name, data, is_active, created_at) VALUES (?,?,?,?,?)")
        .run(pid, label, JSON.stringify(data), 0, now());
      importScriptsFrom(json, label, pid);
      imported.push(label);
      const check = stCheck(data);
      if (check.kind !== "none") checks.push({ name: label, id: pid, ...check });
    } catch {}
  }
  if (!imported.length) return c.json({ error: "No readable presets in those files." }, 400);
  return c.json({ imported, checks });
});

// ---- full SillyTavern backup ---------------------------------------------

// ---- browsing the machine ------------------------------------------------
// Hearth already runs beside SillyTavern, so the shortest path to your library
// is to read it off the disk rather than push it through the browser.

api.get("/fs/list", (c) => c.json(listDir(c.req.query("path"))));
api.get("/fs/places", (c) => c.json(places()));

/**
 * Accepts a whole SillyTavern folder, a zip of one, or loose files — the
 * browser sends each with its relative path, and zips are expanded in place.
 * Streams progress, since a large library takes a while.
 */
/**
 * Restores one of Hearth's own backups — the zip /backup/export makes, with
 * hearth.db and the uploads folder at its root — from wherever it has been
 * unpacked to.
 *
 * This is what makes a backup worth having. The import beside it only ever
 * understood SillyTavern's layout, so Hearth could write a backup it could
 * not read: exporting, reinstalling and importing — the obvious way to move a
 * library, and the only way onto a phone whose old copy was signed with a key
 * that is gone — brought back nothing at all.
 *
 * Merged rather than swapped in: the backup's rows win where both copies have
 * the same one, and anything only this copy has is left where it is.
 */
async function restoreHearth(root: string, send: (o: unknown) => void) {
  send({ stage: "Restoring your Hearth backup", done: 0, total: 1 });

  // A fresh install seeds its own narrator. If it has never been written to
  // and the backup brings its own, the library would hold two.
  const untouched = (db.query(
    `SELECT c.id FROM characters c WHERE c.name = ? AND NOT EXISTS (
       SELECT 1 FROM messages m JOIN chats ch ON ch.id = m.chat_id
       WHERE ch.character_id = c.id AND m.role = 'user')`,
  ).all(STARTER.name) as { id: string }[]).map((r) => r.id);

  const { counts, notes } = mergeDatabase(new Uint8Array(readFileSync(join(root, "hearth.db"))));

  if (untouched.length) {
    const marks = untouched.map(() => "?").join(", ");
    const theirs = (db.query(
      `SELECT COUNT(*) AS n FROM characters WHERE name = ? AND id NOT IN (${marks})`,
    ).get(STARTER.name, ...untouched) as { n: number }).n;
    if (theirs > 0) for (const id of untouched) db.query("DELETE FROM characters WHERE id = ?").run(id);
  }

  send({ stage: "Restoring your pictures", done: 0, total: 1 });
  let pictures = 0;
  const copyTree = (from: string, to: string) => {
    let names: string[] = [];
    try { names = readdirSync(from); } catch { return; }
    for (const n of names) {
      const src = join(from, n);
      const dest = join(to, n);
      try {
        if (statSync(src).isDirectory()) { copyTree(src, dest); continue; }
        mkdirSync(to, { recursive: true });
        copyFileSync(src, dest);
        pictures++;
      } catch {}
    }
  };
  copyTree(join(root, "uploads"), UPLOADS);

  const n = (t: string) => counts[t] ?? 0;
  send({
    finished: true,
    // Settings came in too — theme, look, keys — and the page only reads
    // those as it loads.
    reload: true,
    count: {
      characters: n("characters"), chats: n("chats"), messages: n("messages"),
      personas: n("personas"), lorebooks: n("lorebooks"), presets: n("presets"), pictures,
    },
    notes: notes.slice(0, 12),
  });
}

/** Where a Hearth backup's database sits once its archive is unpacked. */
const hearthBackupIn = (dir: string) => existsSync(join(dir, "hearth.db"));

api.post("/import/backup", async (c) => {
  /**
   * Restoring reads the whole body into memory and then inflates every entry
   * of the archive at once, so peak memory runs to a few times the file size.
   * Bun on a desktop copes; the embedded runtime on a phone is killed by the
   * system, and a native abort cannot be caught or turned into a message —
   * the app just disappears in the middle of a restore. The mobile build sets
   * a ceiling (see mobile/server/prelude.js); nothing sets one on the desktop.
   */
  const cap = (globalThis as { __hearthMaxUpload?: number }).__hearthMaxUpload;
  const declaredSize = Number(c.req.header("content-length") ?? 0);
  if (cap && declaredSize > cap) {
    const mb = (n: number) => `${Math.round(n / 1048576)} MB`;
    return c.json({
      error: `That backup is ${mb(declaredSize)}, and this phone can restore about ` +
             `${mb(cap)} at a time. Restore it on the desktop and the two will match, ` +
             `or bring it over in pieces — characters, then lorebooks, then presets.`,
    }, 413);
  }

  const form = await c.req.formData();

  const localPath = String(form.get("localPath") ?? "");
  const incoming: { file: File; path: string }[] = [];
  const single = form.get("file");
  if (single instanceof File) incoming.push({ file: single, path: single.name });
  for (const value of form.getAll("files")) {
    if (value instanceof File) incoming.push({ file: value, path: value.name });
  }
  const declared = form.getAll("paths").map(String);
  incoming.forEach((e, i) => { if (declared[i]) e.path = declared[i]; });

  if (!incoming.length && !localPath) return c.json({ error: "No files received." }, 400);

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      /**
       * Where an archive is unpacked to, when the source is one. Declared out
       * here so the finally below can remove it however this ends.
       */
      let stage: string | null = null;
      const send = (o: unknown) => controller.enqueue(enc.encode(`data: ${JSON.stringify(o)}\n\n`));
      // Give the browser a chance to paint between chunks of work.
      const breathe = () => new Promise((r) => setTimeout(r, 0));

      try {
        send({ stage: "Reading what you gave me", done: 0, total: 1 });

        // Paths and thunks, not bytes — a whole SillyTavern folder read at once
        // is a gigabyte or two of character art. See Entry in backup.ts.
        const entries: Entry[] = [];

        /**
         * A staging folder, used only when the source is an archive. Entries
         * are written out one at a time as the zip streams past, so the rest
         * of the import can read them lazily like any folder — and a four
         * gigabyte backup never exists in memory, only the entry being read.
         * Cleaned up in the finally below, whether this succeeds or not.
         */
        if (localPath && /\.zip$/i.test(localPath)) {
          send({ stage: "Opening the archive", done: 0, total: 1 });
          stage = join(DATA, "import-staging", uid());
          mkdirSync(stage, { recursive: true });
          let unpacked = 0;
          const { seen, taken } = await eachZipEntry(localPath, isWanted, (name) => {
            // A zip may name an entry anything at all, including its way out
            // of the folder it is being written to.
            const safe = name.split("/").filter((p) => p && p !== "." && p !== "..").join("/");
            if (!safe) return null;
            const dest = join(stage!, safe);
            mkdirSync(dirname(dest), { recursive: true });
            entries.push({ path: safe, read: () => new Uint8Array(readFileSync(dest)) });
            if (++unpacked % 25 === 0) send({ stage: `Unpacking — ${unpacked} files`, done: 0, total: 1 });
            return dest;
          });
          send({ stage: `Unpacked ${taken} of ${seen} files`, done: 0, total: 1 });
          if (hearthBackupIn(stage)) { await restoreHearth(stage, send); return; }
          if (!entries.length) throw new Error("Nothing importable was found in that archive.");
        } else if (localPath && hearthBackupIn(localPath)) {
          // The phone unpacks an archive itself (ZipImport.java) and sends the
          // folder; a Hearth backup arrives here that way.
          await restoreHearth(localPath, send);
          return;
        } else if (localPath) {
          send({ stage: `Reading ${localPath}`, done: 0, total: 1 });
          const got = collect(localPath);
          entries.push(...got.entries);
          if (!entries.length) throw new Error("Nothing importable was found in that folder.");
        }

        for (const { file, path } of incoming) {
          const raw = new Uint8Array(await file.arrayBuffer());
          if (/\.zip$/i.test(path)) {
            const inside = readZip(raw);
            if (inside.some((e) => e.path === "hearth.db")) {
              // A Hearth backup uploaded from a browser: lay it out on disk
              // the way the other two routes find it, and restore from there.
              stage = join(DATA, "import-staging", uid());
              for (const e of inside) {
                const safe = e.path.split("/").filter((p) => p && p !== "." && p !== "..").join("/");
                if (!safe) continue;
                const dest = join(stage, safe);
                mkdirSync(dirname(dest), { recursive: true });
                writeFileSync(dest, e.read());
              }
              await restoreHearth(stage, send);
              return;
            }
            entries.push(...inside);
          } else entries.push({ path, read: () => raw });
        }
        const plan = planBackup(entries);

        const total =
          plan.characters.length + plan.personas.length + plan.lorebooks.length +
          plan.presets.length + plan.backgrounds.length + plan.chats.length;
        let done = 0;
        const step = (stage: string) => send({ stage, done: ++done, total });

        const count = { characters: 0, personas: 0, lorebooks: 0, presets: 0, chats: 0, backgrounds: 0 };
        const charIds = new Map<string, string>();

        for (const ch of plan.characters) {
          let avatar: string | null = null;
          if (ch.png) {
            const n = `${uid()}.png`;
            await writeFile(join(UPLOADS, n), ch.png());
            avatar = `/uploads/${n}`;
          }
          const id = uid();
          const k = ch.card;
          db.query(
            `INSERT INTO characters
             (id, name, description, personality, scenario, first_message, avatar, created_at,
              mes_example, system_prompt, post_history, alternate_greetings, tags, creator, raw_card)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          ).run(id, k.name, k.description, k.personality, k.scenario, k.first_message, avatar, now(),
            k.mes_example, k.system_prompt, k.post_history,
            JSON.stringify(k.alternate_greetings), JSON.stringify(k.tags), k.creator,
            JSON.stringify(k.raw));
          charIds.set(k.name, id);
          charIds.set(ch.file.replace(/\.png$/i, ""), id);

          // A card can carry its own book. Bring it in bound to this character.
          if (bringInCardBook(id, k.name, k.character_book)) count.lorebooks++;
          count.characters++;
          step(`Characters — ${k.name}`);
          if (count.characters % 10 === 0) await breathe();
        }

        const havePersona = (db.query("SELECT COUNT(*) AS n FROM personas WHERE deleted_at IS NULL").get() as any).n > 0;
        let firstPersona = !havePersona;
        for (const p of plan.personas) {
          let avatar: string | null = null;
          const b = p.avatarFile ? plan.avatars.get(p.avatarFile) : null;
          if (b) {
            const n = `${uid()}.png`;
            await writeFile(join(UPLOADS, n), b());
            avatar = `/uploads/${n}`;
          }
          const pid = uid();
          db.query("INSERT INTO personas (id, name, description, avatar, is_active, created_at) VALUES (?,?,?,?,?,?)")
            .run(pid, p.name, p.description, avatar, 0, now());
          if (p.active || firstPersona) {
            db.query("UPDATE personas SET is_active = 0").run();
            db.query("UPDATE personas SET is_active = 1 WHERE id = ?").run(pid);
          }
          firstPersona = false;
          count.personas++;
          step(`Personas — ${p.name}`);
        }

        for (const lb of plan.lorebooks) {
          db.query("INSERT INTO lorebooks (id, name, entries, created_at) VALUES (?,?,?,?)")
            .run(uid(), lb.name, JSON.stringify(normaliseBook(lb.entries)), now());
          count.lorebooks++;
          step(`Lorebooks — ${lb.name}`);
        }

        for (const pr of plan.presets) {
          const { name, data } = fromSillyTavern(pr.json);
          const label = name === "Imported preset" ? pr.name : name;
          const pid = uid();
          db.query("INSERT INTO presets (id, name, data, is_active, created_at) VALUES (?,?,?,?,?)")
            .run(pid, label, JSON.stringify(data), 0, now());
          importScriptsFrom(pr.json, label, pid);
          count.presets++;
          step(`Presets — ${pr.name}`);
        }

        for (const bg of plan.backgrounds) {
          await writeFile(join(WALLS, `${uid()}-${bg.name.replace(/[^\w.-]/g, "_")}`), bg.read());
          count.backgrounds++;
          step(`Backgrounds — ${bg.name}`);
          if (count.backgrounds % 10 === 0) await breathe();
        }

        for (const chat of plan.chats) {
          // Brought in with it, or already in the library: a chat picked on its own, for a character you have,
          // was skipped for not arriving with its character.
          const charId = charIds.get(chat.character) ?? (chat.character
            ? (db.query(`SELECT id FROM characters WHERE name = ? AND deleted_at IS NULL AND ${worldWhere("characters")} ORDER BY created_at DESC LIMIT 1`).get(chat.character) as any)?.id
            : undefined);
          if (!charId) { step("Chats — skipped, no matching character"); continue; }
          const chatId = uid();
          const t = now();
          db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES (?,?,?,?,?)")
            .run(chatId, charId, chat.file.replace(/\.jsonl$/i, ""), t, t);

          const ins = db.query(
            "INSERT INTO messages (id, chat_id, role, name, content, created_at, swipes, swipe_index) VALUES (?,?,?,?,?,?,?,?)",
          );
          let n = 0;
          db.transaction(() => {
            for (const line of chat.lines) {
              if (line.mes === undefined) continue;
              ins.run(uid(), chatId, line.is_user === true ? "user" : "assistant",
                line.name ?? "", String(line.mes), t + n,
                JSON.stringify(Array.isArray(line.swipes) ? line.swipes : [String(line.mes)]),
                typeof line.swipe_id === "number" ? line.swipe_id : 0);
              n++;
            }
          })();
          if (n === 0) db.query("DELETE FROM chats WHERE id = ?").run(chatId);
          else count.chats++;
          step(`Chats — ${chat.character}`);
          await breathe();
        }

        send({ finished: true, count, notes: plan.notes.slice(0, 12) });
      } catch (e: any) {
        send({ error: `Could not read that archive. ${e?.message ?? ""}` });
      } finally {
        // Whatever happened, the unpacked copy has served its purpose. Leaving
        // it would quietly cost as much disk as the parts of the backup worth
        // importing, every time one is imported.
        if (stage) {
          try {
            const { rmSync } = await import("node:fs");
            rmSync(stage, { recursive: true, force: true });
          } catch {}
        }
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
});

// ---- personas -------------------------------------------------------------

/**
 * Who you are, in whichever room you are standing in.
 *
 * Story mode uses the `is_active` flag, as it always has. The table keeps its
 * own answer in settings instead of a second flag on the row, because the two
 * have to be able to disagree: picking a character to play at a table must not
 * quietly change who your stories have been talking to for a year.
 *
 * A table persona that has since been deleted, or sent back to the library,
 * counts as no answer — you are nobody in particular until you say otherwise,
 * which is the same state a fresh copy of Hearth starts in.
 */
const activePersona = () => {
  if (currentWorld() === "tabletop") {
    const id = getSettings().tabletop_persona;
    return (id
      ? db.query(
          `SELECT * FROM personas WHERE id = ? AND deleted_at IS NULL
           AND (world = 'tabletop' OR world = 'both')`,
        ).get(id)
      : undefined) as any;
  }
  return db.query(
    `SELECT * FROM personas WHERE is_active = 1 AND deleted_at IS NULL
     AND (world = 'story' OR world = 'both') LIMIT 1`,
  ).get() as { name: string; description: string; avatar: string | null } | undefined;
};

/** Falls back to the plain settings fields when no persona has been made yet. */
export function whoAmI(chatPersonaId?: string | null) {
  const p = chatPersonaId
    ? (db.query("SELECT * FROM personas WHERE id = ? AND deleted_at IS NULL").get(chatPersonaId) as any)
      ?? activePersona()
    : activePersona();
  const s = getSettings();
  return {
    // The id comes back too, so tabletop mode can find whose sheet this is.
    id: p?.id ?? null,
    name: p?.name || s.persona_name || "You",
    description: p?.description || s.persona_description || "",
    avatar: p?.avatar || null,
  };
}

/**
 * Yours, in this room. The active one is marked so the list can show it,
 * since at the table "active" lives in settings rather than on the row.
 */
api.get("/personas", (c) => {
  const mine = getSettings().tabletop_persona;
  const rows = db.query(
    `SELECT * FROM personas WHERE deleted_at IS NULL AND ${worldWhere("personas")}
     ORDER BY is_active DESC, name COLLATE NOCASE`,
  ).all() as any[];
  if (currentWorld() !== "tabletop") return c.json(rows);
  return c.json(rows.map((p) => ({ ...p, is_active: p.id === mine ? 1 : 0 })));
});

/** Everyone of yours who is not in this room, for the picker. */
api.get("/personas/elsewhere", (c) =>
  c.json(db.query(
    `SELECT id, name, avatar, description FROM personas
     WHERE deleted_at IS NULL AND NOT ${worldWhere("personas")}
     ORDER BY name COLLATE NOCASE`,
  ).all()),
);

/** Bringing one to the table, or sending them home. Same rules as a character. */
api.put("/personas/:id/world", async (c) => {
  const id = c.req.param("id");
  const row = db.query("SELECT world FROM personas WHERE id = ?").get(id) as any;
  if (!row) return c.json({ error: "No such persona." }, 404);
  const { at } = await c.req.json().catch(() => ({}));
  const here = currentWorld();
  const world = at
    ? (row.world === "both" || row.world === here ? row.world : "both")
    : (here === "tabletop" ? "story" : "tabletop");
  db.query("UPDATE personas SET world = ? WHERE id = ?").run(world, id);
  // Somebody sent home cannot go on being who you are at the table.
  if (!at && here === "tabletop" && getSettings().tabletop_persona === id) {
    setSettings({ tabletop_persona: "" });
  }
  return c.json({ world });
});

api.post("/personas", async (c) => {
  const b = await c.req.json();
  b.name = text(b.name);
  if (!b.name.trim()) return c.json({ error: "A persona needs a name." }, 400);
  b.description = text(b.description);
  b.avatar = text(b.avatar) || null;
  const id = uid();
  const here = currentWorld();
  // The first persona in this room is the one you are, since there is nothing
  // else it could mean. Counted per room, so making one at the table does not
  // depend on whether your library already has thirty.
  const first = (db.query(
    `SELECT COUNT(*) AS n FROM personas WHERE deleted_at IS NULL AND ${worldWhere("personas")}`,
  ).get() as any).n === 0;
  db.query(
    "INSERT INTO personas (id, name, description, avatar, is_active, created_at, world) VALUES (?,?,?,?,?,?,?)",
  ).run(id, b.name.trim(), b.description ?? "", b.avatar ?? null,
        first && here !== "tabletop" ? 1 : 0, now(), here);
  if (first && here === "tabletop") setSettings({ tabletop_persona: id });
  return c.json({ id });
});

api.put("/personas/:id", async (c) => {
  const b = await c.req.json();
  const cur = db.query("SELECT name, description FROM personas WHERE id = ?").get(c.req.param("id")) as any;
  if (!cur) return c.json({ error: "Persona not found." }, 404);
  db.query("UPDATE personas SET name = ?, description = ? WHERE id = ?")
    .run(text(b.name).trim() || cur.name, text(b.description, cur.description ?? ""), c.req.param("id"));
  if (typeof b.voice === "string") db.query("UPDATE personas SET voice = ? WHERE id = ?").run(b.voice.slice(0, 80), c.req.param("id"));
  return c.json({ ok: true });
});

api.post("/personas/:id/activate", (c) => {
  // At the table this is a setting, so that choosing who to play tonight
  // leaves whoever your stories have been using exactly where they were.
  if (currentWorld() === "tabletop") {
    setSettings({ tabletop_persona: c.req.param("id") });
    return c.json({ ok: true });
  }
  db.query("UPDATE personas SET is_active = 0").run();
  db.query("UPDATE personas SET is_active = 1 WHERE id = ?").run(c.req.param("id"));
  return c.json({ ok: true });
});

api.delete("/personas/:id", (c) => {
  const res = softDelete("personas", [c.req.param("id")]);
  ensureActivePersona();
  return res;
});

api.post("/characters/:id/avatar", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return c.json({ error: "No image received." }, 400);
  const name = `${uid()}.${(file.name.split(".").pop() ?? "png").toLowerCase().slice(0, 5)}`;
  await writeFile(join(UPLOADS, name), await file.arrayBuffer());
  db.query("UPDATE characters SET avatar = ? WHERE id = ?").run(`/uploads/${name}`, c.req.param("id"));
  return c.json({ url: `/uploads/${name}` });
});

api.post("/personas/:id/avatar", async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return c.json({ error: "No image received." }, 400);
  const name = `${uid()}.${(file.name.split(".").pop() ?? "png").toLowerCase().slice(0, 5)}`;
  await writeFile(join(UPLOADS, name), await file.arrayBuffer());
  db.query("UPDATE personas SET avatar = ? WHERE id = ?").run(`/uploads/${name}`, c.req.param("id"));
  return c.json({ url: `/uploads/${name}` });
});


// ---- playing together -----------------------------------------------------

/**
 * Opening a chat to other people, and sitting at one that has been opened.
 *
 * The host's half is ordinary: list, open, close, see who is here, show
 * somebody the door. It is behind the gate above like everything else, so it
 * is reachable from this machine and nowhere on earth besides.
 *
 * The guest's half is the short list in share.ts and nothing else. Note what
 * is *not* here: no route to read a setting, list the cast, open another chat,
 * or start a generation. A guest's turn is written down and announced, and the
 * host's copy is what answers it — which is right in more than one way, since
 * it is the host's key that pays for the answer.
 */

/** The chat a share is for, or nothing, without trusting the caller's word. */
function shareOf(id: string) {
  return db.query("SELECT * FROM shares WHERE id = ?").get(id) as any;
}

function playersAt(shareId: string) {
  const host = hostSeat(shareId);
  return [
    // Everyone at the table sees the host in the strip, so "Waiting on Bingus"
    // names somebody they can see.
    { ...publicPlayer(host as any), sheet: sheetFor(host.persona_id) },
    ...(db.query("SELECT * FROM players WHERE share_id = ? ORDER BY created_at, rowid").all(shareId) as any[])
      .map((p) => ({ ...publicPlayer(p), sheet: sheetFor(p.id) })),
  ];
}

/* ---- taking turns ----------------------------------------------------------
 * Whose go it is, when a table has asked for an order.
 *
 * Seating order, which is arrival order — the same order `playersAt` already
 * returns and the same order the faces are drawn in, so the turn visibly goes
 * round the table rather than hopping about.
 *
 * The host is not in the rotation. They are running the game rather than
 * playing in it: they hand the turn out, they can take it back, and they are
 * never stopped from speaking. A narrator who has to wait their turn cannot
 * answer the person whose turn it is.
 */

/**
 * How long a seat counts as filled after its page was last heard from. An
 * open page is heard from every 15 seconds — the live feed's heartbeat marks
 * it — so this is four missed beats: a phone that dropped off the Wi-Fi, a
 * tab that was closed, or the same person coming back through a new tunnel
 * address, which reaches the table as a new seat and leaves the old one empty.
 */
const SEAT_GONE_AFTER = 60_000;

/**
 * Everyone who can hold a turn, in the order they sat down — leaving out
 * seats nobody has been at for a while. Without that, a seat whose page had
 * gone kept its place in the rotation, and the turn came round to it and
 * stayed there: everyone else's composer said "Waiting on A player…" for good.
 */
function seatOrder(shareId: string): any[] {
  const guests = db.query(
    "SELECT * FROM players WHERE share_id = ? AND host = 0 AND seen_at >= ? ORDER BY created_at, rowid",
  ).all(shareId, now() - SEAT_GONE_AFTER) as any[];
  return [hostSeat(shareId), ...guests];
}

/**
 * The host's seat in the rotation.
 *
 * Left out at first, on the theory that the host runs the game and must
 * always be able to speak. But the narrator is the model, not the host: at a
 * real table the host is a player like everyone else — Bingus, here — and
 * with them outside the rotation a table of one guest had a rotation of one,
 * which never moved and never made anybody wait. The host still has the
 * override: Together can hand the turn to anyone, the host included.
 *
 * Not a row: the host has no token and nothing to store. It sits first, and
 * is always there — it is the machine the table runs on.
 */
const HOST_SEAT = "host";
function hostSeat(shareId: string) {
  const share = shareOf(shareId);
  const chat = share ? db.query("SELECT persona_id FROM chats WHERE id = ?").get(share.chat_id) as any : null;
  const me = whoAmI(chat?.persona_id);
  return { id: HOST_SEAT, name: me.name, host: 1, persona_id: me.id, seen_at: now(), created_at: 0 };
}

/**
 * The host's turn, used: called when the host's own words go into the chat.
 * Guests' turns move on in POST /table/say; this is the same for the host.
 */
function hostSpoke(chatId: string) {
  const share = db.query("SELECT * FROM shares WHERE chat_id = ? AND open = 1 LIMIT 1").get(chatId) as any;
  if (!share) return;
  const turn = turnAt(share);
  if (!turn.on || turn.player !== HOST_SEAT) return;
  setTurn(share.id, advanceTurn(share, HOST_SEAT));
  publishTurn(share.id);
}

/**
 * Moves the turn along one seat.
 *
 * `from` is who has just finished. Passing nobody — an empty table, or a
 * rotation that has just been switched on — starts it at the first seat.
 */
function advanceTurn(share: any, from?: string | null): string | null {
  const seats = seatOrder(share.id);
  if (!seats.length) return null;
  const at = from ? seats.findIndex((p) => p.id === from) : -1;
  const next = seats[(at + 1) % seats.length];
  return next?.id ?? null;
}

function setTurn(shareId: string, playerId: string | null) {
  db.query("UPDATE shares SET turn_player_id = ? WHERE id = ?").run(playerId, shareId);
}

/**
 * The turn as everybody should see it.
 *
 * Read rather than trusted: the stored id can name somebody who has since got
 * up, and a table waiting for a player who is not there is a table that has
 * stopped. When that happens the turn moves to the first seat still filled.
 */
function turnAt(share: any): { on: boolean; player: string | null } {
  const on = !!share.taking_turns;
  if (!on) return { on: false, player: null };
  const seats = seatOrder(share.id);
  if (!seats.length) return { on: true, player: null };
  const held = seats.some((p) => p.id === share.turn_player_id);
  if (held) return { on: true, player: share.turn_player_id };
  const first = seats[0].id;
  setTurn(share.id, first);
  return { on: true, player: first };
}

/** Announces the turn to the whole table, players and host alike. */
function publishTurn(shareId: string) {
  const share = shareOf(shareId);
  if (!share) return;
  publish(shareId, "turn", { turn: turnAt(share), players: playersAt(shareId) });
}

api.get("/shares", (c) => {
  const rows = db.query("SELECT * FROM shares WHERE open = 1 ORDER BY created_at DESC").all() as any[];
  // With ?chat=, whether each table can follow the host to that chat: only within its own story (I-D8).
  const here = c.req.query("chat");
  const hereRoot = here ? rootOf(here) : null;
  return c.json(rows.map((r) => ({
    id: r.id, chat_id: r.chat_id, name: r.name, created_at: r.created_at,
    ...(hereRoot ? { follows: rootOf(r.chat_id) === hereRoot } : {}),
    // The invitation, spelled out, because the host has to be able to send it.
    join: `/join/${r.token}`,
    players: playersAt(r.id),
    // So the panel can draw the rotation without a second round trip.
    turn: turnAt(r),
    // And what the table hears (src/tablemedia.ts).
    sharing: sharingOf(r.sharing),
  })));
});

api.post("/shares", async (c) => {
  const { chat_id = "", name = "" } = await c.req.json().catch(() => ({}));
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(String(chat_id)) as any;
  if (!chat) return c.json({ error: "Chat not found." }, 404);

  // One open share per chat. Two links to the same table is two ways to
  // revoke half of it.
  const already = db.query("SELECT * FROM shares WHERE chat_id = ? AND open = 1 LIMIT 1").get(chat.id) as any;
  if (already) return c.json({ id: already.id, join: `/join/${already.token}`, reused: true });

  const id = uid();
  db.query("INSERT INTO shares (id, chat_id, token, name, open, created_at) VALUES (?,?,?,?,1,?)")
    .run(id, chat.id, newToken(), String(name ?? "").slice(0, 80), now());
  const row = shareOf(id);
  return c.json({ id, join: `/join/${row.token}`, reused: false });
});

/**
 * The host's control of the rotation: switch it on or off, or hand the turn to
 * a particular seat.
 *
 * A host route rather than a guest one, and deliberately: whose turn it is is
 * the sort of thing one person should decide, and at this table that person is
 * the one whose machine is answering.
 */
api.put("/shares/:id/turns", async (c) => {
  const row = shareOf(c.req.param("id"));
  if (!row) return c.json({ error: "No such table." }, 404);
  const { on, player } = await c.req.json().catch(() => ({}));

  if (on !== undefined) {
    db.query("UPDATE shares SET taking_turns = ? WHERE id = ?").run(on ? 1 : 0, row.id);
    // Switching it on starts the round at the first seat rather than at
    // whoever happened to hold the turn last time it was on.
    if (on) setTurn(row.id, advanceTurn(row, null));
  }
  if (typeof player === "string" && player) {
    const seat = seatOrder(row.id).find((p) => p.id === player);
    if (!seat) return c.json({ error: "Nobody is in that seat." }, 400);
    setTurn(row.id, seat.id);
  }

  publishTurn(row.id);
  return c.json({ ok: true, turn: turnAt(shareOf(row.id)) });
});

/** The first chat a branch was cut from, however many branches deep. */
function rootOf(chatId: string): string {
  let id = chatId;
  for (let i = 0; i < 200; i++) {
    const row = db.query("SELECT parent_chat_id FROM chats WHERE id = ?").get(id) as any;
    if (!row?.parent_chat_id) return id;
    id = row.parent_chat_id;
  }
  return id;
}

/**
 * Moving the table to another branch of the same story.
 *
 * A table is opened on one chat, and branching makes another. The host moving
 * to the branch used to leave the guests behind on the old one: they kept
 * talking into a chat nobody was reading, the host's copy stopped answering
 * them because it was looking at something else, and the evening came apart.
 * The table follows the host instead — only within one story, so a link to
 * one game can never be turned into a seat at a different one.
 */
api.put("/shares/:id/chat", async (c) => {
  const row = shareOf(c.req.param("id"));
  if (!row || !row.open) return c.json({ error: "No such table." }, 404);
  const { chat_id } = await c.req.json().catch(() => ({}));
  const to = db.query("SELECT id FROM chats WHERE id = ? AND deleted_at IS NULL").get(String(chat_id ?? "")) as any;
  if (!to) return c.json({ error: "That chat is not here." }, 404);
  if (rootOf(to.id) !== rootOf(row.chat_id)) {
    return c.json({ error: "A table can follow you between branches of its own story, not to another one." }, 400);
  }
  db.query("UPDATE shares SET chat_id = ? WHERE id = ?").run(to.id, row.id);
  publish(row.id, "moved", { chat_id: to.id });
  return c.json({ ok: true, chat_id: to.id });
});

api.delete("/shares/:id", (c) => {
  const row = shareOf(c.req.param("id"));
  if (!row) return c.json({ error: "No such table." }, 404);
  /*
   * Closed, not deleted, and the players go with it.
   *
   * Closing has to actually turn the token off — a link that keeps working
   * after you have shut the table is not a link you have shut. The rows stay
   * so the transcript can still say who wrote what.
   */
  db.query("UPDATE shares SET open = 0 WHERE id = ?").run(row.id);
  publish(row.id, "closed", {});
  clearRoom(row.id);
  return c.json({ ok: true });
});

/**
 * The host's ear on the table.
 *
 * The same room the guests listen to, but reachable from this machine — the
 * guest feed is behind the guest gate, and the host is not a guest.
 *
 * This is what makes a guest's turn actually happen. Their turn is written
 * down and announced; this copy hears the announcement and answers it, with
 * the host's provider and the host's key. Which is right twice over: it is the
 * host's table and the host's bill, and it means a guest holding down a button
 * cannot start work on somebody else's account.
 *
 * The cost is that the host has to be here. That is not a limitation to
 * apologise for so much as what hosting means.
 */
api.get("/shares/:id/live", (c) => {
  const share = shareOf(c.req.param("id"));
  if (!share) return c.json({ error: "No such table." }, 404);

  // Let go of on any of the three ways a reader goes: the request aborted, the stream cancelled, or a write that
  // fails. Only the first was heard, and not every runtime raises it for a reader whose phone simply went quiet:
  // each such seat kept its listener and its fifteen-second beat for as long as the app ran.
  let stop = () => {};
  const stream = new ReadableStream({
    cancel() { stop(); },
    start(controller) {
      const enc = new TextEncoder();
      let alive = true;
      const push = (s: string) => {
        if (!alive) return;
        try { controller.enqueue(enc.encode(s)); } catch { stop(); }
      };
      const emit = (event: string, data: unknown) =>
        push(`data: ${JSON.stringify({ event, ...(data as object) })}\n\n`);

      emit("players", { players: playersAt(share.id) });
      const off = subscribe(share.id, (event, data) => {
        // The host already has its own copy of the frames it is producing;
        // echoing them back would paint every reply twice.
        if (event === "frame") return;
        emit(event, data);
      });
      const beat = setInterval(() => push(": keep-alive\n\n"), 15_000);
      stop = () => {
        if (!alive) return;
        alive = false;
        clearInterval(beat);
        off();
        try { controller.close(); } catch {}
      };
      c.req.raw.signal?.addEventListener("abort", stop);
    },
  });

  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
});

api.delete("/shares/:id/players/:pid", (c) => {
  const row = shareOf(c.req.param("id"));
  if (!row) return c.json({ error: "No such table." }, 404);
  db.query("DELETE FROM players WHERE id = ? AND share_id = ?").run(c.req.param("pid"), row.id);
  publish(row.id, "players", { players: playersAt(row.id) });
  return c.json({ ok: true, players: playersAt(row.id) });
});

/**
 * Opening and shutting the door.
 *
 * Host only — it is behind the gate like everything else, so this is reachable
 * from this machine and nowhere on earth besides. Which matters more here than
 * anywhere: a route that starts a process is a route worth reaching.
 *
 * It takes no command and no arguments. The only thing it can start is the one
 * tunnel it goes looking for, pointed at this server's own port.
 */
/**
 * Hosting from this device.
 *
 * The tunnel is one way to be reachable and not the only one. A phone cannot
 * run cloudflared — Android will not let an app execute a binary it shipped —
 * but it can perfectly well open a second listener on the network, and then
 * anyone who can already reach the phone can reach the table: everybody on the
 * same Wi-Fi, and everybody on the VPN if one is running.
 *
 * Off unless asked, every time. A device that quietly starts answering a
 * strange network because this was switched on once is not something to ship,
 * so the state lives here rather than in a setting that survives a restart.
 */
/** The socket guests arrive on, which is never the one the app itself uses. */
function publicPort(): number {
  return Number(process.env.PUBLIC_PORT ?? Number(process.env.PORT ?? 7870) + 1);
}

/**
 * How to be the owner of this Hearth from another device you own.
 *
 * The key used to exist only on the console, which is fine for somebody
 * running it in a terminal and useless everywhere else: the installed desktop
 * build hides its console outright, and a phone does not have one at all. A
 * credential you can only read by not using the app is a credential nobody
 * uses.
 *
 * Host-only, because guestMayTouch is an allow-list and this is not on it. So
 * the only people who can read the key are the ones who already have the
 * powers it grants — which is the same reason it is safe to print.
 */
api.get("/host-link", (c) => {
  const state = hostingState(publicPort());
  const key = hostKey();
  const ownPort = Number(process.env.PORT ?? 7870);

  /*
   * Two doors can be open, and they are on different ports. The main one when
   * Hearth was started bound past loopback, and the hosting one when the
   * network switch is on. Both take the key; neither exists by default.
   */
  const links: { where: string; port: number; url: string }[] = [];
  const add = (port: number) => {
    for (const where of state.addresses) {
      const url = `http://${where}:${port}/host/${key}`;
      if (!links.some((l) => l.url === url)) links.push({ where, port, url });
    }
  };
  if (BOUND_WIDE) add(ownPort);
  if (state.on && state.port) add(state.port);

  return c.json({
    key,
    wide: BOUND_WIDE,
    hosting: state.on,
    addresses: state.addresses,
    links,
  });
});

api.get("/hosting", (c) => c.json(hostingState(publicPort())));

api.put("/hosting", async (c) => {
  const { on } = await c.req.json().catch(() => ({}));
  // A code waiting for a door that has just shut is a code for nothing.
  if (!on) pairing = null;
  return c.json(setHosting(!!on, publicPort()));
});

api.get("/door", (c) => c.json(doorState()));

api.post("/door", async (c) => {
  // The public listener, never the ordinary one — see serve.ts. Pointing a
  // tunnel at the ordinary port is exactly the mistake this exists to stop.
  return c.json(await openDoor(publicPort()));
});

api.delete("/door", (c) => c.json(closeDoor()));

// ---- the guest's half -----------------------------------------------------

/** Everything a guest is allowed to know, in one shape. */
function tableState(share: any, player: any) {
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(share.chat_id) as any;
  const msgs = db.query(
    "SELECT id, role, name, content, created_at FROM messages WHERE chat_id = ? ORDER BY created_at, rowid",
  ).all(share.chat_id) as any[];
  // Who the narrator is. A guest has no cast to look them up in, so without
  // this every reply at the table is written by nobody.
  const host = chat
    ? (db.query("SELECT name, avatar FROM characters WHERE id = ?").get(chat.character_id) as any)
    : null;
  /*
   * And who the host is. The host's older turns were saved unsigned — at home
   * an unsigned turn is "mine" — and a guest's page, given nothing else, drew
   * every one of them as "You", as though the guest had said them.
   */
  const me = whoAmI(chat?.persona_id);
  return {
    table: { id: share.id, name: share.name },
    chat: {
      id: chat?.id ?? "", title: chat?.title ?? "", mode: getSettings().mode,
      character_name: host?.name ?? "", character_avatar: host?.avatar ?? "",
    },
    host: { name: me.name, avatar: me.avatar ?? "" },
    you: publicPlayer(player),
    players: playersAt(share.id),
    turn: turnAt(share),
    messages: msgs,
    fight: fightIn(share.chat_id),
    // Story World, in a line: the full view is fetched only when opened.
    world: worldSummary(share.chat_id),
    // What the table hears, as far as the host shares it (src/tablemedia.ts).
    media: tableMedia(share, chat),
  };
}

/**
 * What a guest's page may play: the chat's ambience, its playlist (ids and titles, nothing else of the library), and
 * whether ▶ will read replies aloud. Each is null or false unless the host shares it.
 */
function tableMedia(share: any, chat: any) {
  const on = sharingOf(share?.sharing);
  let music: { tracks: { id: string; title: string }[]; shuffle: boolean } | null = null;
  if (on.music && chat) {
    const p = playlistOf((() => { try { return JSON.parse(chat.music || "{}"); } catch { return {}; } })());
    const known = new Map((db.query("SELECT id, title FROM tracks WHERE deleted_at IS NULL").all() as any[]).map((t) => [t.id, t.title]));
    const tracks = p.tracks.filter((id) => known.has(id)).map((id) => ({ id, title: String(known.get(id)) }));
    music = tracks.length ? { tracks, shuffle: p.shuffle } : null;
  }
  return {
    ambience: on.ambience ? (chat?.ambience || null) : null,
    music,
    voice: on.voice && !!elevenKey(),
  };
}

/** Anyone at this chat's table is told what it now hears: after the host changes the sharing, the ambience or the playlist. */
function mediaChanged(chatId: string) {
  const share = db.query("SELECT * FROM shares WHERE chat_id = ? AND open = 1 LIMIT 1").get(chatId) as any;
  if (!share) return;
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(chatId) as any;
  publish(share.id, "media", { media: tableMedia(share, chat) });
}

/** The host's choice of what the table hears. Host-only: not on the guest allow-list. */
api.put("/shares/:id/sharing", async (c) => {
  const row = shareOf(c.req.param("id"));
  if (!row) return c.json({ error: "No such table." }, 404);
  const next = withSharing(row.sharing, await c.req.json().catch(() => ({})));
  db.query("UPDATE shares SET sharing = ? WHERE id = ?").run(JSON.stringify(next), row.id);
  mediaChanged(row.chat_id);
  return c.json({ ok: true, sharing: next });
});

/** A track of this table's playlist, when the host shares music. Any other track in the library is not here. */
api.get("/table/music/:id/play", (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const chat = db.query("SELECT * FROM chats WHERE id = ?").get(g.share.chat_id) as any;
  const m = tableMedia(g.share, chat).music;
  const id = c.req.param("id");
  if (!m || !m.tracks.some((t) => t.id === id)) return c.json({ error: "That is not playing at this table." }, 404);
  return streamTrack(c, db.query("SELECT file, type FROM tracks WHERE id = ? AND deleted_at IS NULL").get(id));
});

/** A reply at this table, cut into the lines ▶ reads. Only the table's own replies: a guest's text never reaches the key. */
function tableReply(g: any, messageId: unknown) {
  if (!sharingOf(g.share.sharing).voice || !elevenKey()) return { error: "The host is not sharing voice at this table.", status: 403 as const };
  const m = db.query("SELECT id, role, content, character_id, name FROM messages WHERE id = ? AND chat_id = ?")
    .get(String(messageId ?? ""), g.share.chat_id) as any;
  if (!m || m.role !== "assistant") return { error: "Only the story's replies are read aloud here.", status: 404 as const };
  const reads = getSettings().voice_reads === "all" ? "all" : "speech";
  return { m, lines: linesOf(String(m.content ?? "").slice(0, 60_000), reads) };
}

api.post("/table/voice/lines", async (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const { message_id } = await c.req.json().catch(() => ({}));
  const r = tableReply(g, message_id);
  if ("error" in r) return c.json({ error: r.error }, r.status);
  return c.json({ lines: r.lines.map((l) => ({ text: l.text })) });
});

/** Spoken lines, shared between the guests, so one line asked for by four people is paid for once. */
const tableLines = new LineCache();

api.post("/table/voice/speak", async (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const { message_id, line } = await c.req.json().catch(() => ({}));
  const r = tableReply(g, message_id);
  if ("error" in r) return c.json({ error: r.error }, r.status);
  const i = Number(line);
  const l = Number.isInteger(i) && i >= 0 ? r.lines[i] : undefined;
  if (!l) return c.json({ error: "No such line." }, 400);
  const key = LineCache.key(r.m.id, String(r.m.content ?? ""), i);
  const kept = tableLines.get(key);
  const head = (type: string) => ({ "content-type": type, "cache-control": "no-store" });
  if (kept) return new Response(kept.bytes as unknown as BodyInit, { headers: head(kept.type) });
  // The narrator's turn (I-W18) is said in the narrator's voice throughout, as at home.
  const voice = voiceFor(isTellerTurn(r.m) ? "narrator" : l.who, r.m.character_id || "", g.share.chat_id);
  if (!voice) return c.json({ error: "The host has not chosen a voice for this." }, 400);
  const res = await elevenSpeak(l.text.trim().slice(0, 2000), voice, { previous: i ? r.lines[i - 1].text : "" }, c.req.raw.signal);
  if (!res.ok || !/audio/.test(res.headers.get("content-type") || "")) return res;
  const bytes = new Uint8Array(await res.arrayBuffer());
  const type = res.headers.get("content-type") || "audio/mpeg";
  tableLines.set(key, { type, bytes });
  return new Response(bytes as unknown as BodyInit, { headers: head(type) });
});

/** Story World for a seat at the table, seen from that seat's character. */
api.get("/table/world", (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const persona = g.player.persona_id ? (db.query("SELECT name FROM personas WHERE id = ?").get(g.player.persona_id) as any) : null;
  return c.json(tableWorld(g.share.chat_id, persona?.name || g.player.name));
});

api.get("/table/state", (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  return c.json(tableState(g.share, g.player));
});

api.put("/table/me", async (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const { name } = await c.req.json().catch(() => ({}));
  const taken = (db.query("SELECT name FROM players WHERE share_id = ? AND id != ?")
    .all(g.share.id, g.player.id) as any[]).map((r) => r.name);
  const tidy = tidyPlayerName(name ?? g.player.name, taken);
  db.query("UPDATE players SET name = ? WHERE id = ?").run(tidy, g.player.id);
  publish(g.share.id, "players", { players: playersAt(g.share.id) });
  return c.json({ ok: true, you: { ...publicPlayer(g.player), name: tidy } });
});

api.get("/table/me", (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  return c.json(publicPlayer(g.player));
});

api.post("/table/leave", (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  db.query("DELETE FROM players WHERE id = ?").run(g.player.id);
  publish(g.share.id, "players", { players: playersAt(g.share.id) });
  return c.json({ ok: true });
});

/**
 * A guest's turn.
 *
 * Written down and announced, and that is all this route does. It does not
 * generate: the host's copy hears the announcement and answers, so the reply
 * is made with the host's provider and the host's key, and a guest cannot
 * start work on somebody else's account by holding down a button.
 */
api.post("/table/say", async (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const { content = "" } = await c.req.json().catch(() => ({}));
  const text = String(content ?? "").trim();
  if (!text) return c.json({ error: "Nothing to say." }, 400);
  if (text.length > 8000) return c.json({ error: "That is longer than a turn." }, 400);

  /*
   * Whose go it is, when the table has asked for an order.
   *
   * Checked here rather than only in the browser, because the browser is the
   * one place at this table that belongs to the person being checked. A
   * disabled composer is a courtesy; this is the rule.
   */
  const turn = turnAt(g.share);
  if (turn.on && turn.player && turn.player !== g.player.id) {
    const who = seatOrder(g.share.id).find((p) => p.id === turn.player);
    return c.json({ error: `It is ${who?.name || "somebody else"}'s turn.` }, 409);
  }

  const id = uid();
  const at = now();
  db.query(
    "INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES (?,?,?,?,?,?)",
  ).run(id, g.share.chat_id, "user", g.player.name, text, at);
  db.query("UPDATE chats SET updated_at = ? WHERE id = ?").run(at, g.share.chat_id);

  const msg = { id, role: "user", name: g.player.name, content: text, created_at: at };
  publish(g.share.id, "said", { message: msg, by: publicPlayer(g.player) });

  /*
   * Speaking passes the turn on.
   *
   * Rather than waiting for the narrator to answer — which would leave the
   * table staring at a disabled composer for the length of a generation, and
   * would break entirely if the host's copy were closed. This way the next
   * player can be writing while the reply arrives.
   */
  if (turn.on) {
    setTurn(g.share.id, advanceTurn(g.share, g.player.id));
    publishTurn(g.share.id);
  }
  return c.json({ ok: true, message: msg });
});

/**
 * Handing your turn on without using it.
 *
 * Somebody has stepped away from the table, or has nothing to add. Without
 * this, one person in the kitchen stops the game — which is the failure a
 * rotation invites and the reason most tables never enforce one.
 */
api.post("/table/pass", (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const turn = turnAt(g.share);
  if (!turn.on) return c.json({ error: "This table is not taking turns." }, 400);
  // Anyone may pass the turn along, not only its holder: the point is a table
  // that cannot stall, and the person who has wandered off is precisely the
  // one who cannot press this.
  setTurn(g.share.id, advanceTurn(g.share, turn.player));
  publishTurn(g.share.id);
  return c.json({ ok: true, turn: turnAt(shareOf(g.share.id)) });
});

/**
 * Making a character at somebody else's table.
 *
 * The same classes, the same roller, the same sheet the host's own character
 * uses — a guest is a player, not a spectator with a name. Stored against
 * their player id rather than a persona, so joining a table does not quietly
 * add rows to the host's persona list, and leaving takes it with them.
 */
api.get("/table/classes", (c) => {
  if (!guestOf(c)) return c.json({ error: "Not a seat at this table." }, 403);
  // The host's classes, including any they wrote — a guest at your table plays
  // your game, not the one that shipped.
  return c.json(kitsOf("class"));
});

api.get("/table/races", (c) => {
  if (!guestOf(c)) return c.json({ error: "Not a seat at this table." }, 403);
  return c.json(kitsOf("race"));
});

api.post("/table/roll-sheet", async (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const { klass, how } = await c.req.json().catch(() => ({}));
  const sheet = makeSheet(String(klass ?? ""), how === "array" ? "array" : "roll");
  if (!sheet) return c.json({ error: "No such class." }, 400);
  // Their own id, never one from the request: a guest may write their own
  // character and nobody else's, and the way to guarantee that is to not
  // accept an owner at all.
  saveSheet(g.player.id, "player", sheet);
  publish(g.share.id, "players", { players: playersAt(g.share.id) });
  return c.json({ sheet });
});

api.put("/table/sheet", async (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const body = await c.req.json().catch(() => ({}));
  const sheet = normaliseSheet(body.sheet ?? body);
  if (!sheet) return c.json({ error: "That is not a sheet." }, 400);
  saveSheet(g.player.id, "player", sheet);
  publish(g.share.id, "players", { players: playersAt(g.share.id) });
  return c.json({ sheet });
});

/**
 * Your character, carried by you.
 *
 * A seat lives in a cookie, a cookie belongs to one address, and a quick
 * tunnel hands out a new one every time it opens — so the second evening of a
 * campaign the same person on the same phone arrives as a stranger with no
 * character. Accounts would fix it and are the wrong size: passwords, resets
 * and a login screen so that friends can play a game on a machine one of them
 * owns.
 *
 * A passport is the small version. It grants nothing — the invitation is what
 * seats you — it only says what to call you and what your character can do
 * once you are already sitting down. So it can be handed over in the open, and
 * works at anybody's table rather than only at this one.
 */
api.get("/table/passport", (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  return c.json({
    passport: writePassport({
      id: g.player.id,
      name: g.player.name,
      sheet: sheetFor(g.player.id),
      at: now(),
    }),
  });
});

api.post("/table/passport", async (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const { passport } = await c.req.json().catch(() => ({}));
  const p = readPassport(passport);
  if (!p) return c.json({ error: "That is not a passport." }, 400);

  /*
   * The seat this passport came from, if it is still sitting there.
   *
   * A passport is used precisely when somebody has arrived on a new seat — a
   * new address, a new browser — so the old one is the same person and has to
   * go. Left behind it is a ghost at the table holding their name, which then
   * collides with them and turns them into "Dan (2)"; do it twice and the
   * table is a list of empty chairs.
   */
  if (p.id && p.id !== g.player.id) {
    db.query("DELETE FROM players WHERE id = ? AND share_id = ?").run(p.id, g.share.id);
    db.query("DELETE FROM sheets WHERE owner_id = ?").run(p.id);
  }

  const taken = (db.query("SELECT name FROM players WHERE share_id = ? AND id != ?")
    .all(g.share.id, g.player.id) as any[]).map((r) => r.name);
  const name = tidyPlayerName(p.name || g.player.name, taken);
  db.query("UPDATE players SET name = ? WHERE id = ?").run(name, g.player.id);

  /*
   * The sheet is normalised rather than trusted. It arrived as text from
   * somebody's clipboard, which is exactly the shape of thing that turns up
   * with a level of 9e99 in it.
   */
  const sheet = p.sheet ? normaliseSheet(p.sheet) : null;
  if (sheet) saveSheet(g.player.id, "player", sheet);

  publish(g.share.id, "players", { players: playersAt(g.share.id) });
  return c.json({ ok: true, name, sheet });
});

api.post("/table/roll", async (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const { notation = "1d20" } = await c.req.json().catch(() => ({}));
  const roll = rollDice(String(notation ?? "1d20"));
  if (!roll) return c.json({ error: "That is not dice." }, 400);
  logRoll(g.share.chat_id, "dice", roll.notation, describeRoll(roll), roll.total, g.player.name);

  const dice = roll.rolls.reduce((x, y) => x + y, 0);
  const thrown = {
    label: roll.notation, total: roll.total, die: dice, modifier: roll.modifier,
    faces: { min: roll.count, max: roll.count * roll.sides },
    parts: [
      { label: `${roll.count}d${roll.sides}`, value: dice },
      ...(roll.modifier ? [{ label: roll.modifier < 0 ? "penalty" : "bonus", value: roll.modifier }] : []),
    ],
  };
  // Everybody at the table watches the same die land, which is most of the
  // point of rolling in company.
  publish(g.share.id, "rolled", { thrown, by: publicPlayer(g.player) });
  return c.json({ ...thrown, text: describeRoll(roll) });
});

/**
 * The table's live feed.
 *
 * One socket per person, fed by the room in share.ts. Everything that happens
 * — a turn, the narrator's reply arriving token by token, a die, somebody
 * joining or leaving — comes down here, so nobody has to poll and nobody sees
 * a different version of the evening.
 */
api.get("/table/live", (c) => {
  const g = guestOf(c);
  if (!g) return c.json({ error: "Not a seat at this table." }, 403);
  const share = g.share;

  // Let go of on any of the three ways a reader goes: the request aborted, the stream cancelled, or a write that
  // fails. Only the first was heard, and not every runtime raises it for a reader whose phone simply went quiet:
  // each such seat kept its listener and its fifteen-second beat for as long as the app ran.
  let stop = () => {};
  const stream = new ReadableStream({
    cancel() { stop(); },
    start(controller) {
      const enc = new TextEncoder();
      let alive = true;
      const push = (s: string) => {
        if (!alive) return;
        try { controller.enqueue(enc.encode(s)); } catch { stop(); }
      };
      const emit = (event: string, data: unknown) =>
        push(`data: ${JSON.stringify({ event, ...(data as object) })}\n\n`);

      emit("hello", tableState(share, g.player));
      const off = subscribe(share.id, emit);
      /*
       * A heartbeat the browser can see, not just one the socket can feel.
       *
       * This used to be an SSE comment — `: keep-alive` — which keeps the
       * connection warm and is invisible to the page: the EventSource parser
       * eats comment lines without firing anything. So a guest had no way to
       * tell a quiet table from a dead socket, and on iOS that difference is
       * the whole feature. Safari suspends and reaps these connections on its
       * own schedule, and the readyState it leaves behind can still say OPEN
       * while nothing will ever arrive again — which looks exactly like a
       * table where nobody is talking, until you reload and find six replies
       * waiting.
       *
       * As an event, the page can time it. See the watchdog in app.js.
       */
      // The same beat says this seat is still filled. See seatOrder.
      const beat = setInterval(() => {
        emit("ping", { at: Date.now() });
        try { db.query("UPDATE players SET seen_at = ? WHERE id = ?").run(now(), g.player.id); } catch {}
      }, 15_000);

      stop = () => {
        if (!alive) return;
        alive = false;
        clearInterval(beat);
        off();
        try { controller.close(); } catch {}
      };
      c.req.raw.signal?.addEventListener("abort", stop);
    },
  });

  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
});

/**
 * The door.
 *
 * Someone clicks the link you sent them and this is what happens: the
 * invitation is checked, a seat is made, a token for that seat is set as a
 * cookie, and they are sent to the app, which sees the cookie and runs as a
 * guest. No account, no password, no e-mail — the link *is* the credential,
 * which is why it is 128 bits and why closing the table turns it off.
 *
 * Deliberately outside the gate: nobody arriving here has a token yet, so
 * requiring one would mean nobody could ever get one.
 *
 * A cookie rather than a header, because the live feed is an EventSource and
 * an EventSource cannot send headers. HttpOnly so a stray script on the page
 * cannot read somebody's seat back out. Not `Secure`, because the same link
 * has to work over a plain-http LAN as over an https tunnel, and a cookie that
 * silently fails on half the ways people will use this is worse than one that
 * rides an already-trusted network.
 */
app.get("/join/:token", (c) => {
  const token = c.req.param("token");
  const share = db.query("SELECT * FROM shares WHERE token = ? AND open = 1").get(token) as any;
  if (!share || !sameToken(share.token, token)) {
    return c.html(
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<title>Hearth</title><style>body{background:#16110e;color:#e6d8bd;font:16px/1.6 Georgia,serif;` +
      `display:grid;place-items:center;height:100dvh;margin:0;text-align:center;padding:2rem}` +
      `h1{font-size:1.3rem;font-weight:400;letter-spacing:.05em}p{color:#a8937a;max-width:32ch}</style>` +
      `<div><h1>That table has closed.</h1><p>Ask whoever invited you for a fresh link — an old one ` +
      `stops working the moment the table is shut, which is the point of it.</p></div>`,
      410,
    );
  }

  /*
   * Coming back is not the same as arriving. A link opened twice, or reloaded,
   * or followed again the next evening should sit you back in the seat you had
   * rather than filling the table with copies of you.
   */
  const existing = playerToken(c);
  const seated = existing
    ? (db.query("SELECT * FROM players WHERE token = ? AND share_id = ?").get(existing, share.id) as any)
    : null;

  let token2 = seated?.token;
  if (!seated) {
    const taken = (db.query("SELECT name FROM players WHERE share_id = ?").all(share.id) as any[]).map((r) => r.name);
    token2 = newToken();
    db.query(
      "INSERT INTO players (id, share_id, token, name, persona_id, host, seen_at, created_at) VALUES (?,?,?,?,?,0,?,?)",
    ).run(uid(), share.id, token2, tidyPlayerName("", taken), null, now(), now());
    publish(share.id, "players", {
      players: (db.query("SELECT * FROM players WHERE share_id = ? ORDER BY created_at, rowid").all(share.id) as any[])
        .map(publicPlayer),
    });
  }

  c.header("set-cookie",
    `${PLAYER_COOKIE}=${encodeURIComponent(token2)}; Path=/; Max-Age=${60 * 60 * 24 * 90}; HttpOnly; SameSite=Lax`);
  return c.redirect("/?at=table", 302);
});

/**
 * Claiming this server as its host, from somewhere that is not this machine.
 *
 * The key is printed on the console when Hearth binds to an address other
 * than loopback, and written beside the database. Both places need access to
 * the machine already, which is the point: the key says "I am the person who
 * started this", and nothing on the network can say that for you.
 *
 * Exchanged once for a cookie so it stops travelling in URLs — where it would
 * sit in history, in logs, and in whatever the browser syncs. HttpOnly, so a
 * bad extension cannot read it back out.
 */
/* ---- pairing a device of your own -------------------------------------------
 *
 * The other way into your own Hearth from another device, for when that
 * device is a computer and the key is thirty-odd characters to type by hand.
 *
 * The phone shows a six-digit code; the computer, arriving at the phone's
 * address with no key, is asked for it; the right code is exchanged for the
 * same cookie /host/:key hands out, and the computer is yours from then on.
 * One code at a time, gone after five minutes, after its first use, or after
 * five wrong guesses — a million codes and five tries is not something to
 * guess your way through, and a code that has been shown once is not a
 * password to keep lying about.
 */
const PAIR_LIFE = 5 * 60 * 1000;
const PAIR_TRIES = 5;
let pairing: { code: string; until: number; tries: number } | null = null;

/** Host only, like everything under /api that guests are not allowed. */
api.post("/pair/start", (c) => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const code = String(buf[0] % 1_000_000).padStart(6, "0");
  pairing = { code, until: now() + PAIR_LIFE, tries: 0 };
  return c.json({ code, until: pairing.until });
});

api.delete("/pair", (c) => {
  pairing = null;
  return c.json({ ok: true });
});

/** Outside /api, because the caller has nothing yet that would get it past the gate. */
app.post("/pair", async (c) => {
  const { code } = await c.req.json().catch(() => ({}));
  const live = pairing && pairing.until > now() ? pairing : null;
  if (!live) {
    pairing = null;
    return c.json({ error: "There is no code waiting. Make a new one on your phone." }, 403);
  }
  if (!sameToken(live.code, String(code ?? "").replace(/\D/g, ""))) {
    live.tries++;
    if (live.tries >= PAIR_TRIES) pairing = null;
    return c.json({ error: live.tries >= PAIR_TRIES
      ? "Too many wrong codes. Make a new one on your phone."
      : "That is not the code." }, 403);
  }
  pairing = null;
  c.header("set-cookie",
    `${HOST_COOKIE}=${encodeURIComponent(hostKey())}; Path=/; Max-Age=${60 * 60 * 24 * 365}; HttpOnly; SameSite=Lax`);
  return c.json({ ok: true });
});

app.get("/host/:key", (c) => {
  const given = String(c.req.param("key") ?? "");
  if (!sameToken(hostKey(), given)) {
    return c.text("That is not this hearth's key.", 403);
  }
  c.header("set-cookie",
    `${HOST_COOKIE}=${encodeURIComponent(given)}; Path=/; Max-Age=${60 * 60 * 24 * 365}; HttpOnly; SameSite=Lax`);
  return c.redirect("/", 302);
});

app.route("/api", api);

/**
 * Anything a route did not expect, answered the way every route answers: JSON with an error the page can
 * show, rather than a bare "Internal Server Error" it cannot read. A body that is not JSON is the asker's
 * mistake and says so; anything else is ours, and is written down.
 */
const onError = (err: Error, c: any) => {
  if (err instanceof SyntaxError && /JSON/i.test(err.message)) return c.json({ error: "That request could not be read." }, 400);
  // A file upload sent as something else: nothing to read, and nothing wrong on this side.
  if (/form ?data|multipart|boundary|MIME type/i.test(String(err?.message ?? ""))) return c.json({ error: "That was not a file upload." }, 400);
  console.error(`[error] ${c.req.method} ${c.req.path}:`, err?.stack || err);
  return c.json({ error: `Something went wrong: ${err?.message || "an unexpected error"}.` }, 500);
};
api.onError(onError);
app.onError(onError);

/**
 * Everything below this line used to live here too: mounting `/uploads/*`
 * and `/*` as static file servers, and the Bun-serve bootstrap at the very
 * bottom. Both are genuinely platform-specific — Bun and Node serve static
 * files through different APIs, and only Bun understands the `export default
 * { port, fetch, idleTimeout }` shape. `app` is the entire, complete Hono
 * application; how a given OS listens for a request is not this file's
 * problem. `src/serve.ts` (desktop, Bun) and `mobile/server/serve.mobile.ts`
 * (Android, Node) each add their own static mounts to this same `app` and
 * start their own listener. The test suite calls `app.fetch(request)`
 * directly and needs neither file.
 */
export { app };
