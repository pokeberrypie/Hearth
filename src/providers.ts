import { held_ } from "./memory";
/**
 * A turn of the conversation. System turns and names appear only in a SillyTavern preset's layout (D-0052); each wire
 * sends them as it can (see forAnthropic and forResponses).
 */
export type ChatMessage = { role: "user" | "assistant" | "system"; content: string; name?: string };

/**
 * For Anthropic, which has one system prompt and no names: the system turns before the conversation join it, later
 * ones become user turns, and turns of the same role that end up next to each other are joined.
 */
export function forAnthropic(system: string, messages: ChatMessage[]): { system: string; messages: { role: "user" | "assistant"; content: string }[] } {
  const lead: string[] = system ? [system] : [];
  let i = 0;
  while (i < messages.length && messages[i].role === "system") lead.push(messages[i++].content);
  const out: { role: "user" | "assistant"; content: string }[] = [];
  // Only a SillyTavern layout has system turns; Hearth's own is sent exactly as it always was.
  const merge = messages.some((x) => x.role === "system");
  for (const m of messages.slice(i)) {
    const role = m.role === "assistant" ? "assistant" : "user";
    const last = out[out.length - 1];
    if (merge && last && last.role === role) last.content += `\n\n${m.content}`;
    else out.push({ role, content: m.content });
  }
  // Anthropic's messages must open on a user turn; a SillyTavern layout can open on the greeting.
  if (merge && (!out.length || out[0].role === "assistant")) out.unshift({ role: "user", content: "(begin the scene)" });
  return { system: lead.filter(Boolean).join("\n\n"), messages: out };
}

/** For the Responses API: its input takes system turns as they are, but no names. */
export function forResponses(messages: ChatMessage[]): { role: string; content: string }[] {
  return messages.map(({ role, content }) => ({ role, content }));
}

export type Sampling = {
  temperature: number;
  maxTokens: number;
  topP: number;
  minP: number;
  repetitionPenalty: number;
  frequencyPenalty: number;
  presencePenalty: number;
  /** False asks for the whole reply in one response instead of token by token. */
  stream: boolean;
  /**
   * How hard a reasoning model should think: "" says nothing and lets the
   * model decide, "off" asks for none, the rest are the usual four rungs.
   * Every provider spells this differently; the request builders translate.
   */
  reasoningEffort: "" | "off" | "minimal" | "low" | "medium" | "high";
};

/**
 * The shape a request goes out in.
 *
 * Not the same thing as who you are talking to. Half the interesting endpoints
 * — relays, proxies, whatever somebody is running on their own machine — speak
 * one of these three dialects while being none of the named services below, so
 * the wire format has to be nameable on its own.
 */
export type Wire = "openai" | "anthropic" | "responses";

export const WIRES: { id: Wire; label: string; path: string }[] = [
  { id: "openai", label: "OpenAI-compatible", path: "/chat/completions" },
  { id: "anthropic", label: "Anthropic messages", path: "/messages" },
  { id: "responses", label: "OpenAI responses", path: "/responses" },
];

export type GenerateArgs = {
  provider: string;
  apiKey: string;
  model: string;
  system: string;
  messages: ChatMessage[];
  sampling: Sampling;
  prefill?: string; // seeds the reply, used by Continue
  signal?: AbortSignal;
  /** Where to send it, when the provider is `custom`. */
  baseUrl?: string;
  /** Which dialect to send, when the provider is `custom`. */
  format?: Wire;
  /**
   * When the server says the request is bigger than its context, ask again with the reply's room cut to what is
   * left. On unless said otherwise: a story reply would rather lose its oldest messages than its length, and does
   * that itself first.
   */
  fitReply?: boolean;
  /** Already asked again with the provider's smaller room for an answer (see send). */
  capped?: boolean;
};

/**
 * A background asking set aside so a story reply could go first. A model on this phone or this network answers one
 * request at a time; a reply asked for while the Steward was reading waited the whole reading out. Not a failure:
 * whoever asked tries again later.
 */
export class YieldedToReply extends Error {
  constructor() { super("Set aside for a story reply; it goes again later."); this.name = "YieldedToReply"; }
}

/** Background askings in flight to each local server, so a story reply can set them aside. */
const background = held_(new Map<string, Set<AbortController>>(), (m) => { for (const s of m.values()) for (const c of s) c.abort(); });

/** The server's context is smaller than what was asked: how big each part was, so the asker can make it fit. */
export class ContextFull extends Error {
  constructor(message: string, readonly nPrompt: number, readonly nCtx: number, readonly reply: number) { super(message); }
}

