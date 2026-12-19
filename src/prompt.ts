import type { ChatMessage } from "./providers";

export type Character = {
  name: string;
  description: string;
  personality: string;
  scenario: string;
  first_message: string;
  mes_example?: string;
  system_prompt?: string;
  post_history?: string;
};

export type StoredMessage = { role: string; content: string; name?: string };

/**
 * Removes a speaker's own name from the front of their line.
 *
 * Group prompts prefix each stored reply with who said it, so the model can
 * tell voices apart (see buildMessages). Models copy that convention into
 * their own output — and the label was then saved as part of the reply and
 * prefixed *again* on the next turn, one deeper every time:
 * "Jaime: Jaime: Jaime: …". Stripped both on the way in and on the way back
 * out, so transcripts already carrying it stop compounding and read straight.
 */
export function stripSpeakerLabel(text: string, name: string): string {
  const who = (name ?? "").trim();
  if (!who) return text;
  let out = text;
  // Repeatedly, because a transcript may already have several stacked up.
  for (;;) {
    const lead = out.replace(/^[\s>*_]+/, '');
    if (lead.slice(0, who.length).toLowerCase() !== who.toLowerCase()) return out;
    const sep = lead.slice(who.length).match(/^\s*:[ \t]*/);
    if (!sep) return out;
    out = lead.slice(who.length + sep[0].length);
  }
}

/** Replaces {{char}} / {{user}} and their SillyTavern aliases. */
export function macros(text: string, char: string, user: string): string {
  return text
    .replace(/\{\{char\}\}/gi, char)
    .replace(/\{\{user\}\}/gi, user)
    .replace(/<BOT>/g, char)
    .replace(/<USER>/g, user);
}

/**
 * The named pieces a system prompt is made of, matching SillyTavern's prompt
 * manager identifiers so an imported preset can order them by name. Lore fills
 * in `worldInfoBefore` and `worldInfoAfter`; everything else comes off the card.
 */
export type PartId =
  | "main" | "worldInfoBefore" | "charDescription" | "charPersonality"
  | "scenario" | "personaDescription" | "dialogueExamples" | "worldInfoAfter";

/**
 * The order used when a preset has no opinion.
 *
 * Who they are comes first, before the framing that tells the model to be
 * them. This used to open on `main` — four lines of generic instruction that
 * are the same for every character in the library — with the card itself
 * third, behind lore. The opening of a prompt is the most attended-to place in
 * it, and spending it on boilerplate is spending it on the one part that
 * carries no information about this character at all.
 *
 * Reported as the model "fighting" the card: playing a generic agreeable
 * assistant wearing the name, rather than the person described.
 *
 * `worldInfoBefore` stays above it rather than being left behind, because that
 * is what it is *for* — "before the character" is the position, and lore that
 * sets up a world the card assumes has to arrive before the card does. With no
 * before-lore, which is the ordinary case, the character is first outright.
 *
 * Only a default. A preset orders the whole prompt itself, and any preset with
 * blocks of its own is untouched by this.
 */
export const DEFAULT_PARTS: PartId[] = [
  "worldInfoBefore", "charDescription", "main", "charPersonality",
  "scenario", "personaDescription", "dialogueExamples", "worldInfoAfter",
];

/** Where a piece of framing came from, for the inspector: the card, the preset, Hearth's own, or nowhere. */
export type FromWhere = "card" | "preset" | "hearth" | "";

/** Hearth's own framing: used only when neither the card nor the preset brings one. */
export const hearthFraming = (name: string, personaName: string) =>
  `You are ${name} in an ongoing collaborative roleplay with ${personaName}. ` +
  `Stay in character. Write ${name}'s dialogue, actions and inner life only — ` +
  `never speak or act for ${personaName}. Narration in past tense, dialogue in quotes. ` +
  `End on a beat that leaves ${personaName} something to respond to.`;

/** Hearth's own framing for the narrator's turn in a group story (I-W18): no card's, so nobody's inner life. */
export const tellerFraming = (personaName: string) =>
  `You are the narrator of an ongoing collaborative roleplay with ${personaName}. ` +
  `Tell the world and voice the people in it who have no part of their own; never speak or act for ${personaName}. ` +
  `Narration in past tense, dialogue in quotes. End on a beat that leaves ${personaName} something to respond to.`;

