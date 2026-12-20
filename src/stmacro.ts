/**
 * SillyTavern's macro language, evaluated the way SillyTavern 1.20.1 evaluates it (I-W28).
 *
 * An independent implementation. SillyTavern is AGPL-3.0 and Hearth is MIT, so nothing here is taken from its source.
 * The behaviour is SillyTavern's documented behaviour, settled wherever the documentation is silent by asking a pinned
 * local SillyTavern (1.20.1, upstream commit 591f1eb) what it does with each case. Those answers are frozen in
 * `stmacro.fixtures.json` and every one is a test (`stmacro.test.ts`). See `docs/st-compat-2026-12.md`.
 *
 * What the language is, in short:
 * - `{{name}}`, `{{name::a::b}}`, `{{name rest of line}}`, legacy `{{name:rest}}`. Names ignore case.
 * - Flags before the name: `#` keeps a scoped block's whitespace, `/` closes a block; `!` `?` `~` `>` are accepted
 *   and do nothing yet, as upstream.
 * - Any macro can take its last argument as a block: `{{if cond}}…{{else}}…{{/if}}`, `{{//}}…{{///}}`. A block's
 *   output is de-indented by its first non-empty line and trimmed, unless the opener carries `#`.
 * - Variables: `{{.x}}` (the chat's) and `{{$x}}` (everyone's), with `= += -= ++ -- || ?? ||= ??= == != > >= < <=`,
 *   and the `setvar`/`getvar` family.
 * - Inner macros are evaluated first, left to right; an `if` evaluates only the branch it takes, and `||`/`??` only
 *   what they need.
 * - What is not a macro, or not a valid use of one, is left as it was written (its inner macros evaluated), exactly as
 *   upstream does. Unlike upstream, it is also reported: see `warnings`.
 * - Afterwards: a bare `{{trim}}` eats the line breaks around it, and `\{` `\}` become braces.
 */

export type Warning = {
  /**
   * unknown: not a macro at all (left as written, as upstream).
   * invalid: a macro used wrongly — the wrong arguments (left as written, as upstream).
   * unsupported: a macro that needs something Hearth has not got (an extension, a text-completion backend); it
   *   evaluates as upstream does without that thing, usually to nothing.
   * equivalent: answered from Hearth's own counterpart (a recap for SillyTavern's summary).
   * malformed: braces that never close, or a closing tag with nothing to close.
   */
  kind: "unknown" | "invalid" | "unsupported" | "equivalent" | "malformed";
  macro: string;
  detail: string;
};

/** A variable's value: what was set, as SillyTavern keeps it (numbers stay numbers, JSON objects stay objects). */
export type VarValue = string | number | boolean | null | Record<string, unknown> | unknown[];
export type Vars = Record<string, VarValue>;

export type MacroEnv = {
  /** The chat's variables (`.x`, setvar): changed in place. Pass a copy to evaluate without consequence. */
  locals: Vars;
  /** Everyone's variables (`$x`, setglobalvar): changed in place. */
  globals: Vars;
  /** Values of the context macros, by lower-case name: `user`, `char`, `description`, … Absent reads as "". */
  values?: Record<string, string | (() => string)>;
  /** Macros Hearth answers from its own counterpart rather than SillyTavern's: reported as equivalent. */
  equivalents?: Set<string>;
  rng?: () => number;
  now?: () => Date;
  /** What `{{pick}}` is stable for: the chat, and where in which text. */
  pickKey?: string;
  /** When the last message came, for `{{idleDuration}}`. */
  lastMessageAt?: Date | null;
};

export type Evaluation = { text: string; warnings: Warning[] };

// ── Parsing ─────────────────────────────────────────────────────────────────────────────────────────────────────

type Node = string | Macro;
type Macro = {
  /** The whole `{{…}}` as written, for leaving it as it was. */
  source: string;
  /** Where it began in the text being evaluated: `{{pick}}`'s position. */
  at: number;
  /** What is between the braces: text and inner macros. */
  body: Node[];
  flags: string;
  /** Lower-case name, `//` for a comment, "" for a variable shorthand or nothing recognisable. */
  name: string;
  /** For `.x` / `$x`. */
  shorthand?: { scope: "local" | "global"; name: string; op: string; value: Node[] };
  /** The arguments, each a list of text and inner macros; null when what follows the name is not an argument list. */
  args: Node[][] | null;
  /** A block's content, once matched with its closing tag. */
  block?: { content: Node[]; closer: Macro };
};

const FLAG_CHARS = "#/!?~>";
const NAME = /^[A-Za-z_][A-Za-z0-9_-]*/;
const VAR_NAME = /^[A-Za-z][A-Za-z0-9_-]*/;
const OPS = ["++", "--", "||=", "??=", "||", "??", "+=", "-=", "==", "!=", ">=", "<=", ">", "<", "="];

