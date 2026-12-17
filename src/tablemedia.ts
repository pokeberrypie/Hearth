/**
 * What a shared table hears: music, ambience and voice (A12, R11).
 *
 * Each is the host's to share or keep, independently, per table. Each guest then plays what is shared with their own
 * controls (their own play, pause and volume), not in lockstep with the host.
 *
 * The defaults follow what each one costs the host:
 * - Ambience is on. It is synthesised in the listener's own browser from a name ("rain", "fire"), so sharing it
 *   reveals nothing and costs nothing.
 * - Music is off. It is the host's own files, streamed down the host's connection.
 * - Voice is off. It is paid for, per character, on the host's ElevenLabs key.
 *
 * What a guest may reach is bounded by the table, never by what the guest asks for: only tracks in this chat's
 * playlist, and only lines read from this chat's own messages. A guest cannot send their own text to the host's key.
 */

export type Sharing = { music: boolean; ambience: boolean; voice: boolean };

export const SHARING_DEFAULT: Sharing = { music: false, ambience: true, voice: false };

/** A table's stored choices, with the defaults filled in for anything never chosen. */
export function sharingOf(raw: unknown): Sharing {
  let v: any = raw;
  if (typeof v === "string") { try { v = v ? JSON.parse(v) : {}; } catch { v = {}; } }
  if (!v || typeof v !== "object") v = {};
  const pick = (k: keyof Sharing) => (typeof v[k] === "boolean" ? v[k] : SHARING_DEFAULT[k]);
  return { music: pick("music"), ambience: pick("ambience"), voice: pick("voice") };
}

/** The stored choices with a change applied. Only true and false are taken; anything else leaves the choice as it was. */
export function withSharing(raw: unknown, patch: unknown): Sharing {
  const cur = sharingOf(raw);
  const p: any = patch && typeof patch === "object" ? patch : {};
  for (const k of ["music", "ambience", "voice"] as const) if (typeof p[k] === "boolean") cur[k] = p[k];
  return cur;
}

/**
 * Spoken lines, kept briefly, so a line several guests ask for is paid for once.
 *
 * Keyed by the message, its current text and the line, so an edit or a swipe is a different key, never a stale line.
 * Bounded by count, oldest out first.
 */
export class LineCache {
  private m = new Map<string, { type: string; bytes: Uint8Array }>();
  constructor(private most = 48) {}
  static key(messageId: string, content: string, line: number): string {
    let h = 0;
    for (let i = 0; i < content.length; i++) h = (Math.imul(h, 31) + content.charCodeAt(i)) | 0;
    return `${messageId}:${content.length}:${h}:${line}`;
  }
  get(key: string) {
    const v = this.m.get(key);
    if (v) { this.m.delete(key); this.m.set(key, v); }
    return v;
  }
  set(key: string, v: { type: string; bytes: Uint8Array }) {
    this.m.delete(key);
    this.m.set(key, v);
    while (this.m.size > this.most) this.m.delete(this.m.keys().next().value as string);
  }
  get size() { return this.m.size; }
}