/**
 * The framing (SillyTavern's Main Prompt), as SillyTavern decides it.
 *
 * The preset's own text is the framing. A card that carries a system prompt replaces it, unless the preset forbids
 * that (`prefer_character_prompt` off, or `forbid_overrides` on its main prompt: the caller passes the answer); and
 * `{{original}}` in the card's text stands for what it replaced. With no preset text, Hearth's own framing is the
 * original. The preset's text used to be read in, shown in the editor as text to write, and never sent (I-D1).
 */
export function mainOf(char: Character, personaName: string, presetText = "", cardMayOverride = true): { text: string; from: FromWhere } {
  const m = (s: string) => macros(s, char.name, personaName).trim();
  const original = presetText.trim() ? presetText : (char as any).teller ? tellerFraming(personaName) : hearthFraming(char.name, personaName);
  if (cardMayOverride && char.system_prompt?.trim()) {
    const text = m(char.system_prompt.replace(/\{\{original\}\}/gi, original));
    return { text, from: text ? "card" : "" };
  }
  return { text: m(original), from: presetText.trim() ? "preset" : "hearth" };
}

/**
 * The instructions after the history (SillyTavern's Post-History Instructions, `jailbreak`), the same way: the
 * preset's text, replaced by the card's own unless the preset forbids it, with `{{original}}` for the preset's.
 * Hearth has no text of its own here; nothing from either is nothing.
 */
export function postHistoryOf(char: Character, personaName: string, presetText = "", cardMayOverride = true): { text: string; from: FromWhere } {
  const m = (s: string) => macros(s, char.name, personaName).trim();
  if (cardMayOverride && char.post_history?.trim()) {
    const text = m(char.post_history.replace(/\{\{original\}\}/gi, presetText));
    return { text, from: text ? "card" : "" };
  }
  const text = m(presetText);
  return { text, from: text ? "preset" : "" };
}

export function buildParts(
  char: Character,
  personaName: string,
  personaDescription: string,
): Record<PartId, string> {
  const m = (s: string) => macros(s, char.name, personaName).trim();
  return {
    // With no preset: the card's own framing if it has one, otherwise Hearth's.
    main: mainOf(char, personaName).text,
    worldInfoBefore: "",
    charDescription: char.description ? `# ${char.name}\n${m(char.description)}` : "",
    charPersonality: char.personality ? `# Personality\n${m(char.personality)}` : "",
    scenario: char.scenario ? `# Scene\n${m(char.scenario)}` : "",
    personaDescription: personaDescription ? `# ${personaName}\n${m(personaDescription)}` : "",
    // Example dialogue teaches voice better than any description of it.
    dialogueExamples: char.mes_example?.trim()
      ? `# How ${char.name} sounds\nExamples of style only — these did not happen ` +
        `and must not be referred to as events.\n\n${m(char.mes_example)}`
      : "",
    worldInfoAfter: "",
  };
}

export function buildSystem(
  char: Character,
  personaName: string,
  personaDescription: string,
): string {
  const parts = buildParts(char, personaName, personaDescription);
  return DEFAULT_PARTS.map((k) => parts[k]).filter(Boolean).join("\n\n");
}

/**
 * Card instructions meant to sit *after* the conversation, where they carry
 * more weight than anything in the opening system block.
 */
export function buildPostHistory(char: Character, personaName: string): string {
  return postHistoryOf(char, personaName).text;
}

/**
 * A rough token count. Four characters to a token is the same estimate the
 * inspector shows and every provider's own count lands near it; a real
 * tokeniser per model would be more exact and would mean shipping one per
 * provider to save a few percent on a budget the user sets by feel anyway.
 */
export const estimateTokens = (text: string) => Math.ceil(String(text ?? "").length / 4);

/**
 * Which of the conversation to send: its newest part, within the budget — and the same starting point turn after
 * turn for as long as that still fits.
 *
 * Kept to the last message that fitted, the start moved on by one message every turn, so the first thing that
 * differed from the last request was the very first message: a server that keeps what it has already read (a
 * model on a phone, above all) had to read the whole conversation again for every reply. So when the start must
 * move it moves a long way — down to three-quarters of the budget — and then stays put while the chat grows into
 * the room it left, and the server reads only what is new.
 */