export const PROVIDERS = {
  openrouter: {
    label: "OpenRouter",
    kind: "openai",
    base: "https://openrouter.ai/api/v1",
    keyUrl: "https://openrouter.ai/keys",
  },
  nanogpt: {
    label: "NanoGPT",
    kind: "openai",
    base: "https://nano-gpt.com/api/v1",
    keyUrl: "https://nano-gpt.com/api",
  },
  google: {
    label: "Google AI Studio",
    kind: "openai",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyUrl: "https://aistudio.google.com/apikey",
  },
  anthropic: {
    label: "Anthropic",
    kind: "anthropic",
    base: "https://api.anthropic.com/v1",
    keyUrl: "https://console.anthropic.com/settings/keys",
  },
  /**
   * Anywhere else.
   *
   * A base address and a choice of dialect, which between them cover the two
   * things this list could never enumerate: relay services that speak a
   * standard wire without being on it, and whatever somebody is running on
   * their own machine. The address and format come from settings rather than
   * from here, which is why `base` is empty.
   */
  custom: {
    label: "Custom endpoint",
    kind: "openai",
    base: "",
    keyUrl: "",
  },
} as const;

export type ProviderId = keyof typeof PROVIDERS;

/**
 * Addresses worth having one click away.
 *
 * All of these speak the OpenAI wire on localhost and differ only in port,
 * which is exactly the sort of thing nobody should have to look up. Offered as
 * suggestions, not as providers: they are the same custom endpoint underneath,
 * and inventing five near-identical providers would mean five things to keep
 * working when one of them changes a default port.
 */
export const LOCAL_SUGGESTIONS: { label: string; base: string; format: Wire }[] = [
  { label: "KoboldCpp", base: "http://localhost:5001/v1", format: "openai" },
  { label: "Ollama", base: "http://localhost:11434/v1", format: "openai" },
  { label: "LM Studio", base: "http://localhost:1234/v1", format: "openai" },
  { label: "llama.cpp", base: "http://localhost:8080/v1", format: "openai" },
  { label: "text-generation-webui", base: "http://127.0.0.1:5000/v1", format: "openai" },
];

/**
 * Whether an address points at this machine, and so plausibly needs no key.
 *
 * Parsed rather than matched as a string: this decides whether a request may
 * go out with no credentials at all, and `https://localhost.evil.example/`
 * contains "localhost" while being somebody else's server entirely.
 *
 * An IPv6 literal keeps its brackets in `hostname`, so `[::1]` never equals
 * `::1` and the loopback address quietly asked for a key it had no use for.
 */
export function isLocalBase(base: string): boolean {
  try {
    const h = new URL(base).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (h === "localhost" || h === "::1" || h === "0.0.0.0") return true;
    if ([".local", ".lan", ".home.arpa", ".internal"].some((s) => h.endsWith(s))) return true;
    // An address, not a name: this machine, or one on the same home network — a phone reaching the computer
    // that runs the model is 192.168.x.x, never localhost. A name that only looks local is not trusted.
    const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
    if (v4) {
      const [a, b] = [Number(v4[1]), Number(v4[2])];
      return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
        || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
    }
    // IPv6: unique-local (fc00::/7) and link-local (fe80::/10).
    return /^f[cd][0-9a-f]{0,2}:/.test(h) || /^fe[89ab][0-9a-f]?:/.test(h);
  } catch {
    return false;
  }
}

/**
 * Why a server could not be reached, said as what to do about it. Node says only "fetch failed"; the reason is in
 * its cause. On the phone, "localhost" is the phone itself, which is right for a model served there (Termux) and
 * wrong for one on a computer — said either way.
 */