/** Text into a list of text and macros. Braces that never close stay text. */
function parse(text: string, offset = 0, warnings: Warning[]): Node[] {
  const out: Node[] = [];
  let i = 0;
  let plain = "";
  while (i < text.length) {
    const open = text.indexOf("{{", i);
    if (open < 0) { plain += text.slice(i); break; }
    const close = matchClose(text, open);
    if (close < 0) {
      // Never closed: what is left is text, as upstream leaves it.
      warnings.push({ kind: "malformed", macro: text.slice(open, open + 24), detail: "opening braces with no closing braces" });
      plain += text.slice(i);
      break;
    }
    plain += text.slice(i, open);
    if (plain) { out.push(plain); plain = ""; }
    const inner = text.slice(open + 2, close);
    out.push(readMacro(text.slice(open, close + 2), inner, offset + open, offset + open + 2, warnings));
    i = close + 2;
  }
  if (plain) out.push(plain);
  return group(out, warnings);
}

/** The index of the `}}` that closes the `{{` at `open`, counting nested pairs; -1 if none. */
function matchClose(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length - 1; i++) {
    if (text[i] === "{" && text[i + 1] === "{") { depth++; i++; continue; }
    if (text[i] === "}" && text[i + 1] === "}") { depth--; if (depth === 0) return i; i++; }
  }
  return -1;
}

function readMacro(source: string, inner: string, at: number, innerAt: number, warnings: Warning[]): Macro {
  const body = parse(inner, innerAt, warnings);
  const m: Macro = { source, at, body, flags: "", name: "", args: null };
  // The header is in the leading text: flags, then a name or a variable.
  let head = typeof body[0] === "string" ? (body[0] as string) : "";
  const rest = body.slice(typeof body[0] === "string" ? 1 : 0);
  let j = 0;
  for (;;) {
    while (j < head.length && /\s/.test(head[j])) j++;
    if (head[j] === "/") {
      let n = 0;
      while (head[j + n] === "/") n++;
      if (n >= 2) { m.flags += "/".repeat(n - 2); j += n - 2; break; } // `//` is the comment's name; `///` closes it
      m.flags += "/"; j++; continue;
    }
    if (head[j] && FLAG_CHARS.includes(head[j])) { m.flags += head[j]; j++; continue; }
    break;
  }
  head = head.slice(j);
  // A variable shorthand.
  if (head[0] === "." || head[0] === "$") {
    const scope = head[0] === "." ? "local" : "global";
    let k = 1;
    while (k < head.length && /\s/.test(head[k])) k++;
    const found = VAR_NAME.exec(head.slice(k));
    // Hyphens may be inside a name but not end it: `.n--` is n, decremented.
    const nm = found && [found[0].replace(/-+$/, "")];
    if (!nm || !nm[0]) return m;
    k += nm[0].length;
    const after = head.slice(k).replace(/^\s+/, "");
    const op = OPS.find((o) => after.startsWith(o)) ?? "";
    const tail = after.slice(op.length);
    if (!op && after.trim()) return m;
    if ((op === "++" || op === "--") && (tail.trim() || rest.length)) return m;
    const value = trimNodes([...(tail ? [tail] : []), ...rest]);
    if (!op && rest.length) return m;
    m.shorthand = { scope, name: nm[0], op, value };
    return m;
  }
  // A comment takes everything after `//` as its text.
  if (head.startsWith("//")) {
    m.name = "//";
    const tail = head.slice(2).replace(/^(::|:|\s+)/, "");
    const arg = trimNodes([...(tail ? [tail] : []), ...rest]);
    m.args = arg.length ? [arg] : [];
    return m;
  }
  const nm = NAME.exec(head);
  if (!nm) return m;
  m.name = nm[0].toLowerCase();
  const tail = head.slice(nm[0].length);
  const after = [...(tail ? [tail] : []), ...rest];
  m.args = argsOf(after);
  return m;
}

/** What follows a name: nothing, `::a::b`, ` rest`, or legacy `:rest`. Anything else is no argument list (null). */
function argsOf(after: Node[]): Node[][] | null {
  if (!after.length) return [];
  const first = after[0];
  if (typeof first !== "string") return null; // a name run straight into a macro
  if (first.startsWith("::")) {
    const parts: Node[][] = [[]];
    const pieces: Node[] = [first.slice(2), ...after.slice(1)];
    for (const p of pieces) {
      if (typeof p !== "string") { parts[parts.length - 1].push(p); continue; }
      const bits = p.split("::");
      bits.forEach((b, i) => { if (i) parts.push([]); if (b) parts[parts.length - 1].push(b); });
    }
    return parts.map(trimNodes);
  }
  if (/^\s/.test(first) || first.startsWith(":")) {
    const arg = trimNodes([first.startsWith(":") ? first.slice(1) : first, ...after.slice(1)]);
    return arg.length ? [arg] : [];
  }
  return null;
}

/** Whitespace off both ends of an argument, as upstream trims every argument. */
function trimNodes(nodes: Node[]): Node[] {
  const out = nodes.filter((n) => n !== "");
  if (typeof out[0] === "string") out[0] = (out[0] as string).replace(/^\s+/, "");
  const last = out.length - 1;
  if (typeof out[last] === "string") out[last] = (out[last] as string).replace(/\s+$/, "");
  return out.filter((n) => n !== "");
}

