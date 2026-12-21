/**
 * A SillyTavern preset's request layout (I-W28, requirement 6; docs/st-compat-2026-12.md Step 4).
 *
 * Written from the requests the pinned SillyTavern 1.20.1 sent to the recorder (scratchpad probe `s_layout`, variants
 * base / squash / names0–2), not from its code: every prompt is its own message with its own role; example dialogue
 * is a "[Example Chat]" separator and one named system message per line; "[Start a new Chat]" comes before the
 * transcript; in-chat prompts are spliced in at their depth; squashing merges runs of unnamed system messages; names
 * go on the transcript as a `name` field or in front of the text. Pure functions; assembly decides when they apply.
 */

export type StRole = "system" | "user" | "assistant";
export type StMessage = { role: StRole; content: string; name?: string; /** a separator: never squashed */ keep?: boolean };

/** The preset-level settings this layout reads, with upstream's defaults where the file has none. */
export type StLayoutSettings = {
  newChat: string;
  newExampleChat: string;
  scenarioFormat: string;
  personalityFormat: string;
  wiFormat: string;
  squash: boolean;
  /** 0 none, 1 a `name` field, 2 "Name: " in the text (upstream's names_behavior; -1, "default", is 0 here). */
  names: number;
  sendIfEmpty: string;
  /** Continue: the nudge after the message being continued, or (continuePrefill) that message as the last turn and no nudge. */
  continueNudge: string;
  continuePrefill: boolean;
  /** What joins the continued message and its continuation. */
  continuePostfix: string;
  /** Impersonate: the instruction sent last, as a system message. */
  impersonation: string;
};

export function layoutSettings(st: Record<string, unknown> | null | undefined): StLayoutSettings {
  const s = (st ?? {}) as Record<string, any>;
  const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
  return {
    newChat: str(s.new_chat_prompt, "[Start a new Chat]"),
    newExampleChat: str(s.new_example_chat_prompt, "[Example Chat]"),
    scenarioFormat: str(s.scenario_format, "{{scenario}}"),
    personalityFormat: str(s.personality_format, "{{personality}}"),
    wiFormat: str(s.wi_format, "{0}"),
    squash: s.squash_system_messages === true,
    names: [1, 2].includes(Number(s.names_behavior)) ? Number(s.names_behavior) : 0,
    sendIfEmpty: str(s.send_if_empty, ""),
    continueNudge: str(s.continue_nudge_prompt, "[Continue your last message without repeating its original content.]"),
    continuePrefill: s.continue_prefill === true,
    continuePostfix: str(s.continue_postfix, " "),
    impersonation: str(s.impersonation_prompt,
      "[Write your next reply from the point of view of {{user}}, using the chat history so far as a guideline for the writing style of {{user}}. Write 1 reply only in internet RP style. Don't write as {{char}} or system. Don't describe actions of {{char}}.]"),
  };
}

/** A prompt the file places inside the chat, by identifier: its depth, order and role. */
export type Injection = { id: string; depth: number; order: number; role: StRole; content: string };

/** Which of the file's prompts go inside the chat (`injection_position` 1), by identifier. */
export function injectionsOf(st: Record<string, unknown> | null | undefined): Map<string, { depth: number; order: number }> {
  const out = new Map<string, { depth: number; order: number }>();
  const prompts = Array.isArray((st as any)?.prompts) ? ((st as any).prompts as any[]) : [];
  for (const p of prompts) {
    if (!p || Number(p.injection_position) !== 1) continue;
    const depth = Number.isFinite(Number(p.injection_depth)) ? Math.max(0, Math.trunc(Number(p.injection_depth))) : 4;
    const order = Number.isFinite(Number(p.injection_order)) ? Number(p.injection_order) : 100;
    out.set(String(p.identifier), { depth, order });
  }
  return out;
}

/**
 * Splices in-chat prompts into the transcript, as upstream does: depth 0 is after the last message; at each depth the
 * higher order goes further from the end, and within an order the roles go system, user, assistant, each role's
 * prompts joined by a line break into one message. A depth past the start goes to the top.
 */
