/**
 * I-W25: how a Steward reading ended, and what of it is believed. A reading cut off while it thought has no answer,
 * whatever its drafts say; its thinking stands for an answer only when the reading finished and the thinking ends in
 * whole lines of the answer's form; the room it is given is the author's setting, or more only for a model listed as
 * always thinking; failures in a row wait longer and then set the stretch aside; and every run says why it ended.
 *
 *   bun test src/stewardfinish.test.ts
 */
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { completedAnswer } from "./steward";
import { thinkingRoom } from "./providers";
import { db, setSettings, wipe } from "./test-support";

const { app, stewardTurn } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const readNow = async () => (await app.fetch(new Request("http://home.test/api/chats/ch/steward/now", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }), HOME)).json();

const realFetch = globalThis.fetch;
afterAll(() => { globalThis.fetch = realFetch; });

type Reply = { content?: string; reasoning?: string; finish?: string; reasoningTokens?: number };
let replies: Reply[] = [];
let sent: any[] = [];
beforeEach(() => {
  replies = []; sent = [];
  globalThis.fetch = (async (_u: any, init: any) => {
    const body = JSON.parse(init.body);
    const all = JSON.stringify(body.messages ?? "");
    if (!all.includes("You keep the records")) return Response.json({ choices: [{ message: { content: "NONE" }, finish_reason: "stop" }] });
    sent.push(body);
    const r = replies.shift() ?? { content: "NONE", finish: "stop" };
    return Response.json({
      choices: [{ message: { content: r.content ?? "", reasoning: r.reasoning ?? "" }, ...(r.finish ? { finish_reason: r.finish } : {}) }],
      usage: { prompt_tokens: 3000, completion_tokens: (r.reasoningTokens ?? 0) + 50, reasoning_tokens: r.reasoningTokens ?? 0 },
    });
  }) as any;
});

const STORY = [
  "*Yvenna rides on beside Arys.*",
  "*Arys reins in on the last rise.* Almost home, my lady. Decide tonight, not at the gate.",
];
const GOOD = 'EVENT | Arys urges a decision | "Decide tonight, not at the gate"';
function seed(more: Record<string, string> = {}) {
  wipe();
  setSettings({ mode: "story", story_world: "1", steward_on: "1", steward_every: "1", scene_takes: "0", offstage_level: "off", gossip_level: "off",
    provider: "openrouter", key_openrouter: "sk-proxy", key_nanogpt: "sk-proxy", model: "story/model", ...more });
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('a', 'Ser Arys Oakheart', 1)").run();
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('y', 'Yvenna Hightower', 1)").run();
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at, persona_id) VALUES ('ch', 'a', 'Road', 1, 1, 'y')").run();
  db.query("INSERT INTO chat_members (id, chat_id, character_id, position) VALUES ('m', 'ch', 'a', 0)").run();
  STORY.forEach((text, i) => say(i % 2 ? "assistant" : "user", text));
}
let n = 0, clock = 0;
function say(role: string, content: string) {
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at, character_id) VALUES (?, 'ch', ?, ?, ?, ?, ?)")
    .run(`m${++n}`, role, role === "user" ? "Yvenna Hightower" : "Ser Arys Oakheart", content, (clock = Math.max(Date.now(), clock) + 1), role === "user" ? null : "a");
}
const runs = () => db.query("SELECT * FROM steward_runs WHERE chat_id = 'ch' ORDER BY created_at, rowid").all() as any[];
const lastRun = () => runs().at(-1);
const diag = () => JSON.parse(lastRun().diagnostics || "{}");
const kept = () => db.query("SELECT kind, title FROM chronicle WHERE chat_id = 'ch' AND undone_at IS NULL AND kind = 'event'").all() as any[];