/**
 * Whether a macro can open a block: it takes another argument (an `if` with only its condition), or it is a comment,
 * which upstream always pairs with `{{///}}`.
 */
function opens(n: Macro): boolean {
  if (!n.name || n.flags.includes("/") || n.shorthand) return false;
  if (n.name === "//" || n.name === "comment") return true;
  const def = REGISTRY.get(n.name);
  return !!def && n.args !== null && n.args.length < def.max;
}

/** Pairs each macro with its closing tag, where it has one, at this level. An `if` is split at its own `{{else}}` first. */
function group(nodes: Node[], warnings: Warning[]): Node[] {
  const out: Node[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (typeof n === "string" || !opens(n)) { out.push(n); continue; }
    let depth = 0, end = -1;
    for (let k = i + 1; k < nodes.length; k++) {
      const c = nodes[k];
      if (typeof c === "string" || c.name !== n.name || c.shorthand) continue;
      if (c.flags.includes("/")) { if (depth === 0) { end = k; break; } depth--; }
      else if (opens(c)) depth++;
    }
    if (end < 0) { out.push(n); continue; }
    const inner = nodes.slice(i + 1, end);
    let content: Node[];
    if (n.name === "if") {
      // The else that belongs to this if: the first one outside any if nested in it.
      let d = 0, at = -1;
      for (let k = 0; k < inner.length; k++) {
        const c = inner[k];
        if (typeof c === "string" || c.shorthand) continue;
        if (c.name === "if") { if (c.flags.includes("/")) d--; else if (opens(c)) d++; }
        else if (c.name === "else" && !c.flags.includes("/") && d === 0) { at = k; break; }
      }
      content = at < 0 ? group(inner, warnings) : [...group(inner.slice(0, at), warnings), inner[at], ...group(inner.slice(at + 1), warnings)];
    } else content = group(inner, warnings);
    n.block = { content, closer: nodes[end] as Macro };
    out.push(n);
    i = end;
  }
  return out;
}

// ── Evaluation ──────────────────────────────────────────────────────────────────────────────────────────────────

const TRIM_MARK = "\u0001TRIM\u0001";
/** A value going into a variable: an unscoped {{trim}} has nothing to trim there and is kept as written, as upstream keeps it. */
const kept = (v: string) => v.split(TRIM_MARK).join("{{trim}}");

type Ctx = { env: MacroEnv; warnings: Warning[]; registry: Map<string, Def> };

type Def = {
  /** Fewest and most arguments; most = Infinity for a list. */
  min: number;
  max: number;
  /** Arguments evaluated only by the macro itself (`if`). */
  lazy?: boolean;
  run: (args: string[], c: Ctx, m: Macro, raw?: Node[][]) => string | null;
  /** What Hearth lacks for it: shown as unsupported when used. */
  lacks?: string;
};

/** Evaluate SillyTavern macros in a text. Variables in `env` change in place, as a real generation's would. */
export function evaluate(text: string, env: MacroEnv): Evaluation {
  const warnings: Warning[] = [];
  const legacy = String(text ?? "")
    .replace(/<USER>/gi, "{{user}}").replace(/<BOT>/gi, "{{char}}").replace(/<CHAR>/gi, "{{char}}")
    .replace(/<CHARIFNOTGROUP>/gi, "{{charIfNotGroup}}").replace(/<GROUP>/gi, "{{group}}");
  const nodes = parse(legacy, 0, warnings);
  const c: Ctx = { env, warnings, registry: REGISTRY };
  let out = run(nodes, c);
  out = out.replace(/(?:\r?\n)*\u0001TRIM\u0001(?:\r?\n)*/g, "");
  out = out.replace(/\\([{}])/g, "$1");
  return { text: out, warnings: dedupe(warnings) };
}