export function unreachable(base: string, e: any): Error | null {
  const code = String(e?.cause?.code ?? e?.code ?? "");
  const where = (() => { try { return new URL(base).host; } catch { return base; } })();
  const onPhone = !!(globalThis as any).__hearthOnPhone;
  const looped = /^(localhost|127\.|\[?::1)/.test(where);
  if (code === "ECONNREFUSED") {
    return new Error(`Nothing is answering at ${where}. Is the model server running${looped && onPhone
      ? " on this phone (in Termux, or the app serving it)? Here, localhost is the phone itself; a model on your computer needs your computer's address, like 192.168.1.20" : ""}, and on that port?`);
  }
  // The runtime's own waiting given up: a server that was reached and was still working, not one that was not there.
  if (code === "UND_ERR_HEADERS_TIMEOUT" || code === "UND_ERR_BODY_TIMEOUT") {
    return new Error(`${where} was reached, but had not answered after five minutes, and the connection was given up on. A model reading a long story on a slow processor can take that long; a smaller Context size makes it read less.`);
  }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return new Error(`No computer called "${where}" could be found. Check the address, or use its number (like 192.168.1.20).`);
  if (["EHOSTUNREACH", "ENETUNREACH", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "ECONNRESET"].includes(code)) {
    return new Error(`${where} could not be reached. If the model runs on another computer: is it on the same wifi, and is its server set to accept other devices (LM Studio: "Serve on Local Network"; Ollama: OLLAMA_HOST=0.0.0.0; KoboldCpp and llama-server: --host 0.0.0.0)?`);
  }
  return null;
}

/**
 * Who we are actually talking to, after the custom endpoint has had its say.
 *
 * Everything downstream asks this rather than reading PROVIDERS directly, so
 * that "custom" is not a special case in five different places.
 */
export function resolveTarget(a: GenerateArgs) {
  const p = PROVIDERS[a.provider as ProviderId];
  if (!p) throw new Error(`Unknown provider "${a.provider}"`);
  if (a.provider !== "custom") {
    return { label: p.label, wire: p.kind as Wire, base: p.base, needsKey: true };
  }
  const base = String(a.baseUrl ?? "").trim().replace(/\/+$/, "");
  if (!base) {
    throw new Error("No address saved for the custom endpoint. Add one in Connection.");
  }
  const wire: Wire = WIRES.some((w) => w.id === a.format) ? (a.format as Wire) : "openai";
  // Something on this machine is usually open; anything else usually is not.
  return { label: "the custom endpoint", wire, base, needsKey: !isLocalBase(base) };
}

export type Chunk =
  | { kind: "text"; text: string }
  | { kind: "reasoning"; text: string }
  | { kind: "usage"; tokens: number; read?: number; thought?: number }
  /** Why the model stopped, when it says: "length", "content_filter", "refusal", "SAFETY"… — how an empty answer is told apart. */
  | { kind: "stop"; reason: string };

/** How long a background request may take before it is given up on: room for a thinking model to think at length. */
export const BACKGROUND_TIMEOUT_MS = 4 * 60_000;
/** The same, for a model on this machine or the home network: a phone's processor reading a long story is slow. */
export const LOCAL_TIMEOUT_MS = 20 * 60_000;

/**
 * A model on this phone or this network may take longer than five minutes to say its first word: a phone's processor
 * reading a long story is that slow. The runtimes' own fetch gave up at five (Node 18, the phone's — "fetch failed",
 * read as the server being unreachable) or six (Bun), whatever Hearth's own limits said, so past a certain length
 * of story every reply from a phone model failed however long one was willing to wait. For those servers only, the
 * runtime's limit is lifted; Hearth's own (see LOCAL_TIMEOUT_MS, and the stop button) still hold. Measured: both
 * answered after six and a half minutes once lifted. Node's dispatcher is made from the class of its own, which
 * exists once fetch has been used — no library to bring, and nothing the phone's Node lacks.
 */
let patient: unknown = undefined;
async function untimed(base: string): Promise<Record<string, unknown>> {
  if (!isLocalBase(base)) return {};
  if (typeof (globalThis as any).Bun !== "undefined") return { timeout: false };
  if (patient === undefined) {
    patient = null;
    try { await fetch("http://127.0.0.1:1/"); } catch { /* refused at once: it only has to have been tried */ }
    try {
      const Agent = (globalThis as any)[Symbol.for("undici.globalDispatcher.1")]?.constructor;
      if (typeof Agent === "function") patient = new Agent({ headersTimeout: 0, bodyTimeout: 0 });
    } catch { patient = null; }
  }
  return patient ? { dispatcher: patient } : {};
}

/** The most a provider has been seen to allow for an answer, by server and model (see send). */
const CAPPED = 2048;
const outputCap = held_(new Map<string, number>());

export async function* generate(a: GenerateArgs): AsyncGenerator<Chunk> {
  const t = resolveTarget(a);
  const key = (a.apiKey ?? "").trim();
  /*
   * A key is required everywhere except a server on this machine, which
   * usually has no notion of one. Demanding a key from KoboldCpp would mean
   * typing a fake one to get past a check that protects nothing.
   */
  if (!key && t.needsKey) {
    throw new Error(`No API key saved for ${t.label}. Add one in Connection.`);
  }
  a = { ...a, apiKey: key };
  const known = outputCap.get(`${t.base}|${a.model}`);
  if (known && Number(a.sampling.maxTokens) > known) a = { ...a, capped: true, sampling: { ...a.sampling, maxTokens: known } };
  /*
   * A request nobody is waiting on — the Steward, the Offstage, anything asked in the background — is never left to
   * wait forever. A connection that dies quietly (a phone asleep, wifi handed to mobile data, a provider that never
   * finishes) sent no error and no answer, and a run waiting on it held its place until the app was restarted: every
   * later run refused as "already going". A story reply has its own signal, and its own stop button.
   */
  const local = isLocalBase(t.base);
  const limit = local ? LOCAL_TIMEOUT_MS : BACKGROUND_TIMEOUT_MS;
  // A background asking: its own time limit, and on a local server, its place given up to a story reply. Made by
  // hand, not with AbortSignal.any: the phone's Node has no such thing.
  let own: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (!a.signal && !a.sampling.stream) {
    own = new AbortController();
    const mine = own;
    timer = setTimeout(() => mine.abort(new DOMException("The operation timed out.", "TimeoutError")), limit);
    a = { ...a, signal: own.signal };
    if (local) {
      if (!background.has(t.base)) background.set(t.base, new Set());
      background.get(t.base)!.add(own);
    }
  } else if (local && a.sampling.stream) {
    // A story reply: anything the background has waiting on this server steps aside for it.
    for (const c of background.get(t.base) ?? []) c.abort(new YieldedToReply());
  }
  try {
    yield* send(a, t, key, limit);
  } finally {
    clearTimeout(timer);
    if (own) background.get(t.base)?.delete(own);
  }
}

async function* send(a: GenerateArgs, t: ReturnType<typeof resolveTarget>, key: string, limit: number): AsyncGenerator<Chunk> {
  let res: Response;
  try {
    res =
      t.wire === "anthropic" ? await callAnthropic(a, t.base)
      : t.wire === "responses" ? await callResponses(a, t.base)
      : await callOpenAI(a, t.base);
  } catch (e: any) {
    const why = a.signal?.aborted ? a.signal.reason : e;
    if (why instanceof YieldedToReply) throw why;
    if (why?.name === "TimeoutError" || e?.name === "TimeoutError") throw new Error(`${t.label} had not answered after ${limit / 60000} minutes, and was given up on.`);
    throw unreachable(t.base, e) ?? e;
  }

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    // Asked for more room to answer than the provider gives this model: NanoGPT's GLM 5.3 Flash answers 502
    // "upstream request failed" to anything over 2,048, and every background reading (4,000) failed so. Once, at
    // 2,048, and remembered for that model, rather than every reading failing.
    const room = Number(a.sampling.maxTokens) || 0;
    const contextFull = /exceed_context_size|exceeds the available context size|context.{0,20}(length|window|size).{0,40}exceed/i.test(detail);
    if (room > CAPPED && [400, 413, 422, 502].includes(res.status) && !a.capped && !contextFull) {
      console.log(`[cap] ${t.label} refused ${room} tokens of answer for ${a.model} (${res.status}); asking again with ${CAPPED}.`);
      // Remembered only if that was it: refused again with less room, it was something else, and later askings keep
      // the room they were given — one filtered reply is no reason to shorten every reply after it.
      let answered = false;
      for await (const chunk of generate({ ...a, capped: true, sampling: { ...a.sampling, maxTokens: CAPPED } })) {
        if (!answered) { answered = true; outputCap.set(`${t.base}|${a.model}`, CAPPED); }
        yield chunk;
      }
      return;
    }
    const path = WIRES.find((w) => w.id === t.wire)?.path ?? "/chat/completions";
    console.error(
      `\n--- ${t.label} request failed -------------------------\n` +
        `  POST     ${t.base}${path}\n` +
        `  model    ${a.model}\n` +
        `  key      ${key ? `${key.length} chars, starts "${key.slice(0, 6)}", ends "${key.slice(-4)}"` : "(none sent)"}\n` +
        `  status   ${res.status} ${res.statusText}\n` +
        `  response ${detail.slice(0, 800) || "(empty)"}\n` +
        `-------------------------------------------------------\n`,
    );
    if (res.status === 401 || res.status === 403)
      throw new Error(`${t.label} rejected the request (${res.status}). ${trimDetail(detail)}`);
    if (res.status === 404)
      throw new Error(`${t.label} has no model called "${a.model}". ${trimDetail(detail)}`);
    // llama-server's own words for a story longer than the room it was started with.
    if (/exceed_context_size|exceeds the available context size|context.{0,20}(length|window|size).{0,40}exceed/i.test(detail)) {
      // It needs room for the story and for the longest reply allowed: say which is the larger ask.
      let j: any = {};
      try { j = JSON.parse(detail)?.error ?? {}; } catch {}
      const reply = Number(a.sampling.maxTokens) || 0;
      const nPrompt = Number(j.n_prompt_tokens) || 0, nCtx = Number(j.n_ctx) || 0;
      // Made to fit, once: the reply given the room that is left, if that is still a reply worth having.
      const room = nCtx - nPrompt - 64;
      if (a.fitReply !== false && nPrompt && nCtx && room >= 256 && room < reply) {
        console.log(`[fit] ${t.label} holds ${nCtx}; ${nPrompt} sent, so the reply's room is cut from ${reply} to ${room}.`);
        yield* generate({ ...a, fitReply: false, sampling: { ...a.sampling, maxTokens: room } });
        return;
      }
      const sizes = j.n_ctx ? ` It holds ${j.n_ctx} tokens; this asked for ${j.n_prompt_tokens ?? "?"} of story and up to ${reply} for the reply.` : "";
      const lower = j.n_ctx && reply >= j.n_ctx / 2 ? `Lower "Reply length"` : `Lower "Context size" (or "Reply length")`;
      throw new ContextFull(`${t.label} has less room than Hearth asked for.${sizes} ${lower} in Hearth's generation settings, or start the server with more context (llama-server's -c).`, nPrompt, nCtx, reply);
    }
    throw new Error(`${t.label} returned ${res.status}. ${trimDetail(detail)}`);
  }

  /**
   * Streaming off: one response, whole. The caller consumes chunks either way,
   * so the reply is handed over as a single text chunk rather than making
   * every call site care which mode it asked for.
   */
  if (!a.sampling.stream) {
    const json: any = await res.json().catch((e: any) => {
      if (a.signal?.reason instanceof YieldedToReply) throw a.signal.reason;
      if (e?.name === "TimeoutError" || e?.name === "AbortError") throw new Error(`${t.label} had not finished answering after ${limit / 60000} minutes, and was given up on.`);
      return null;
    });
    if (!json) throw new Error(`${t.label} sent a reply that could not be read.`);
    if (json.error) throw new Error(json.error.message ?? "Provider reported an error.");
    if (t.wire === "anthropic") {
      for (const block of json.content ?? []) {
        if (block?.type === "thinking" && block.thinking)
          yield { kind: "reasoning", text: block.thinking };
        if (block?.type === "text" && block.text) yield { kind: "text", text: block.text };
      }
      if (json.usage?.output_tokens) yield { kind: "usage", tokens: json.usage.output_tokens };
      if (json.stop_reason) yield { kind: "stop", reason: String(json.stop_reason) };
    } else if (t.wire === "responses") {
      /*
       * The responses shape nests one level deeper than chat completions: a
       * list of output items, each with its own list of content parts. Reasoning
       * arrives as its own item type rather than as a field on the message.
       */
      for (const item of json.output ?? []) {
        if (item?.type === "reasoning") {
          for (const s of item.summary ?? []) {
            if (s?.text) yield { kind: "reasoning", text: s.text };
          }
        }
        for (const part of item?.content ?? []) {
          if (part?.type === "output_text" && part.text) yield { kind: "text", text: part.text };
        }
      }
      if (json.usage?.output_tokens) yield { kind: "usage", tokens: json.usage.output_tokens };
      const why = json.incomplete_details?.reason;
      if (why) yield { kind: "stop", reason: String(why) };
    } else {
      const m = json.choices?.[0]?.message ?? {};
      const think = m.reasoning ?? m.reasoning_content;
      if (typeof think === "string" && think) yield { kind: "reasoning", text: think };
      if (typeof m.content === "string" && m.content) yield { kind: "text", text: m.content };
      if (json.usage?.completion_tokens)
        yield { kind: "usage", tokens: json.usage.completion_tokens, read: readOf(json), thought: thoughtOf(json) };
      // OpenRouter passes on the model's own reason beside its normalised one; the model's says more ("SAFETY").
      const c = json.choices?.[0] ?? {};
      if (typeof m.refusal === "string" && m.refusal) yield { kind: "stop", reason: "refusal" };
      else if (c.native_finish_reason || c.finish_reason) yield { kind: "stop", reason: String(c.native_finish_reason || c.finish_reason) };
    }
    return;
  }

  for await (const data of sseLines(res.body)) {
    if (data === "[DONE]") return;
    let evt: any;
    try {
      evt = JSON.parse(data);
    } catch {
      continue;
    }
    if (evt.error) throw new Error(evt.error.message ?? "Provider reported an error.");

    if (t.wire === "anthropic") {
      if (evt.type === "content_block_delta") {
        const d = evt.delta ?? {};
        if (d.type === "text_delta" && d.text) yield { kind: "text", text: d.text };
        if (d.type === "thinking_delta" && d.thinking)
          yield { kind: "reasoning", text: d.thinking };
      }
      const u = evt.usage ?? evt.message?.usage;
      if (u?.output_tokens) yield { kind: "usage", tokens: u.output_tokens };
      // Why it stopped, streamed as it is when not: "max_tokens" is Reply length run out (I-W19).
      if (evt.type === "message_delta" && evt.delta?.stop_reason) yield { kind: "stop", reason: String(evt.delta.stop_reason) };
    } else if (t.wire === "responses") {
      // Its failures are events of their own, not an error field: passed over, the reply just ended, empty, with no
      // word of why.
      if (evt.type === "error" || evt.type === "response.failed") {
        throw new Error(String(evt.message ?? evt.response?.error?.message ?? evt.error?.message ?? "The provider stopped with an error."));
      }
      // Typed events rather than deltas on a choice. Only the text and the
      // reasoning summary are wanted; the rest describe structure we rebuilt
      // ourselves on the way in.
      if (evt.type === "response.output_text.delta" && evt.delta) {
        yield { kind: "text", text: evt.delta };
      }
      if (evt.type === "response.reasoning_summary_text.delta" && evt.delta) {
        yield { kind: "reasoning", text: evt.delta };
      }
      const done = evt.response?.usage?.output_tokens;
      if (done) yield { kind: "usage", tokens: done };
      const why = evt.type === "response.incomplete" ? evt.response?.incomplete_details?.reason : undefined;
      if (why) yield { kind: "stop", reason: String(why) };
    } else {
      const d = evt.choices?.[0]?.delta ?? {};
      // Providers disagree on the field name for reasoning streams.
      const think = d.reasoning ?? d.reasoning_content;
      if (typeof think === "string" && think) yield { kind: "reasoning", text: think };
      if (typeof d.content === "string" && d.content) yield { kind: "text", text: d.content };
      if (evt.usage?.completion_tokens || evt.timings?.predicted_n)
        yield { kind: "usage", tokens: evt.usage?.completion_tokens ?? evt.timings.predicted_n, read: readOf(evt), thought: thoughtOf(evt) };
      // The last chunk says why it ended; before this, a stream's reason was dropped here and never reached anyone.
      const c = evt.choices?.[0];
      if (c?.native_finish_reason || c?.finish_reason) yield { kind: "stop", reason: String(c.native_finish_reason || c.finish_reason) };
    }
  }
}

