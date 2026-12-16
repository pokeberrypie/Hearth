/**
 * What a guest's feed carries while the host's reply is written.
 *
 * The host's reply is teed to the table frame by frame, so guests watch it arrive. Not all of it: the model's
 * thinking restates the brief it was given — rumours, what someone secretly knows, who means whom harm — which is
 * the Story World the table is never shown; and an impersonation is the host's own turn, drafted for them alone.
 *
 *   bun test src/tablefeed.test.ts
 */

import { afterAll, describe, expect, test } from "bun:test";

import { db, setSettings, wipe } from "./test-support";

const { app } = await import("./index");

const AWAY = { incoming: { socket: { remoteAddress: "203.0.113.9" } } };
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}, env: any = AWAY) => app.fetch(new Request(`http://table.example${path}`, init), env);
const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });

const stream = (deltas: Record<string, string>[]) => {
  const enc = new TextEncoder();
  return new Response(new ReadableStream({ start(c) {
    for (const delta of deltas) c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`));
    c.enqueue(enc.encode("data: [DONE]\n\n")); c.close();
  } }), { headers: { "content-type": "text/event-stream" } });
};

async function table() {
  wipe();
  setSettings({ mode: "story", provider: "custom", custom_base: "http://127.0.0.1:8080/v1", custom_format: "openai", model: "m", steward_on: "0", story_world: "0" });
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('c1', 'Ser Arys Oakheart', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES ('chat1', 'c1', 'The Inn', 1, 1)").run();
  const share = (await (await ask("/api/shares", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: "chat1" }) }, HOME)).json()) as any;
  const res = await ask(share.join);
  const cookie = `hearth_player=${/hearth_player=([^;]+)/.exec(res.headers.get("set-cookie") ?? "")?.[1] ?? ""}`;
  return cookie;
}

/** Everything the guest's feed said while `during` ran. */
async function heard(cookie: string, during: () => Promise<unknown>) {
  const live = await ask("/api/table/live", { headers: { cookie } });
  const reader = live.body!.getReader();
  let text = "";
  const reading = (async () => {
    const dec = new TextDecoder();
    for (;;) { const r = await reader.read(); if (r.done) break; text += dec.decode(r.value); }
  })().catch(() => {});
  await during();
  await new Promise((r) => setTimeout(r, 30));
  await reader.cancel().catch(() => {});
  await reading;
  return text.split("\n\n").filter((l) => l.startsWith("data: ")).map((l) => JSON.parse(l.slice(6)));
}

const generate = async (mode: string) => (await ask("/api/chats/chat1/generate", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ content: "Ser.", mode }),
}, HOME)).text();

describe("the host's reply, as a guest's feed carries it", () => {
  test("the story and its ending reach the table; the thinking does not", async () => {
    const cookie = await table();
    globalThis.fetch = (async () => stream([{ reasoning_content: "SECRET he knows the letters are forged" }, { content: "Arys bows." }])) as any;
    const frames = (await heard(cookie, () => generate("reply"))).filter((f) => f.event === "frame");
    const said = JSON.stringify(frames);
    expect(said).toContain("Arys bows.");
    expect(frames.some((f) => f.done)).toBe(true);
    expect(frames.some((f) => f.userMessageId)).toBe(true);
    expect(said).not.toContain("SECRET");
    expect(frames.some((f) => "reasoning" in f)).toBe(false);
  });

  test("an impersonation — the host's own turn, drafted for them — reaches nobody else", async () => {
    const cookie = await table();
    globalThis.fetch = (async () => stream([{ content: "DRAFT Yvenna says something she may not keep." }])) as any;
    const frames = (await heard(cookie, () => generate("impersonate"))).filter((f) => f.event === "frame");
    expect(JSON.stringify(frames)).not.toContain("DRAFT");
  });
});