function dedupe(ws: Warning[]): Warning[] {
  const seen = new Set<string>();
  return ws.filter((w) => { const k = `${w.kind}\u0000${w.macro}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

function run(nodes: Node[], c: Ctx): string {
  let s = "";
  for (const n of nodes) s += typeof n === "string" ? n : call(n, c);
  return s;
}

/** A macro as it was written, its inner macros evaluated: what upstream leaves for anything it cannot use. */
function asWritten(m: Macro, c: Ctx): string {
  // A macro that evaluates its own arguments (if) never got to: as written, inner macros and all.
  const lazy = !!c.registry.get(m.name)?.lazy;
  const opened = lazy ? m.source : `{{${run(m.body, c)}}}`;
  if (!m.block) return opened;
  return opened + run(m.block.content, c) + m.block.closer.source;
}

function call(m: Macro, c: Ctx): string {
  if (m.shorthand) return shorthand(m, c);
  if (!m.name) {
    c.warnings.push({ kind: "unknown", macro: m.source.slice(0, 40), detail: "not a macro; left as written, as SillyTavern does" });
    return asWritten(m, c);
  }
  if (m.flags.includes("/")) {
    // A closing tag with nothing open: an `else` marker vanishes, anything else stays as written.
    c.warnings.push({ kind: "malformed", macro: m.source, detail: "a closing tag with nothing to close; left as written" });
    return asWritten(m, c);
  }
  const def = c.registry.get(m.name);
  if (!def) {
    c.warnings.push({ kind: "unknown", macro: m.source.slice(0, 40), detail: "not a SillyTavern macro; left as written, as SillyTavern does" });
    return asWritten(m, c);
  }
  if (m.args === null) {
    c.warnings.push({ kind: "invalid", macro: m.source.slice(0, 40), detail: "unreadable arguments; left as written" });
    return asWritten(m, c);
  }
  const raw = m.block ? [...m.args, m.block.content] : m.args;
  if (raw.length < def.min || raw.length > def.max) {
    c.warnings.push({ kind: "invalid", macro: m.source.slice(0, 40), detail: `takes ${def.min === def.max ? def.min : `${def.min}–${def.max}`} argument(s); left as written` });
    return asWritten(m, c);
  }
  if (def.lacks) c.warnings.push({ kind: "unsupported", macro: m.name, detail: def.lacks });
  if (c.env.equivalents?.has(m.name)) c.warnings.push({ kind: "equivalent", macro: m.name, detail: "answered from Hearth's own counterpart" });
  const keep = m.flags.includes("#");
  let args: string[] = [];
  if (!def.lazy) {
    args = m.args.map((a) => run(a, c));
    if (m.block) args.push(blockText(run(m.block.content, c), keep));
  }
  const out = def.run(args, c, m, raw);
  if (out === null) {
    c.warnings.push({ kind: "invalid", macro: m.source.slice(0, 40), detail: "an argument it cannot use; left as written" });
    return asWritten(m, c);
  }
  return out;
}

/** A block's output, de-indented by its first non-empty line and trimmed; as it is with `#`. */
function blockText(s: string, keep: boolean): string {
  // An unscoped {{trim}} inside a block trims within that block only.
  s = s.replace(/(?:\r?\n)*\u0001TRIM\u0001(?:\r?\n)*/g, "");
  if (keep) return s;
  const lines = s.split("\n");
  const first = lines.find((l) => l.trim());
  const indent = first ? /^[ \t]*/.exec(first)![0].length : 0;
  const out = indent ? lines.map((l) => { const lead = /^[ \t]*/.exec(l)![0].length; return l.slice(Math.min(lead, indent)); }).join("\n") : s;
  return out.trim();
}

// ── Values ──────────────────────────────────────────────────────────────────────────────────────────────────────

const isNumeric = (v: unknown) => typeof v === "number" ? Number.isFinite(v) : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v));
const show = (v: VarValue | undefined): string => v === undefined || v === null ? (v === null ? "null" : "") : typeof v === "object" ? JSON.stringify(v) : String(v);

/** Falsy as SillyTavern's conditions read it: empty, false, off, or a number equal to zero. "no" is true. */
export function truthy(v: string): boolean {
  const s = v.trim();
  if (!s) return false;
  if (/^(false|off)$/i.test(s)) return false;
  if (isNumeric(s) && Number(s) === 0) return false;
  return true;
}

function store(c: Ctx, scope: "local" | "global"): Vars { return scope === "local" ? c.env.locals : c.env.globals; }

/** Adding as upstream adds: numbers when both are, otherwise text joined. */
function plus(a: VarValue | undefined, b: string): VarValue {
  if (loose(a) && loose(b)) return Number(a ?? 0) + Number(String(b).trim());
  return lead(a) + b;
}

/** A number as upstream's arithmetic reads one: missing and empty count as 0. */
const loose = (v: unknown) => v === undefined || (typeof v === "string" && v.trim() === "") || isNumeric(v);
/** What upstream joins text onto: nothing in place of a missing value or a zero. */
const lead = (v: VarValue | undefined) => (v === undefined || (loose(v) && Number(v || 0) === 0) ? "" : show(v));

function compare(left: string, op: string, right: string): string {
  if (op === "==") return String(left === right);
  if (op === "!=") return String(left !== right);
  // Number(), as upstream: "" is 0, "abc" is no number and compares false.
  const a = Number(left), b = Number(right);
  if (Number.isNaN(a) || Number.isNaN(b)) return "false";
  return String(op === ">" ? a > b : op === ">=" ? a >= b : op === "<" ? a < b : a <= b);
}

function shorthand(m: Macro, c: Ctx): string {
  const { scope, name, op, value } = m.shorthand!;
  const vars = store(c, scope);
  const now = () => (Object.prototype.hasOwnProperty.call(vars, name) ? vars[name] : undefined);
  const cur = now();
  const val = () => run(value, c).trim();
  switch (op) {
    case "": return show(cur);
    case "=": vars[name] = kept(val()); return "";
    case "++": case "--": {
      const by = op === "++" ? 1 : -1;
      vars[name] = loose(cur) ? Number(cur || 0) + by : show(cur) + String(by);
      return show(vars[name]);
    }
    // The value is evaluated before the variable is read, so `{{.x += {{.x--}}}}` adds to the decremented x.
    case "+=": { const v = kept(val()); vars[name] = plus(now(), v); return ""; }
    case "-=": {
      const v = val(), at = now();
      if (!loose(v)) return "";
      vars[name] = loose(at) ? Number(at || 0) - Number(v || 0) : show(at) + String(-Number(v || 0));
      return "";
    }
    case "||": return cur !== undefined && truthy(show(cur)) ? show(cur) : val();
    case "??": return cur !== undefined ? show(cur) : val();
    case "||=": if (cur === undefined || !truthy(show(cur))) vars[name] = kept(val()); return show(vars[name]);
    case "??=": if (cur === undefined) vars[name] = kept(val()); return show(vars[name]);
    default: return compare(show(cur), op, val());
  }
}

/**
 * An `if` condition, as upstream reads it: a bare variable (`.x`, `$x`) or a bare macro name (`description`), either
 * one negated with `!`; anything else is the text itself, so `{{if .a == on}}` is the text ".a == on" and always true —
 * compare with a nested macro instead, `{{if {{.a == on}}}}`.
 */
function condition(src: string, c: Ctx): boolean {
  const s = src.trim();
  const neg = /^!\s*/.exec(s);
  const body = neg ? s.slice(neg[0].length) : s;
  const asValue = (expr: string): string | null => {
    const v = /^([.$])\s*([A-Za-z][A-Za-z0-9_-]*)$/.exec(expr);
    if (v) {
      const vars = store(c, v[1] === "." ? "local" : "global");
      return show(Object.prototype.hasOwnProperty.call(vars, v[2]) ? vars[v[2]] : undefined);
    }
    if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(expr)) {
      const def = c.registry.get(expr.toLowerCase());
      if (!def || def.min > 0 || def.lazy) return null;
      return def.run([], c, { source: "", at: 0, body: [], flags: "", name: expr.toLowerCase(), args: [] }) ?? "";
    }
    return null;
  };
  const v = asValue(body);
  return neg ? !truthy(v ?? body) : truthy(v ?? s);
}

