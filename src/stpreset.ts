/**
 * A SillyTavern preset's macros, evaluated for one take (I-W28; docs/st-compat-2026-12.md).
 *
 * The preset's enabled prompts are evaluated in the order its prompt list gives them, on one variable store, as
 * SillyTavern does, so `{{.conflict = off}}` in one prompt switches off an `{{if .conflict}}` section in a later one.
 *
 * Where the variables come from is Hearth's deliberate deviation (approved 20 Dec). SillyTavern keeps one store per
 * chat and adds every generation's changes to it, so a swipe or a regenerate runs the preset again on top of the take
 * it replaces and counters drift. Hearth keeps the state each take left on that take (`messages.st_vars`, one entry per
 * swipe): a new take starts from the state of the take before it in the conversation as it now stands, so a swipe,
 * a regenerate, a continue, an edit, a deleted message or a branch all start where that point of the story was.
 * Nothing is written while assembling; the generate route stores the state with the reply. `/inspect` and
 * impersonation therefore never change anything. Global variables (`$x`) belong to no chat and are kept in the
 * settings as upstream keeps them, committed with each reply.
 */
import { evaluate, usesMacros, type Vars, type Warning } from "./stmacro";

export type StBlock = { name: string; content: string; marker?: string; enabled?: boolean };

/** Whether these prompts need the engine: any text beyond {{char}}/{{user}} macros. */
export function needsEngine(blocks: StBlock[]): boolean {
  return blocks.some((b) => !!b.content && usesMacros(b.content));
}

/** The state one take left, by its swipe: null where the take was made before this existed, or by a plain preset. */
export function takeVars(row: { st_vars?: string | null; swipe_index?: number | null }): Vars | null {
  if (!row?.st_vars) return null;
  try {
    const list = JSON.parse(row.st_vars);
    const v = Array.isArray(list) ? list[Number(row.swipe_index ?? 0)] : null;
    return v && typeof v === "object" ? (v as Vars) : null;
  } catch { return null; }
}

/** Where a new take starts: the state the latest earlier take with one left, or nothing. */
export function baseVars(history: { st_vars?: string | null; swipe_index?: number | null }[]): Vars {
  for (let i = history.length - 1; i >= 0; i--) {
    const v = takeVars(history[i]);
    if (v) return JSON.parse(JSON.stringify(v));
  }
  return {};
}

/** A take's list with `state` at `index`, the other swipes' states kept. */
export function withTake(stored: string | null | undefined, index: number, state: Vars): string {
  let list: unknown[] = [];
  try { const p = JSON.parse(stored || "[]"); if (Array.isArray(p)) list = p; } catch {}
  while (list.length < index) list.push(null);
  list[index] = state;
  return JSON.stringify(list);
}

export type Rendered<B> = { blocks: B[]; locals: Vars; globals: Vars; warnings: (Warning & { block: string })[] };

/**
 * Evaluates each block's text in list order on copies of the stores. Blocks keep their place; the text is replaced by
 * what it evaluated to. The caller's stores are never touched.
 */
export function renderBlocks<B extends StBlock>(
  blocks: B[],
  start: { locals: Vars; globals: Vars },
  values: Record<string, string | (() => string)>,
  pickKey: string,
  lastMessageAt: Date | null,
): Rendered<B> {
  const locals: Vars = JSON.parse(JSON.stringify(start.locals ?? {}));
  const globals: Vars = JSON.parse(JSON.stringify(start.globals ?? {}));
  const warnings: Rendered<B>["warnings"] = [];
  const out = blocks.map((b, i) => {
    if (!b.content) return b;
    const r = evaluate(b.content, { locals, globals, values, pickKey: `${pickKey}:${i}`, lastMessageAt });
    for (const w of r.warnings) warnings.push({ ...w, block: b.name });
    return { ...b, content: r.text };
  });
  return { blocks: out, locals, globals, warnings };
}

/** Which SillyTavern generation type a Hearth mode is, for `{{lastGenerationType}}`. */
export const GENERATION: Record<string, string> = { reply: "normal", swipe: "swipe", continue: "continue", impersonate: "impersonate", silent: "normal" };

/**
 * The context macros' values from Hearth's own data. Character fields are given as written (SillyTavern substitutes
 * them where they are sent, not inside a macro's value).
 */