/** How much of what it wrote was thinking, when the server says (I-W25). */
function thoughtOf(o: any): number | undefined {
  const n = Number(o?.usage?.reasoning_tokens ?? o?.usage?.completion_tokens_details?.reasoning_tokens);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * Models that think whatever they are asked, and how much room a background reading gives them to think and still
 * answer (I-W25). Per model, not for every model: each is measured before it is listed.
 * - GLM 5.3 on NanoGPT: every way of switching thinking off is refused ("always thinks", reasoning_required), and the
 *   lowest effort it takes ("low") still thought past 4,000 tokens on a heavy Steward reading and never answered.
 *   NanoGPT allows it 131,072 output tokens.
 */
export const THINKING_ROOM: { provider: string; model: RegExp; tokens: number }[] = [
  { provider: "nanogpt", model: /glm-?5\.3/i, tokens: 8192 },
];

/** The room a background reading gives this model's answer, if it is one that always thinks; otherwise null. */
export function thinkingRoom(provider: string, model: string): number | null {
  return THINKING_ROOM.find((r) => r.provider === provider && r.model.test(String(model ?? "")))?.tokens ?? null;
}

/** How much the model read, when the server says: the usual usage figure, or llama.cpp's own timings. */
function readOf(o: any): number | undefined {
  const n = Number(o?.usage?.prompt_tokens ?? o?.timings?.prompt_n);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/**
 * "No thinking", said the way each model family actually listens.
 *
 * Most services have no setting that stops an open model thinking — they
 * ignore reasoning_effort, or only hide the thinking — but the models
 * themselves were trained on an off switch in the prompt. Nemotron reads
 * "/no_think" (its first versions, "detailed thinking off"), Qwen3 reads
 * "/no_think", GLM reads "/nothink". Written into the prompt, it works
 * wherever the model is served. A family with no switch gets nothing.
 */
export function thinkingOffSwitch(model: string): string | null {
  const m = String(model ?? "").toLowerCase();
  if (/nemotron/.test(m)) return "detailed thinking off\n/no_think";
  // Not the 2507 Instruct and Thinking models: one never thinks and the other always does, and neither reads it.
  if (/qwen-?3/.test(m) && /2507/.test(m)) return null;
  if (/qwen-?3|qwq/.test(m)) return "/no_think";
  if (/glm-?4\.[5-9]|glm-?z1|glm-?5/.test(m)) return "/nothink";
  return null;
}

/**
 * "No thinking", as a request: what each service and model family takes for
 * it, beyond the prompt switch above. Not every model can stop — DeepSeek R1,
 * Kimi K2-Thinking and o-series models always think, and Gemini 2.5 Pro and
 * GPT-5 can only be turned down — so this asks for the least there is, and
 * never for something the service would refuse.
 */
export function thinkingOffRequest(provider: string, base: string, model: string): { model: string; extra: Record<string, unknown> } {
  const m = String(model ?? "").toLowerCase();
  const host = String(base ?? "").toLowerCase();
  const extra: Record<string, unknown> = {};
  let id = model;
  // The same model without its thinking: NanoGPT's ":thinking" variants, DeepSeek's reasoner.
  if (/:thinking$/i.test(id)) id = id.replace(/:thinking$/i, "");
  if (host.includes("api.deepseek.com") && m === "deepseek-reasoner") id = "deepseek-chat";
  if (provider === "openrouter") {
    // Told not to think at all, not merely to hide it.
    extra.reasoning = { enabled: false, exclude: true };
  } else if (provider === "custom" && isLocalBase(base)) {
    // A server on this machine (llama.cpp, vLLM, LM Studio) takes the chat template's own switch:
    // enable_thinking for Qwen and GLM, thinking for DeepSeek's.
    extra.chat_template_kwargs = { enable_thinking: false, thinking: false };
  } else if (/(^|\.)z\.ai|bigmodel\.cn/.test(host) && /glm/.test(m)) {
    extra.thinking = { type: "disabled" };
  } else if ((provider === "nanogpt" || host.includes("nano-gpt.com")) && /glm/.test(m)) {
    // NanoGPT's GLM: "/nothink" is not heard, and "none", enabled:false and Zhipu's thinking:disabled are refused
    // (400). "low" is heard — a token of thinking, then the answer. Measured on GLM 5.3 Flash: unasked, it thought
    // through all 2,048 tokens of a Steward's reading and never answered.
    extra.reasoning_effort = "low";
  } else if (provider === "google" && /gemini/.test(m)) {
    // Flash can be switched off; Pro and Gemini 3 only turned down.
    extra.reasoning_effort = /2\.5-flash/.test(m) ? "none" : /2\.5-pro|gemini-3/.test(m) ? "low" : undefined;
  } else if (/gpt-5/.test(m) && !/gpt-5[\w.-]*-chat/.test(m)) {
    // GPT-5 thinks a little at the least; 5.1 and later can be told none at all.
    extra.reasoning_effort = /gpt-5\.\d/.test(m) ? "none" : "minimal";
  } else if (/(^|\/)o[134](-|$)/.test(m)) {
    extra.reasoning_effort = "low";
  }
  for (const k of Object.keys(extra)) if (extra[k] === undefined) delete extra[k];
  return { model: id, extra };
}

async function callOpenAI(a: GenerateArgs, base: string) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    // NanoGPT requires this for streaming, and would be misled by it otherwise.
    accept: a.sampling.stream ? "text/event-stream" : "application/json",
  };
  // Sent only when there is one. A bare `Bearer ` is not the same as silence,
  // and some local servers refuse it rather than ignoring it.
  if (a.apiKey) headers.authorization = `Bearer ${a.apiKey}`;
  if (a.provider === "openrouter") {
    headers["http-referer"] = "http://localhost";
    headers["x-title"] = "Hearth";
  }

  const s = a.sampling;
  const body: Record<string, unknown> = {
    model: a.model,
    stream: s.stream,
    temperature: s.temperature,
    max_tokens: s.maxTokens,
    top_p: s.topP,
    // No system message at all when there is nothing to say in one: some
    // models (Gemma, on Google's own API) refuse the role outright, empty or
    // not, and their callers fold the instructions into the request instead.
    messages: [
      ...(a.system ? [{ role: "system", content: a.system }] : []),
      ...a.messages,
      ...(a.prefill ? [{ role: "assistant", content: a.prefill }] : []),
    ],
  };
  // Thinking off, in the model's own words: at the end of the system message, or of the last thing
  // the user said when there is no system message to put it in.
  const offSwitch = s.reasoningEffort === "off" ? thinkingOffSwitch(a.model) : null;
  if (offSwitch) {
    const msgs = body.messages as { role: string; content: unknown }[];
    const sys = msgs.find((m) => m.role === "system" && typeof m.content === "string");
    const lastUser = [...msgs].reverse().find((m) => m.role === "user" && typeof m.content === "string");
    const target = sys ?? lastUser;
    if (target) target.content = `${target.content}\n\n${offSwitch}`;
  }
  // Only meaningful on a stream; some servers reject it on a plain request.
  if (s.stream) body.stream_options = { include_usage: true };
  // Not universally supported, so only sent when moved off neutral.
  if (s.frequencyPenalty) body.frequency_penalty = s.frequencyPenalty;
  if (s.presencePenalty) body.presence_penalty = s.presencePenalty;
  if (s.minP > 0) body.min_p = s.minP;
  if (s.repetitionPenalty !== 1) body.repetition_penalty = s.repetitionPenalty;
  /**
   * Reasoning effort, in each provider's own dialect. OpenRouter takes a
   * `reasoning` object and is the only one that can be told to skip thinking
   * outright; the plain OpenAI shape is a single string. Nothing is sent when
   * the setting is empty, which leaves the model's own default alone.
   */
  if (s.reasoningEffort === "off") {
    const off = thinkingOffRequest(a.provider, base, a.model);
    body.model = off.model;
    Object.assign(body, off.extra);
  } else if (s.reasoningEffort) {
    if (a.provider === "openrouter") body.reasoning = { effort: s.reasoningEffort };
    else body.reasoning_effort = s.reasoningEffort;
  }

  return fetch(`${base}/chat/completions`, {
    ...(await untimed(base)),
    method: "POST",
    headers,
    signal: a.signal,
    body: JSON.stringify(body),
  });
}