describe("a reading cut off while it thought", () => {
  test("has no answer: its drafts are not read, it is said plainly, and the run says why it ended", async () => {
    seed();
    replies = [{ content: "", finish: "length", reasoningTokens: 4000,
      reasoning: `Let me think. ${GOOD}\nWHO | 1 | here | "Decide tonight — no wait"\nHmm, should I add a BOND? Skip.` }];
    await Bun.sleep(3); await stewardTurn("ch");
    expect(kept()).toEqual([]);
    expect(lastRun().problem).toBe("Its model ran out of room while thinking (4000 of 4000 tokens) and wrote no answer.");
    expect(lastRun().answer.startsWith("[thinking, not an answer]")).toBe(true);
    expect(diag()).toMatchObject({ finish: "length", source: "thinking only", room: 4000, thinking: 4000 });
  });

  test("even when its drafts end in a line of the right form", async () => {
    seed();
    replies = [{ content: "", finish: "length", reasoning: `Thinking it over.\n\n${GOOD}` }];
    await Bun.sleep(3); await stewardTurn("ch");
    expect(kept()).toEqual([]);
    expect(lastRun().problem).toContain("ran out of room while thinking");
  });

  test("cut off mid-answer: the whole lines before the cut are read, the half line is not", async () => {
    seed();
    replies = [{ content: `${GOOD}\nEVENT | Yvenna rides | "Yvenna rides on bes`, finish: "length" }];
    await Bun.sleep(3); await stewardTurn("ch");
    expect(kept().map((e) => e.title)).toEqual(["Arys urges a decision"]);
    expect(diag()).toMatchObject({ finish: "length", source: "answer" });
  });
});

describe("a reading that finished with its answer in its thinking", () => {
  test("is read from its final whole lines only — never the drafts above them", async () => {
    seed();
    replies = [{ content: "", finish: "stop",
      reasoning: `Draft: EVENT | Yvenna rides on | "Yvenna rides on beside Arys" — maybe not.\nOK, final:\n\n${GOOD}` }];
    await Bun.sleep(3); await stewardTurn("ch");
    expect(kept().map((e) => e.title)).toEqual(["Arys urges a decision"]);
    expect(lastRun().problem).toBe("");
    expect(diag()).toMatchObject({ finish: "stop", source: "the final lines of its thinking" });
  });

  test("ending in talk to itself, it only thought", async () => {
    seed();
    replies = [{ content: "", finish: "stop", reasoning: `${GOOD}\nShould I add a WHO line?` }];
    await Bun.sleep(3); await stewardTurn("ch");
    expect(kept()).toEqual([]);
    expect(lastRun().problem).toBe("Its model only thought, and wrote no answer.");
  });

  test("and with no finish reason given, it is not trusted", async () => {
    seed();
    replies = [{ content: "", reasoning: GOOD }];
    await Bun.sleep(3); await stewardTurn("ch");
    expect(kept()).toEqual([]);
    expect(diag().finish).toBe("not given");
  });
});

