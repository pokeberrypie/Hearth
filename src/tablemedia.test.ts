/**
 * What a shared table hears (A12, R11): music, ambience and paid voice, each shared or kept by the host, per table.
 *
 *   bun test src/tablemedia.test.ts
 */

import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { db, setSettings, wipe } from "./test-support";
import { LineCache, SHARING_DEFAULT, sharingOf, withSharing } from "./tablemedia";
import { guestMayTouch } from "./share";

const { app } = await import("./index");

const AWAY = { incoming: { socket: { remoteAddress: "203.0.113.9" } } };
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}, env: any = AWAY) => app.fetch(new Request(`http://table.example${path}`, init), env);
const json = (method: string, body: unknown, extra: Record<string, string> = {}) =>
  ({ method, headers: { "content-type": "application/json", ...extra }, body: JSON.stringify(body) });

const real = globalThis.fetch;
let sent: string[] = [];

beforeEach(() => {
  wipe();
  const t = Date.now();
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('c1', 'Melda', 'An innkeeper.', ?)").run(t);
  db.query("INSERT INTO chats (id, character_id, title, ambience, created_at, updated_at) VALUES ('chat1', 'c1', 'Roseroad', 'fire', ?, ?)").run(t, t);
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m1', 'chat1', 'assistant', 'Melda', ?, ?)")
    .run('She sets down the cup. "The good room is yours."', t);
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m2', 'chat1', 'user', 'Bran', 'Read this out on your key.', ?)").run(t + 1);
  setSettings({ mode: "story", persona_name: "Host" });
  sent = [];
  globalThis.fetch = (async (u: any, init: any) => {
    const url = String(u?.url ?? u);
    if (url.startsWith("http://table.example")) return real(u, init);
    sent.push(`${url} ${init?.body ?? ""}`);
    return new Response(new Uint8Array([0xff, 0xf3, sent.length]), { headers: { "content-type": "audio/mpeg" } });
  }) as any;
});
afterEach(() => { globalThis.fetch = real; });

async function seat() {
  const share = (await (await ask("/api/shares", json("POST", { chat_id: "chat1" }), HOME)).json()) as any;
  const res = await ask(share.join, {}, AWAY);
  const cookie = `hearth_player=${/hearth_player=([^;]+)/.exec(res.headers.get("set-cookie") ?? "")?.[1] ?? ""}`;
  return { share, cookie };
}
const stateOf = async (cookie: string) => (await (await ask("/api/table/state", { headers: { cookie } })).json()) as any;
const share = (id: string, patch: unknown) => ask(`/api/shares/${id}/sharing`, json("PUT", patch), HOME);

async function addTrack(name: string): Promise<string> {
  const form = new FormData();
  form.append("files", new File([new Uint8Array([1, 2, 3, 4, 5, 6])], name, { type: "audio/mpeg" }));
  const r = (await (await ask("/api/music", { method: "POST", body: form }, HOME)).json()) as any;
  return r.added[0].id;
}

describe("the host's choices", () => {
  test("defaults: ambience on, music and voice off; only booleans change a choice", () => {
    expect(sharingOf("{}")).toEqual(SHARING_DEFAULT);
    expect(SHARING_DEFAULT).toEqual({ music: false, ambience: true, voice: false });
    expect(sharingOf("not json")).toEqual(SHARING_DEFAULT);
    expect(withSharing("{}", { music: true, voice: "yes", ambience: 0 })).toEqual({ music: true, ambience: true, voice: false });
  });

  test("the switches are the host's: a guest cannot reach them", async () => {
    const { share: s, cookie } = await seat();
    expect(guestMayTouch("PUT", `/api/shares/${s.id}/sharing`)).toBe(false);
    const r = await ask(`/api/shares/${s.id}/sharing`, json("PUT", { voice: true }, { cookie }), AWAY);
    expect(r.status).toBe(403);
    const list = (await (await ask("/api/shares", {}, HOME)).json()) as any[];
    expect(list[0].sharing).toEqual(SHARING_DEFAULT);
  });
});

describe("ambience", () => {
  test("shared by default, and withheld when switched off", async () => {
    const { share: s, cookie } = await seat();
    expect((await stateOf(cookie)).media).toEqual({ ambience: "fire", music: null, voice: false });
    expect((await share(s.id, { ambience: false })).status).toBe(200);
    expect((await stateOf(cookie)).media.ambience).toBeNull();
  });
});