/** Splits a block at its own `{{else}}` (not one inside a nested block). */
function branches(content: Node[]): [Node[], Node[] | null] {
  const at = content.findIndex((n) => typeof n !== "string" && n.name === "else" && !n.flags.includes("/") && !n.block);
  return at < 0 ? [content, null] : [content.slice(0, at), content.slice(at + 1)];
}

// ── Time ────────────────────────────────────────────────────────────────────────────────────────────────────────

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pad = (n: number, w = 2) => String(Math.abs(n)).padStart(w, "0");
const ordinal = (n: number) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

/** Moment.js's English format tokens, which SillyTavern's time macros use. `utc` reads the date's UTC fields. */
export function formatDate(d: Date, fmt: string, utc = false): string {
  const g = {
    Y: utc ? d.getUTCFullYear() : d.getFullYear(), M: utc ? d.getUTCMonth() : d.getMonth(), D: utc ? d.getUTCDate() : d.getDate(),
    d: utc ? d.getUTCDay() : d.getDay(), H: utc ? d.getUTCHours() : d.getHours(), m: utc ? d.getUTCMinutes() : d.getMinutes(),
    s: utc ? d.getUTCSeconds() : d.getSeconds(), ms: utc ? d.getUTCMilliseconds() : d.getMilliseconds(),
  };
  const h12 = g.H % 12 || 12;
  const expand: Record<string, string> = { LT: "h:mm A", LTS: "h:mm:ss A", L: "MM/DD/YYYY", LL: "MMMM D, YYYY", LLL: "MMMM D, YYYY h:mm A", LLLL: "dddd, MMMM D, YYYY h:mm A", l: "M/D/YYYY", ll: "MMM D, YYYY", lll: "MMM D, YYYY h:mm A", llll: "ddd, MMM D, YYYY h:mm A" };
  const off = utc ? 0 : -d.getTimezoneOffset();
  const tz = (sep: string) => `${off >= 0 ? "+" : "-"}${pad(Math.floor(Math.abs(off) / 60))}${sep}${pad(Math.abs(off) % 60)}`;
  const tokens: Record<string, () => string> = {
    YYYY: () => String(g.Y), YY: () => pad(g.Y % 100), MMMM: () => MONTHS[g.M], MMM: () => MONTHS[g.M].slice(0, 3), MM: () => pad(g.M + 1), M: () => String(g.M + 1),
    Do: () => ordinal(g.D), DD: () => pad(g.D), D: () => String(g.D), dddd: () => DAYS[g.d], ddd: () => DAYS[g.d].slice(0, 3), dd: () => DAYS[g.d].slice(0, 2), d: () => String(g.d),
    HH: () => pad(g.H), H: () => String(g.H), hh: () => pad(h12), h: () => String(h12), mm: () => pad(g.m), m: () => String(g.m), ss: () => pad(g.s), s: () => String(g.s),
    SSS: () => pad(g.ms, 3), A: () => (g.H < 12 ? "AM" : "PM"), a: () => (g.H < 12 ? "am" : "pm"), ZZ: () => tz(""), Z: () => tz(":"),
    X: () => String(Math.floor(d.getTime() / 1000)), x: () => String(d.getTime()),
  };
  const re = /\[([^\]]*)]|LTS|LT|LLLL|LLL|LL|L|llll|lll|ll|l|YYYY|YY|MMMM|MMM|MM|M|Do|DD|D|dddd|ddd|dd|d|HH|H|hh|h|mm|m|ss|s|SSS|A|a|ZZ|Z|X|x/g;
  const once = (f: string) => f.replace(re, (t, lit) => (lit !== undefined ? lit : tokens[t] ? tokens[t]() : t));
  return once(fmt.replace(/\[[^\]]*]|LTS|LT|LLLL|LLL|LL|L|llll|lll|ll|l/g, (t) => (t.startsWith("[") ? t : expand[t] ?? t)));
}