export function windowOf<M extends { id?: string; content: string }>(history: M[], budgetTokens: number, from?: string | null,
  /** How far down the budget a moved start goes: 1 for the plain newest-that-fits, three-quarters to hold still. */
  refill = 0.75) {
  const budget = Number.isFinite(budgetTokens) && budgetTokens > 0 ? budgetTokens : 8000;
  const cost = (m: M) => estimateTokens(m.content) + 4;
  const total = (ms: M[]) => ms.reduce((n, m) => n + cost(m), 0);
  // All of it, whenever all of it fits: a start held from before never leaves out what there is room for.
  if (total(history) <= budget) return { kept: history, from: history[0]?.id ?? null };
  if (from) {
    const i = history.findIndex((h) => h.id === from);
    // Held while it fits and still fills most of what there is room for. Held from turn to turn it sits between the
    // refill and the whole budget; well under that, the budget has grown — Context size raised — and a window kept
    // from when it was small would leave out, for good, what there is now room for.
    if (i >= 0 && total(history.slice(i)) <= budget && total(history.slice(i)) >= budget * refill * 0.8) return { kept: history.slice(i), from };
  }
  const kept: M[] = [];
  let used = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const c = cost(history[i]);
    if (used + c > budget * refill && kept.length) break;
    used += c;
    kept.unshift(history[i]);
  }
  return { kept, from: kept[0]?.id ?? null };
}

export function buildMessages(
  history: StoredMessage[],
  char: Character,
  personaName: string,
  /**
   * How much of the conversation to send, in tokens. This used to be a count
   * of messages, which is only a proxy for the thing that actually costs money
   * and actually overflows: forty turns of two-line replies and forty turns of
   * a preset's full status blocks are not the same request at all.
   */
  budgetTokens: number,
  /** Group chats prefix each reply with who said it; solo chats have no need. */
  labelSpeakers = false,
  /**
   * And a shared table prefixes the *human* turns, which nothing else does.
   *
   * Playing alone, every user turn is yours and a label would be noise. With
   * two people at a table it is the difference between a narrator that knows
   * who did what and one that reads four players as a single person with
   * inconsistent handwriting — which is exactly what it did: Dan's turns came
   * through as the host's, and the story was written back at the wrong person.
   */
  labelPlayers = false,
): ChatMessage[] {
  // Newest first until the budget runs out, then put it back in order. The
  // oldest turns are the ones to lose; the newest are the scene.
  const budget = Number.isFinite(budgetTokens) && budgetTokens > 0 ? budgetTokens : 8000;
  const kept: StoredMessage[] = [];
  let used = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const cost = estimateTokens(history[i].content) + 4; // + the role envelope
    // Always keep one, or a single long turn would send an empty conversation.
    if (used + cost > budget && kept.length) break;
    used += cost;
    kept.unshift(history[i]);
  }
  const recent = kept;
  const out: ChatMessage[] = recent.map((h) => {
    const role = h.role === "user" ? "user" : "assistant";
    // Strip any label the stored line already carries before adding ours, or
    // the prompt teaches the model to write one more of them every turn.
    const body = macros(stripSpeakerLabel(h.content, h.name ?? ""), char.name, personaName);
    const label = role === "assistant" ? labelSpeakers : labelPlayers;
    return {
      role,
      content: label && h.name?.trim() ? `${h.name.trim()}: ${body}` : body,
    };
  });

  /*
   * Both APIs want the turn order to start with the user, and this used to get
   * there by dropping assistant turns off the front.
   *
   * Which quietly threw away the greeting on every single request. A
   * character's first message is not decoration — it opens the scene, sets the
   * place, and is where the voice is established — and in an ordinary chat it
   * is the very first row, so it was the thing being dropped every time.
   *
   * Opening with a neutral user turn satisfies both APIs and keeps everything
   * that was actually written. It only appears when the conversation would
   * otherwise start on an assistant turn, so a chat that opens with a human
   * line is untouched.
   */
  if (!out.length) return [{ role: "user", content: "(begin the scene)" }];
  if (out[0].role === "assistant") out.unshift({ role: "user", content: "(begin the scene)" });
  return out;
}