export function stValues(
  char: { name: string; description?: string; personality?: string; scenario?: string; mes_example?: string; first_message?: string; system_prompt?: string; post_history?: string; creator_notes?: string; character_version?: string },
  me: { name: string; description?: string },
  history: { role: string; content: string; id?: string; swipe_index?: number }[],
  s: Record<string, string>,
  mode: string,
): Record<string, string | (() => string)> {
  const said = history.filter((h) => h.role === "user" || h.role === "assistant");
  const last = (role?: string) => () => [...said].reverse().find((h) => !role || h.role === role)?.content ?? "";
  return {
    user: me.name, char: char.name, group: char.name, groupnotmuted: char.name, notchar: me.name,
    description: char.description ?? "", personality: char.personality ?? "", scenario: char.scenario ?? "",
    persona: me.description ?? "", mesexamplesraw: char.mes_example ?? "", mesexamples: char.mes_example ?? "",
    charfirstmessage: char.first_message ?? "", charprompt: char.system_prompt ?? "", charinstruction: char.post_history ?? "",
    creatornotes: char.creator_notes ?? "", version: char.character_version ?? "",
    model: s.model ?? "", ismobile: "false", lastgenerationtype: GENERATION[mode] ?? "normal",
    maxcontext: s.context_tokens ?? "", maxresponse: s.max_tokens ?? "", maxprompt: "",
    lastmessage: last(), lastusermessage: last("user"), lastcharmessage: last("assistant"), input: last("user"),
    lastmessageid: String(Math.max(0, said.length - 1)), lastswipeid: "", currentswipeid: "",
  };
}

/** The card's fields that carry macros, in the order SillyTavern evaluates them before the preset (reference, 20 Dec). */
export const CARD_FIELDS = ["system_prompt", "mes_example", "description", "personality", "persona", "scenario", "post_history", "creator_notes"] as const;
export type CardFields = Partial<Record<(typeof CARD_FIELDS)[number], string>>;

/** The context macros that stand for a card field. Inside a card field they are empty, as upstream gives them there. */
const CARD_MACROS = ["description", "personality", "scenario", "persona", "mesexamples", "mesexamplesraw", "charprompt",
  "charinstruction", "version", "chardepthprompt", "creatornotes", "charfirstmessage"];

/** Whether the card or the persona has anything for the engine beyond {{char}}/{{user}}. */
export function cardNeedsEngine(f: CardFields): boolean {
  return CARD_FIELDS.some((k) => !!f[k] && usesMacros(f[k]!));
}

/**
 * Evaluates the card's fields in upstream's order on copies of the stores, before the preset's prompts, so a variable a
 * description sets is read by the preset and a switch the preset sets is not yet seen by the card. Each field is
 * evaluated once per take: upstream evaluates scenario and personality again for its format strings, evaluates a field
 * again wherever a prompt names it (`{{description}}`), and its prompt manager runs the whole prompt again after each
 * generation to count tokens, so a counter in a card field advances more than once a turn there (approved deviation,
 * the same as the per-take store's).
 */
export function renderCard(
  fields: CardFields,
  start: { locals: Vars; globals: Vars },
  values: Record<string, string | (() => string)>,
  pickKey: string,
  lastMessageAt: Date | null,
): { fields: CardFields; locals: Vars; globals: Vars; warnings: (Warning & { block: string })[] } {
  const locals: Vars = JSON.parse(JSON.stringify(start.locals ?? {}));
  const globals: Vars = JSON.parse(JSON.stringify(start.globals ?? {}));
  const inner = { ...values };
  for (const k of CARD_MACROS) inner[k] = "";
  const warnings: (Warning & { block: string })[] = [];
  const out: CardFields = { ...fields };
  for (const k of CARD_FIELDS) {
    const text = fields[k];
    if (!text) continue;
    // The card's own system prompt and instructions keep {{original}} for the pass that puts the preset's text in it,
    // as upstream defers it there (deferOriginal); elsewhere it is nothing.
    const vals = k === "system_prompt" || k === "post_history" ? { ...inner, original: "{{original}}" } : inner;
    const r = evaluate(text, { locals, globals, values: vals, pickKey: `${pickKey}:card:${k}`, lastMessageAt });
    for (const w of r.warnings) warnings.push({ ...w, block: `Card: ${k.replace("_", " ")}` });
    out[k] = r.text;
  }
  return { fields: out, locals, globals, warnings };
}