export function injectAtDepth(history: StMessage[], items: Injection[]): StMessage[] {
  const rev = [...history].reverse();
  let inserted = 0;
  const depths = [...new Set(items.filter((x) => x.content).map((x) => x.depth))].sort((a, b) => a - b);
  for (const d of depths) {
    const at = items.filter((x) => x.depth === d && x.content);
    const orders = [...new Set(at.map((x) => x.order))].sort((a, b) => b - a);
    const group: StMessage[] = [];
    for (const o of orders) {
      for (const role of ["system", "user", "assistant"] as StRole[]) {
        const text = at.filter((x) => x.order === o && x.role === role).map((x) => x.content.trim()).filter(Boolean).join("\n");
        if (text) group.push({ role, content: text });
      }
    }
    if (!group.length) continue;
    rev.splice(Math.min(rev.length, d + inserted), 0, ...group);
    inserted += group.length;
  }
  return rev.reverse();
}

/**
 * Example dialogue as upstream sends it: each `<START>` block is the separator followed by one system message per
 * line, named example_user or example_assistant, the speaker's prefix taken off. Lines that belong to neither speaker
 * continue the line before them; with none before them, they are dropped.
 */
export function exampleMessages(text: string, charName: string, userName: string, separator: string): StMessage[] {
  const out: StMessage[] = [];
  const blocks = String(text ?? "").split(/<START>/i).map((b) => b.trim()).filter(Boolean);
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const lineRe = new RegExp(`^(${esc(userName)}|${esc(charName)}):\\s?`);
  for (const b of blocks) {
    if (separator) out.push({ role: "system", content: separator, keep: true });
    let cur: StMessage | null = null;
    for (const line of b.split("\n")) {
      const m = line.match(lineRe);
      if (m) {
        cur = { role: "system", name: m[1] === userName ? "example_user" : "example_assistant", content: line.slice(m[0].length) };
        out.push(cur);
      } else if (cur) {
        cur.content += `\n${line}`;
      }
      // A line before any speaker's is dropped, as upstream drops it: a World Info entry at the examples' top or
      // bottom that is not written as dialogue leaves only its separator (reference, 21 Dec).
    }
  }
  for (const m of out) m.content = m.content.trim();
  return out.filter((m) => m.content);
}

/** Merges runs of unnamed system messages with a line break, skipping empty ones, but never a separator. */
export function squash(messages: StMessage[]): StMessage[] {
  const out: StMessage[] = [];
  const can = (m: StMessage) => m.role === "system" && !m.name && !m.keep;
  for (const m of messages) {
    if (m.role === "system" && !m.content) continue;
    const last = out[out.length - 1];
    if (can(m) && last && can(last)) last.content += `\n${m.content}`;
    else out.push({ ...m });
  }
  return out;
}

/** The transcript's names, as the preset asks: a `name` field (1), or "Name: " in front of the text (2). */
export function withNames(history: StMessage[], speakers: (string | undefined)[], names: number): StMessage[] {
  if (names !== 1 && names !== 2) return history;
  return history.map((m, i) => {
    const who = speakers[i]?.trim();
    if (!who || m.role === "system") return m;
    if (names === 1) return { ...m, name: who.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) };
    return { ...m, content: `${who}: ${m.content}` };
  });
}

/** A file's "{0}" world-info format, as upstream fills it. */
export function wiFormatted(format: string, text: string): string {
  if (!text) return "";
  return format.includes("{0}") ? format.replace("{0}", text) : text;
}

/**
 * The file's generation-type limits (`injection_trigger`), by prompt: a prompt with a non-empty list is sent only for
 * those types, in the list or in the chat alike (reference, probe s_trigger, 21 Dec).
 */
export function triggersOf(st: Record<string, unknown> | null | undefined): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const prompts = Array.isArray((st as any)?.prompts) ? ((st as any).prompts as any[]) : [];
  for (const p of prompts) {
    const t = Array.isArray(p?.injection_trigger) ? p.injection_trigger.filter((x: unknown) => typeof x === "string") : [];
    if (t.length) out.set(String(p.identifier), t);
  }
  return out;
}