/** Moment's relative time in English: "a day ago", "in 3 hours", or without the direction. */
export function humanize(ms: number, withSuffix: boolean): string {
  const s = Math.abs(ms) / 1000, min = s / 60, h = min / 60, d = h / 24, mo = d / 30.436875, y = d / 365.2425;
  const r = Math.round;
  const words = s < 45 ? "a few seconds" : s < 90 ? "a minute" : min < 45 ? `${r(min)} minutes` : min < 90 ? "an hour" : h < 22 ? `${r(h)} hours`
    : h < 36 ? "a day" : d < 26 ? `${r(d)} days` : d < 46 ? "a month" : d < 320 ? `${r(mo)} months` : d < 548 ? "a year" : `${r(y)} years`;
  if (!withSuffix) return words;
  return ms <= 0 ? `${words} ago` : `in ${words}`;
}

/** Dates as moment reads plain strings: ISO, or "YYYY-MM-DD HH:mm" in local time. */
function parseDate(s: string): Date | null {
  const t = s.trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(t);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ── Dice ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Droll notation: `XdY`, `XdY+Z`, `XdY-Z`, `dY`, or a bare number N for 1dN. Anything else rolls nothing (""). */
export function roll(formula: string, rng: () => number): string {
  const f = formula.trim();
  const n = /^\d+$/.exec(f) ? `1d${f}` : f;
  const m = /^(\d*)d(\d+)(?:([+-])(\d+))?$/i.exec(n);
  if (!m) return "";
  const count = m[1] === "" ? 1 : Number(m[1]), sides = Number(m[2]);
  if (!count || !sides) return "";
  let total = 0;
  for (let i = 0; i < count; i++) total += 1 + Math.floor(rng() * sides);
  if (m[3]) total += (m[3] === "+" ? 1 : -1) * Number(m[4]);
  return String(total);
}

/** A stable pick for a key: the same chat and place always choose the same. */
function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}

// ── The macros ──────────────────────────────────────────────────────────────────────────────────────────────────

const value = (name: string) => (_a: string[], c: Ctx) => { const v = c.env.values?.[name]; return typeof v === "function" ? v() : v ?? ""; };
const listOf = (args: string[]) => (args.length === 1 && args[0].includes(",") ? args[0].split(",").map((x) => x.trim()) : args);
const count = (args: string[]) => { if (!args.length) return 1; const t = args[0].trim(); return /^\d+$/.test(t) ? Number(t) : null; };
const jsonOf = (v: VarValue | undefined): unknown => { if (typeof v !== "string") return v; try { return JSON.parse(v); } catch { return undefined; } };