describe("nothing to record is not a failure; failures say which kind", () => {
  test("NONE is a reading with nothing new", async () => {
    seed();
    replies = [{ content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await stewardTurn("ch");
    expect(lastRun().problem).toBe("");
  });
  test("lines that all fail the checks are said to have failed them — the evidence rule unchanged", async () => {
    seed();
    replies = [{ content: 'EVENT | a feast | "words that are nowhere in the story at all"', finish: "stop" }];
    await Bun.sleep(3); await stewardTurn("ch");
    expect(kept()).toEqual([]);
    expect(lastRun().problem).toBe("Every line failed the checks (1 set aside; the reasons are in the log).");
  });
});

describe("the room it is given", () => {
  test("more only for a model listed as always thinking; the author's setting wins; the usual otherwise", async () => {
    expect(thinkingRoom("nanogpt", "z-ai/glm-5.3-flash")).toBe(8192);
    expect(thinkingRoom("openrouter", "z-ai/glm-5.3-flash")).toBeNull();
    expect(thinkingRoom("nanogpt", "deepseek/deepseek-v3")).toBeNull();
    seed({ provider: "nanogpt", model: "z-ai/glm-5.3-flash", model_nanogpt: "z-ai/glm-5.3-flash" });
    await Bun.sleep(3); await stewardTurn("ch");
    expect(sent.at(-1).max_tokens).toBe(8192);
    seed();
    await Bun.sleep(3); await stewardTurn("ch");
    expect(sent.at(-1).max_tokens).toBe(4000);
    seed({ steward_max_tokens: "6000" });
    await Bun.sleep(3); await stewardTurn("ch");
    expect(sent.at(-1).max_tokens).toBe(6000);
  });
});

describe("failures in a row", () => {
  test("wait longer each time, then set the stretch aside rather than paying for it again and again", async () => {
    seed();
    const fail = { content: "", finish: "length", reasoning: "thinking…" };
    replies = [fail, fail, fail, fail, fail];
    await Bun.sleep(3); await stewardTurn("ch");                       // 1st failure
    expect(sent).toHaveLength(1);
    say("user", "*She waits.*");
    await Bun.sleep(3); await stewardTurn("ch");                       // 1 new message, every 1: retried — 2nd failure
    expect(sent).toHaveLength(2);
    say("assistant", "*Arys waits.*");
    await Bun.sleep(3); await stewardTurn("ch");                       // now it waits 2
    expect(sent).toHaveLength(2);
    say("user", "*She waits more.*");
    await Bun.sleep(3); await stewardTurn("ch");                       // 3rd failure
    expect(sent).toHaveLength(3);
    for (let i = 0; i < 4; i++) { say(i % 2 ? "user" : "assistant", `*Time passes.* (${i})`); await Bun.sleep(3); await stewardTurn("ch"); }
    // Never a 4th paid try at the failed stretch: it was set aside, and said so.
    expect(runs().some((r) => r.problem.startsWith("Set aside after 3 failed readings in a row"))).toBe(true);
    const after = sent.length;
    // The next good reading reads only what came after the stretch set aside.
    replies = [{ content: "NONE", finish: "stop" }];
    say("assistant", "*A new day.*");
    await Bun.sleep(3); await stewardTurn("ch");
    expect(sent.length).toBeGreaterThanOrEqual(after);
    expect(JSON.stringify(sent.at(-1).messages)).not.toContain("Decide tonight, not at the gate");
  });
});

test("completedAnswer: only whole final lines", () => {
  expect(completedAnswer(`drafts\n\n${GOOD}\nNONE`)).toBe(`${GOOD}\nNONE`);
  expect(completedAnswer(`${GOOD}\nHmm, should I?`)).toBe("");
  expect(completedAnswer(`${GOOD}\nWHO | 1 | here | "x" — no wait`)).toBe("");
});

test("a stretch set aside stays counted after later readings succeed, and Read now reads it — no silent gap", async () => {
  seed();
  const fail = { content: "", finish: "length", reasoning: "thinking…" };
  replies = [fail, fail, fail];
  await Bun.sleep(3); await stewardTurn("ch");
  say("user", "*She waits.*"); await Bun.sleep(3); await stewardTurn("ch");
  say("assistant", "*Arys waits.*"); say("user", "*She waits more.*"); await Bun.sleep(3); await stewardTurn("ch");
  say("assistant", "*Time passes.*"); await Bun.sleep(3); await stewardTurn("ch");   // set aside
  const aside = runs().find((r) => r.problem.startsWith("Set aside"));
  expect(aside.problem).toContain('5 messages not yet read ("Read now" reads them)');
  // Later passages read fine, more than once.
  replies = [{ content: "NONE", finish: "stop" }, { content: "NONE", finish: "stop" }];
  for (let i = 0; i < 2; i++) { say(i ? "user" : "assistant", `*A new day.* (${i})`); await Bun.sleep(3); await stewardTurn("ch"); }
  expect(lastRun().problem).toBe("");
  // Still identifiable: the panel's health counts it after those successes.
  const state = await (await app.fetch(new Request("http://home.test/api/chats/ch/chronicle"), HOME)).json() as any;
  expect(state.steward.aside).toBe(5);
  // Recoverable: Read now reads exactly that stretch, and what it finds is kept.
  replies = [{ content: GOOD, finish: "stop" }];
  const before = sent.length;
  const r = await readNow();
  expect(sent.length).toBe(before + 1);
  expect(JSON.stringify(sent.at(-1).messages)).toContain("Decide tonight, not at the gate");
  expect(r.read).toMatchObject({ kept: 1, left: 0 });
  expect(kept().map((e) => e.title)).toEqual(["Arys urges a decision"]);
  expect(JSON.parse((db.query("SELECT diagnostics FROM steward_runs WHERE id = ?").get(aside.id) as any).diagnostics).recovered).toBeGreaterThan(0);
  // Read, it is no longer counted, and is not read again.
  expect((await readNow()).note).toBe("Nothing new since it last read.");
});

test("Read now failing on a set-aside stretch keeps it outstanding", async () => {
  seed();
  const fail = { content: "", finish: "length", reasoning: "thinking…" };
  replies = [fail, fail, fail];
  await Bun.sleep(3); await stewardTurn("ch");
  say("user", "*a*"); await Bun.sleep(3); await stewardTurn("ch");
  say("assistant", "*b*"); say("user", "*c*"); await Bun.sleep(3); await stewardTurn("ch");
  say("assistant", "*d*"); await Bun.sleep(3); await stewardTurn("ch");
  replies = [fail];
  const r = await readNow();
  expect(r.read.problem).toContain("ran out of room");
  const aside = runs().find((x) => x.problem.startsWith("Set aside"));
  expect(JSON.parse(aside.diagnostics).recovered).toBeUndefined();
});

describe("more room, once earned (I-W25, adaptive)", () => {
  // The author's configuration: NanoGPT, "z-ai/glm-latest" (an alias for GLM 5.4 Thinking) — not on THINKING_ROOM.
  const LATEST = { provider: "nanogpt", model: "z-ai/glm-latest", model_nanogpt: "z-ai/glm-latest" };
  const thinkOut = (n: number) => ({ content: "", finish: "length", reasoning: "Let me think…", reasoningTokens: n });

  test("why 8192 did not apply: glm-latest is not on the list, so its first reading had the usual 4000", async () => {
    expect(thinkingRoom("nanogpt", "z-ai/glm-latest")).toBeNull();
    seed(LATEST);
    replies = [thinkOut(4000)];
    await Bun.sleep(3); await stewardTurn("ch");
    expect(sent.at(-1).model).toBe("z-ai/glm-latest");
    expect(sent.at(-1).max_tokens).toBe(4000);
    expect(lastRun().problem).toBe("Its model ran out of room while thinking (4000 of 4000 tokens) and wrote no answer.");
  });

  test("after running out while thinking, the next try has twice the room, then no more than 8192; an answer keeps it", async () => {
    seed(LATEST);
    replies = [thinkOut(4000), thinkOut(8000), { content: "NONE", finish: "stop" }, { content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await stewardTurn("ch");
    say("user", "*a*"); await Bun.sleep(3); await stewardTurn("ch");
    expect(sent.map((b) => b.max_tokens)).toEqual([4000, 8000]);
    for (const t of ["*b*", "*c*"]) { say("assistant", t); await Bun.sleep(3); await stewardTurn("ch"); }
    expect(sent.map((b) => b.max_tokens)).toEqual([4000, 8000, 8192]);   // third try, capped — and still within the three
    say("user", "*d*"); await Bun.sleep(3); await stewardTurn("ch");
    expect(sent.at(-1).max_tokens).toBe(8192);                           // it answered on 8192: that room is kept
  });

  test("never for a failure that was not running out while thinking", async () => {
    seed(LATEST);
    replies = [{ content: 'EVENT | a feast | "nowhere in the story"', finish: "stop" }, { content: "", finish: "stop", reasoning: "Should I?" },
      { content: `${GOOD}\nEVENT | x | "cut`, finish: "length" }, { content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await stewardTurn("ch");                         // every line failed the checks
    say("user", "*a*"); await Bun.sleep(3); await stewardTurn("ch");     // only thought, finished
    for (const t of ["*b*", "*c*"]) { say("assistant", t); await Bun.sleep(3); await stewardTurn("ch"); }
    expect(sent.length).toBe(3);
    expect(sent.map((b) => b.max_tokens)).toEqual([4000, 4000, 4000]);
    expect(diag()).toMatchObject({ finish: "length", source: "answer" });   // cut mid-answer: not thinking-out either
    say("user", "*d*"); await Bun.sleep(3); await stewardTurn("ch");
    expect(sent.at(-1).max_tokens).toBe(4000);                              // it answered (a line kept): the usual room
  });

  test("Read now earns it within the same press-to-press sequence, and the author's setting still wins", async () => {
    seed(LATEST);
    replies = [thinkOut(4000), { content: GOOD, finish: "stop" }];
    await Bun.sleep(3); await readNow();
    await Bun.sleep(3); const r = await readNow();
    expect(sent.map((b) => b.max_tokens)).toEqual([4000, 8000]);
    expect(r.read.kept).toBe(1);
    setSettings({ steward_room_learned: "" });
    expect(JSON.parse(lastRun().diagnostics).room).toBe(8000);
    seed({ ...LATEST, steward_max_tokens: "3000" });
    replies = [thinkOut(3000), { content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await readNow(); await Bun.sleep(3); await readNow();
    expect(sent.slice(-2).map((b) => b.max_tokens)).toEqual([3000, 3000]);
  });

  test("the Context size still bounds it", async () => {
    seed({ ...LATEST, context_tokens: "9000" });
    replies = [thinkOut(4000), { content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await readNow(); await Bun.sleep(3); await readNow();
    expect(sent.at(-1).max_tokens).toBeLessThan(8000);
  });
});

describe("the room learned, per provider and model (I-W25, author's ruling)", () => {
  const LATEST = { provider: "nanogpt", model: "z-ai/glm-latest", model_nanogpt: "z-ai/glm-latest" };
  const thinkOut = (n: number) => ({ content: "", finish: "length", reasoning: "Let me think…", reasoningTokens: n });
  const learned = () => JSON.parse(String((db.query("SELECT value FROM settings WHERE key = 'steward_room_learned'").get() as any)?.value || "{}"));
  async function earn(more: Record<string, string> = {}) {
    seed({ ...LATEST, ...more });
    replies = [thinkOut(4000), { content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await readNow(); await Bun.sleep(3); await readNow();
  }

  test("kept after an escalated reading succeeds; a new chat with the same provider and model starts there", async () => {
    await earn();
    expect(learned()).toEqual({ "nanogpt|z-ai/glm-latest": 8000 });
    // A new chat (its own run log empty) — as after a restart: the settings are the store.
    db.query("DELETE FROM steward_runs").run();
    replies = [{ content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await readNow();
    expect(sent.at(-1).max_tokens).toBe(8000);
  });

  test("not carried to another model or another provider", async () => {
    await earn();
    setSettings({ model: "z-ai/glm-5.4", model_nanogpt: "z-ai/glm-5.4" });
    say("user", "*x*"); replies = [{ content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await readNow();
    expect(sent.at(-1).max_tokens).toBe(4000);
    setSettings({ provider: "openrouter", model: "z-ai/glm-latest" });
    say("user", "*y*"); replies = [{ content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await readNow();
    expect(sent.at(-1)).toMatchObject({ model: "z-ai/glm-latest", max_tokens: 4000 });
    // and the last chat's thinking-out on another provider does not escalate this one
    expect(learned()).toEqual({ "nanogpt|z-ai/glm-latest": 8000 });
  });

  test("never learned from a failure, from the usual room, or from the author's own setting; never above 8192", async () => {
    seed(LATEST);
    replies = [thinkOut(4000), { content: 'EVENT | a feast | "nowhere in the story"', finish: "stop" }, { content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await readNow(); await Bun.sleep(3); await readNow();   // escalated, but failed the checks
    expect(learned()).toEqual({});
    say("user", "*z*"); await Bun.sleep(3); await readNow();                   // usual room, succeeded
    expect(learned()).toEqual({});
    await earn({ steward_max_tokens: "6000" });
    expect(learned()).toEqual({});
    setSettings({ steward_room_learned: JSON.stringify({ "nanogpt|z-ai/glm-latest": 50000 }), steward_max_tokens: "" });
    say("user", "*w*"); replies = [{ content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await readNow();
    expect(sent.at(-1).max_tokens).toBe(8192);
  });

  test("the author's setting still wins over what was learned, and the Context size still bounds it", async () => {
    await earn();
    setSettings({ steward_max_tokens: "3000" });
    say("user", "*v*"); replies = [{ content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await readNow();
    expect(sent.at(-1).max_tokens).toBe(3000);
    setSettings({ steward_max_tokens: "", context_tokens: "9000" });
    say("user", "*u*"); replies = [{ content: "NONE", finish: "stop" }];
    await Bun.sleep(3); await readNow();
    expect(sent.at(-1).max_tokens).toBeLessThan(8000);
  });
});