/**
 * OpenAI's newer shape, which some relays speak and some only speak.
 *
 * Same conversation, different nouns: the system prompt is `instructions`
 * rather than a message, the turns are `input`, and the ceiling is
 * `max_output_tokens`. Worth supporting on its own rather than pretending
 * every OpenAI-compatible address takes chat/completions, because the ones
 * that don't fail with a 404 that reads like a missing model.
 */
async function callResponses(a: GenerateArgs, base: string) {
  const s = a.sampling;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: s.stream ? "text/event-stream" : "application/json",
  };
  if (a.apiKey) headers.authorization = `Bearer ${a.apiKey}`;

  const body: Record<string, unknown> = {
    model: a.model,
    stream: s.stream,
    ...(a.system ? { instructions: a.system } : {}),
    input: [
      ...forResponses(a.messages),
      ...(a.prefill ? [{ role: "assistant", content: a.prefill }] : []),
    ],
    temperature: s.temperature,
    top_p: s.topP,
    max_output_tokens: s.maxTokens,
  };
  // This shape has no repetition or presence penalties at all, so they are
  // dropped rather than faked. "off" means don't ask for thinking.
  if (s.reasoningEffort && s.reasoningEffort !== "off") {
    body.reasoning = { effort: s.reasoningEffort, summary: "auto" };
  }

  return fetch(`${base}/responses`, {
    ...(await untimed(base)),
    method: "POST",
    headers,
    signal: a.signal,
    body: JSON.stringify(body),
  });
}