function varDefs(scope: "local" | "global", g: string): [string, Def][] {
  const vars = (c: Ctx) => store(c, scope);
  const get = (c: Ctx, n: string) => (Object.prototype.hasOwnProperty.call(vars(c), n) ? vars(c)[n] : undefined);
  const step = (by: number) => (a: string[], c: Ctx) => {
    const cur = get(c, a[0]);
    vars(c)[a[0]] = loose(cur) ? Number(cur || 0) + by : show(cur) + String(by);
    return show(vars(c)[a[0]]);
  };
  const getKey = (a: string[], c: Ctx) => {
    const raw = get(c, a[0]);
    const o = jsonOf(raw);
    if (!o || typeof o !== "object") return show(raw);
    const v = (o as any)[a[1]];
    return v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  };
  const setKey = (a: string[], c: Ctx) => {
    const cur = get(c, a[0]);
    let o = jsonOf(cur);
    if (cur !== undefined && (!o || typeof o !== "object")) return "";
    if (o === undefined) o = /^\d+$/.test(a[1]) ? [] : {};
    (o as any)[a[1]] = a[2];
    vars(c)[a[0]] = JSON.stringify(o); // upstream stores the object as its JSON text
    return "";
  };
  return [
    [`set${g}var`, { min: 2, max: 2, run: (a, c) => { vars(c)[a[0]] = kept(a[1]); return ""; } }],
    [`add${g}var`, { min: 2, max: 2, run: (a, c) => { vars(c)[a[0]] = plus(get(c, a[0]), kept(a[1])); return ""; } }],
    [`inc${g}var`, { min: 1, max: 1, run: step(1) }],
    [`dec${g}var`, { min: 1, max: 1, run: step(-1) }],
    [`get${g}var`, { min: 1, max: 1, run: (a, c) => show(get(c, a[0])) }],
    [`has${g}var`, { min: 1, max: 1, run: (a, c) => String(get(c, a[0]) !== undefined) }],
    [g ? "globalvarexists" : "varexists", { min: 1, max: 1, run: (a, c) => String(get(c, a[0]) !== undefined) }],
    [`delete${g}var`, { min: 1, max: 1, run: (a, c) => { delete vars(c)[a[0]]; return ""; } }],
    [g ? "flushglobalvar" : "flushvar", { min: 1, max: 1, run: (a, c) => { delete vars(c)[a[0]]; return ""; } }],
    [`set${g}varkey`, { min: 3, max: 3, run: setKey }],
    [`set${g}varindex`, { min: 3, max: 3, run: setKey }],
    [`get${g}varkey`, { min: 2, max: 2, run: getKey }],
    [`get${g}varindex`, { min: 2, max: 2, run: getKey }],
  ];
}

/** Context macros: each answered from env.values by its own name (aliases share one). */
const CONTEXT: [string, string[]][] = [
  ["user", []], ["char", []], ["group", ["charifnotgroup"]], ["groupnotmuted", []], ["notchar", []],
  ["charprompt", []], ["charinstruction", []], ["description", ["chardescription"]], ["personality", ["charpersonality"]],
  ["scenario", ["charscenario"]], ["persona", []], ["mesexamplesraw", []], ["mesexamples", []], ["chardepthprompt", []],
  ["creatornotes", ["charcreatornotes"]], ["version", ["charversion", "char_version"]], ["model", []], ["original", []],
  ["ismobile", []], ["lastgenerationtype", []], ["input", []],
  ["maxprompt", ["maxprompttokens"]], ["maxcontext", ["maxcontexttokens"]], ["maxresponse", ["maxresponsetokens"]],
  ["lastmessage", []], ["lastmessageid", []], ["lastusermessage", []], ["lastcharmessage", []], ["firstincludedmessageid", []],
  ["firstdisplayedmessageid", []], ["lastswipeid", []], ["currentswipeid", []], ["allchatrange", []],
  ["systemprompt", []], ["summary", []],
];

/** SillyTavern things Hearth has not got: each evaluates as upstream does without it, and is reported. */
const LACKING: [string, string[], number, number, string][] = [
  ["outlet", [], 1, 1, "World Info outlets are a SillyTavern lorebook feature Hearth does not have; empty, as SillyTavern with no such outlet"],
  ["banned", [], 1, 1, "bans a word on a text-completion backend; Hearth sends chat completions, where SillyTavern ignores it too"],
  ["defaultexpression", [], 0, 0, "needs SillyTavern's Character Expressions extension; empty"],
  ["lastexpression", [], 0, 1, "needs SillyTavern's Character Expressions extension; empty"],
  ["availableexpressions", [], 0, 0, "needs SillyTavern's Character Expressions extension; empty"],
  ["charprefix", [], 0, 0, "an image-generation extension's setting; empty"],
  ["charnegativeprefix", [], 0, 0, "an image-generation extension's setting; empty"],
];

/** Instruct-mode and context-template values: settings of SillyTavern's text-completion side, not of a chat preset. */
const INSTRUCT: [string, string[], string][] = [
  ["instructstorystringprefix", [], ""], ["instructstorystringsuffix", [], ""], ["instructuserprefix", ["instructinput"], ""],
  ["instructusersuffix", [], ""], ["instructassistantprefix", ["instructoutput"], ""], ["instructassistantsuffix", ["instructseparator"], ""],
  ["instructsystemprefix", [], ""], ["instructsystemsuffix", [], ""], ["instructfirstassistantprefix", ["instructfirstoutputprefix"], ""],
  ["instructlastassistantprefix", ["instructlastoutputprefix"], ""], ["instructstop", [], ""], ["instructuserfiller", [], ""],
  ["instructsysteminstructionprefix", [], ""], ["instructfirstuserprefix", ["instructfirstinput"], ""], ["instructlastuserprefix", ["instructlastinput"], ""],
  ["exampleseparator", ["chatseparator"], "***"], ["chatstart", [], "***"],
];