describe("music", () => {
  test("off: no playlist is offered and no track streams", async () => {
    const a = await addTrack("Hearthsong.mp3");
    await ask("/api/chats/chat1/music", json("PUT", { tracks: [a], shuffle: false }), HOME);
    const { cookie } = await seat();
    expect((await stateOf(cookie)).media.music).toBeNull();
    expect((await ask(`/api/table/music/${a}/play`, { headers: { cookie } })).status).toBe(404);
  });

  test("on: only this chat's playlist, titles and ids, and only those tracks stream", async () => {
    const a = await addTrack("Hearthsong.mp3");
    const other = await addTrack("Private demo.mp3");
    await ask("/api/chats/chat1/music", json("PUT", { tracks: [a], shuffle: true }), HOME);
    const { share: s, cookie } = await seat();
    await share(s.id, { music: true });
    const m = (await stateOf(cookie)).media.music;
    expect(m).toEqual({ tracks: [{ id: a, title: "Hearthsong" }], shuffle: true });
    const play = await ask(`/api/table/music/${a}/play`, { headers: { cookie } });
    expect(play.status).toBe(200);
    expect(new Uint8Array(await play.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4, 5, 6]));
    // A range, as a phone's player asks for one.
    const part = await ask(`/api/table/music/${a}/play`, { headers: { cookie, range: "bytes=2-3" } });
    expect(part.status).toBe(206);
    // The rest of the library is not the table's.
    expect((await ask(`/api/table/music/${other}/play`, { headers: { cookie } })).status).toBe(404);
    // And without a seat, nothing.
    expect((await ask(`/api/table/music/${a}/play`)).status).toBe(403);
  });

  test("a binned track drops out of what the table hears", async () => {
    const a = await addTrack("Hearthsong.mp3");
    await ask("/api/chats/chat1/music", json("PUT", { tracks: [a] }), HOME);
    const { share: s, cookie } = await seat();
    await share(s.id, { music: true });
    await ask(`/api/music/${a}`, { method: "DELETE" }, HOME);
    expect((await stateOf(cookie)).media.music).toBeNull();
    expect((await ask(`/api/table/music/${a}/play`, { headers: { cookie } })).status).toBe(404);
  });
});

describe("voice", () => {
  test("off, or with no key: refused, and nothing is sent to ElevenLabs", async () => {
    const { share: s, cookie } = await seat();
    const r = await ask("/api/table/voice/lines", json("POST", { message_id: "m1" }, { cookie }));
    expect(r.status).toBe(403);
    await share(s.id, { voice: true });
    expect((await stateOf(cookie)).media.voice).toBe(false);   // shared, but the host has no key
    expect((await ask("/api/table/voice/speak", json("POST", { message_id: "m1", line: 0 }, { cookie }))).status).toBe(403);
    expect(sent).toEqual([]);
  });

  test("on: the table's replies are read in the host's voices, and each line is paid for once", async () => {
    setSettings({ key_elevenlabs: "sk-el", voice_default: "everyone", voice_narrator: "teller", voice_reads: "all" });
    const { share: s, cookie } = await seat();
    await share(s.id, { voice: true });
    expect((await stateOf(cookie)).media.voice).toBe(true);
    const lines = (await (await ask("/api/table/voice/lines", json("POST", { message_id: "m1" }, { cookie }))).json()) as any;
    expect(lines.lines.length).toBeGreaterThan(0);
    const first = await ask("/api/table/voice/speak", json("POST", { message_id: "m1", line: 0 }, { cookie }));
    expect(first.status).toBe(200);
    expect(first.headers.get("content-type")).toBe("audio/mpeg");
    const a = new Uint8Array(await first.arrayBuffer());
    // A second guest asks for the same line: the kept copy, and ElevenLabs is not asked again.
    const again = await ask("/api/table/voice/speak", json("POST", { message_id: "m1", line: 0 }, { cookie }));
    expect(new Uint8Array(await again.arrayBuffer())).toEqual(a);
    expect(sent.length).toBe(1);
    expect(sent[0]).toContain("/v1/text-to-speech/");
  });

  test("a guest's own words, another chat's message, or a made-up line never reach the key", async () => {
    setSettings({ key_elevenlabs: "sk-el", voice_default: "everyone" });
    const t = Date.now();
    db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES ('chat2', 'c1', 'Elsewhere', ?, ?)").run(t, t);
    db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('x1', 'chat2', 'assistant', 'Melda', 'Private.', ?)").run(t);
    const { share: s, cookie } = await seat();
    await share(s.id, { voice: true });
    for (const message_id of ["m2", "x1", "nope"]) {
      expect((await ask("/api/table/voice/speak", json("POST", { message_id, line: 0 }, { cookie }))).status).toBe(404);
    }
    expect((await ask("/api/table/voice/speak", json("POST", { message_id: "m1", line: 99 }, { cookie }))).status).toBe(400);
    expect((await ask("/api/table/voice/speak", json("POST", { message_id: "m1", line: 0, text: "anything" }, { cookie }))).status).toBe(200);
    // Whatever was sent (perhaps nothing: the line may already be kept) is the reply's own words, never the guest's.
    for (const body of sent) {
      expect(body).not.toContain("anything");
      expect(body).not.toContain("Read this out");
      expect(body).not.toContain("Private");
    }
  });
});

describe("the line cache", () => {
  test("an edit or a swipe is a new key; the oldest goes first", () => {
    expect(LineCache.key("m", "a", 0)).not.toBe(LineCache.key("m", "b", 0));
    const c = new LineCache(2);
    const v = { type: "audio/mpeg", bytes: new Uint8Array([1]) };
    c.set("a", v); c.set("b", v); c.get("a"); c.set("c", v);
    expect(c.get("b")).toBeUndefined();
    expect(c.get("a")).toBe(v);
    expect(c.size).toBe(2);
  });
});

describe("guests are told when it changes", () => {
  test("the host switching music on, or changing the ambience, reaches the table's feed", async () => {
    const SRC = await Bun.file(new URL("./index.ts", import.meta.url)).text();
    // mediaChanged is called from each place the table's sound can change.
    for (const where of ["api.put(\"/shares/:id/sharing\"", "api.put(\"/chats/:id/music\"", "function dressTheScene"]) {
      const at = SRC.indexOf(where);
      expect(at).toBeGreaterThan(-1);
      expect(SRC.slice(at, at + 1600)).toContain("mediaChanged(");
    }
  });
});