/** Thinking budgets, in tokens, for each rung of `reasoningEffort`. */
const ANTHROPIC_THINKING: Record<string, number> = {
  minimal: 1024, low: 4096, medium: 10000, high: 20000,
};

async function callAnthropic(a: GenerateArgs, base: string) {
  const s = a.sampling;
  const shaped = forAnthropic(a.system ?? "", a.messages);
  // Anthropic supports temperature and top_p only. min_p and the repetition
  // penalties have no equivalent, so they are dropped rather than faked.
  const body: Record<string, unknown> = {
    model: a.model,
    stream: s.stream,
    ...(shaped.system ? { system: shaped.system } : {}),
    temperature: Math.min(s.temperature, 1),
    top_p: s.topP,
    max_tokens: s.maxTokens,
    messages: [...shaped.messages, ...(a.prefill ? [{ role: "assistant", content: a.prefill }] : [])],
  };

  /**
   * Extended thinking, when asked for. Anthropic's rules are strict: the
   * budget must be below max_tokens, and neither temperature nor top_p may be
   * set alongside it — so both come back out rather than being sent and
   * rejected. "off" and "" both mean no thinking block, which is the default.
   */
  const budget = ANTHROPIC_THINKING[s.reasoningEffort];
  if (budget) {
    const room = Math.max(1024, Math.min(budget, s.maxTokens - 512));
    body.thinking = { type: "enabled", budget_tokens: room };
    body.max_tokens = Math.max(s.maxTokens, room + 512);
    delete body.temperature;
    delete body.top_p;
  }

  return fetch(`${base}/messages`, {
    ...(await untimed(base)),
    method: "POST",
    headers: {
      "content-type": "application/json",
      // Omitted when absent, for the same reason as the bearer token above.
      ...(a.apiKey ? { "x-api-key": a.apiKey } : {}),
      "anthropic-version": "2023-06-01",
    },
    signal: a.signal,
    body: JSON.stringify(body),
  });
}

async function* sseLines(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
  }
  // The last line, if the stream ended without a newline after it: some servers close straight after their last
  // event, and its words — the end of the reply, or what it cost — were left in the buffer and lost.
  buf += decoder.decode();
  for (const line of buf.split("\n").map((l) => l.trim())) if (line.startsWith("data:")) yield line.slice(5).trim();
}

function trimDetail(s: string) {
  try {
    const j = JSON.parse(s);
    return j.error?.message ?? j.message ?? s.slice(0, 300);
  } catch {
    return s.slice(0, 300);
  }
}