function build(): Map<string, Def> {
  const r = new Map<string, Def>();
  const add = (names: string[], d: Def) => names.forEach((n) => r.set(n, d));
  add(["space"], { min: 0, max: 1, run: (a) => { const n = count(a); return n === null ? null : " ".repeat(n); } });
  add(["newline"], { min: 0, max: 1, run: (a) => { const n = count(a); return n === null ? null : "\n".repeat(n); } });
  add(["noop"], { min: 0, max: 0, run: () => "" });
  add(["trim"], { min: 0, max: 1, run: (a) => (a.length ? a[0] : TRIM_MARK) });
  add(["else"], { min: 0, max: 0, run: () => "" });
  // A comment's text is still evaluated, as upstream does: `{{//}}{{.x = 1}}{{///}}` sets x.
  add(["//", "comment"], { min: 1, max: 1, run: () => "" });
  add(["reverse"], { min: 1, max: 1, run: (a) => [...a[0]].reverse().join("") });
  add(["roll"], { min: 1, max: 1, run: (a, c) => roll(a[0], c.env.rng ?? Math.random) });
  add(["random"], { min: 0, max: Infinity, run: (a, c) => { const l = listOf(a); return l.length ? l[Math.floor((c.env.rng ?? Math.random)() * l.length)] : ""; } });
  add(["pick"], { min: 0, max: Infinity, run: (a, c, m) => { const l = listOf(a); return l.length ? l[Math.floor(hashOf(`${c.env.pickKey ?? ""}:${m.at}`) * l.length)] : ""; } });
  add(["if"], {
    min: 2, max: 2, lazy: true,
    run: (_a, c, m, raw) => {
      const keep = m.flags.includes("#");
      const cond = run(raw![0], c);
      if (m.block) {
        const [yes, no] = branches(m.block.content);
        if (condition(cond, c)) return blockText(run(yes, c), keep);
        return no ? blockText(run(no, c), keep) : "";
      }
      return condition(cond, c) ? run(raw![1], c) : "";
    },
  });
  for (const [n, aliases] of CONTEXT) add([n, ...aliases], { min: 0, max: 0, run: value(n) });
  add(["charfirstmessage", "greeting"], { min: 0, max: 1, run: (a, c) => (a.length && a[0] !== "0" ? value(`greeting${a[0]}`)([], c) : value("greeting")([], c)) });
  add(["hasextension"], { min: 1, max: 1, lacks: "SillyTavern extensions are not part of Hearth; always false", run: () => "false" });
  for (const [n, aliases, min, max, why] of LACKING) add([n, ...aliases], { min, max, lacks: why, run: () => "" });
  add(["defaultsystemprompt", "instructsystem", "instructsystemprompt"], { min: 0, max: 0, lacks: "SillyTavern's system-prompt setting; Hearth has none, so SillyTavern's default text is used", run: value("systemprompt") });
  for (const [n, aliases, v] of INSTRUCT) add([n, ...aliases], { min: 0, max: 0, lacks: "an instruct/context-template setting from SillyTavern's text-completion side; SillyTavern's default used", run: () => v });
  for (const [n, d] of [...varDefs("local", ""), ...varDefs("global", "global")]) r.set(n, d);
  const now = (c: Ctx) => (c.env.now ?? (() => new Date()))();
  add(["time"], { min: 0, max: 1, run: (a, c) => {
    if (!a.length) return formatDate(now(c), "LT");
    const m = /^UTC([+-]\d+(?:\.\d+)?)$/i.exec(a[0].trim());
    if (!m) return null;
    return formatDate(new Date(now(c).getTime() + Number(m[1]) * 3600000), "LT", true);
  } });
  add(["date"], { min: 0, max: 0, run: (_a, c) => formatDate(now(c), "LL") });
  add(["weekday"], { min: 0, max: 0, run: (_a, c) => formatDate(now(c), "dddd") });
  add(["isotime"], { min: 0, max: 0, run: (_a, c) => formatDate(now(c), "HH:mm") });
  add(["isodate"], { min: 0, max: 0, run: (_a, c) => formatDate(now(c), "YYYY-MM-DD") });
  add(["datetimeformat"], { min: 1, max: 1, run: (a, c) => formatDate(now(c), a[0]) });
  add(["idleduration", "idle_duration"], { min: 0, max: 0, run: (_a, c) => {
    const last = c.env.lastMessageAt;
    return last ? humanize(now(c).getTime() - last.getTime(), false) : "just now";
  } });
  add(["timediff"], { min: 2, max: 2, run: (a) => {
    const l = parseDate(a[0]), rt = parseDate(a[1]);
    return l && rt ? humanize(l.getTime() - rt.getTime(), true) : "";
  } });
  return r;
}

const REGISTRY = build();

/** Every name SillyTavern 1.20.1 registers, and whether Hearth answers it fully, by counterpart, or lacks what it needs. */
export function coverage(equivalents: Set<string> = new Set()): { name: string; status: "supported" | "equivalent" | "unsupported" }[] {
  return [...REGISTRY.entries()].map(([name, d]) => ({ name, status: d.lacks ? "unsupported" : equivalents.has(name) ? "equivalent" : "supported" }));
}

/** Whether a text uses SillyTavern macros beyond {{char}} and {{user}}: what decides whether a preset needs this engine. */
export function usesMacros(text: string): boolean {
  return /\{\{(?!\s*(?:char|user)\s*\}\})/i.test(String(text ?? ""));
}
