/**
 * Whispers & Rumours, in code: found, told, garbled, refused, faded — and the
 * truth under it never touched.
 *
 *   bun test src/whispers.test.ts
 */

import { describe, expect, test } from "bun:test";

import { gossipDay, mannerOf, listenerWeight, told, willSpread, type GossipInput, type Knowing } from "./whispers";

/** Dice that come up in the order given, then stay on the last. */
const dice = (...rolls: number[]) => { let i = 0; return () => rolls[Math.min(i++, rolls.length - 1)]; };
const base: GossipInput = {
  level: "court", distortion: 15, misinformation: false, decayDays: 10, day: 5, knowings: [], traces: [],
  people: ["Cersei Lannister", "Tyrion Lannister", "Olenna Tyrell", "Yvenna Hightower"], player: "Yvenna Hightower", rng: dice(0),
};
const SEEN: Knowing = { holder: "a kitchen maid", version: "a woman in a hooded cloak left the study late", of: "h1", source: "saw", from: "",
  distortion: 0, blames: "", spreads: true, day: 4, by: ["Cersei Lannister"] };

describe("a trace, lying there", () => {
  const PIN = { id: "h1", text: "a Lannister cloak-pin under the maester's table", by: ["Cersei Lannister"], day: 4 };

  test("can lie unfound: no one comes across it today", () => {
    expect(gossipDay({ ...base, traces: [PIN], rng: dice(0.99) })).toEqual([]);
  });

  test("found by someone — never by the one who left it, never by the player's character", () => {
    for (let i = 0; i < 40; i++) {
      const r = gossipDay({ ...base, traces: [PIN], rng: dice(0, 0.6, i / 40, 0.9) });
      expect(r).toHaveLength(1);
      expect(r[0]).toMatchObject({ source: "found", version: PIN.text, of: "h1", distortion: 0 });
      expect(["Cersei Lannister", "Yvenna Hightower"]).not.toContain(r[0].holder);
    }
  });

  test("once someone has found it, it is not found again", () => {
    expect(gossipDay({ ...base, traces: [PIN], knowings: [{ ...SEEN, spreads: false }], rng: dice(0) })).toEqual([]);
  });
});

describe("told on", () => {
  test("a step further from the truth: from whom, more garbled, the same thing underneath", () => {
    const r = gossipDay({ ...base, knowings: [SEEN], rng: dice(0, 0.5, 0.5, 0.9) });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ source: "told", from: "a kitchen maid", of: "h1", version: SEEN.version });
    expect(r[0].distortion).toBeGreaterThanOrEqual(15);
    expect(r[0].holder).not.toBe("Yvenna Hightower");
  });

  test("those who refuse keep it; those who did it never tell it on — though they can hear it", () => {
    expect(gossipDay({ ...base, knowings: [{ ...SEEN, spreads: false }], rng: dice(0) })).toEqual([]);
    expect(gossipDay({ ...base, knowings: [{ ...SEEN, holder: "Cersei Lannister" }], rng: dice(0) })).toEqual([]);
    // Cersei hearing that someone saw a cloaked woman: she learns someone is asking questions — and will not pass it on.
    const toHer = gossipDay({ ...base, people: ["Cersei Lannister"], knowings: [SEEN], rng: dice(0, 0, 0, 0) });
    expect(toHer[0]).toMatchObject({ holder: "Cersei Lannister", spreads: false });
    expect(told(toHer[0], "self")).toContain("about something they did themselves");
  });

  test("misinformation offers whom it could be laid at — never the one who did it, never the player's character; no die picks one (D-0043)", () => {
    for (let i = 0; i < 30; i++) {
      const r = gossipDay({ ...base, misinformation: true, knowings: [SEEN], rng: dice(0, 0.1, 0.5, 0, i / 30, 0.9) });
      expect(r[0].blames).toBe("");
      expect(r[0].suspects?.length).toBeGreaterThan(0);
      for (const p of r[0].suspects!) expect(["Cersei Lannister", "Yvenna Hightower", r[0].holder]).not.toContain(p);
    }
    const plain = gossipDay({ ...base, misinformation: false, knowings: [SEEN], rng: dice(0, 0.1, 0.5, 0, 0, 0.9) })[0];
    expect(plain.blames).toBe("");
    expect(plain.suspects).toBeUndefined();
  });

  test("an unnamed teller has a manner of their own, the same each day; not every servant embellishes (D-0043)", () => {
    expect(mannerOf("a washerwoman", "the inn")).toBe(mannerOf("a washerwoman", "the inn"));
    const all = new Set(["a washerwoman", "a stable boy", "a maid", "a page", "a servant", "a cook", "a guard", "a groom"].flatMap((r) => ["the inn", "the Red Keep"].map((at) => mannerOf(r, at))));
    expect(all.size).toBeGreaterThan(3);
  });

  test("a guess is said to be a guess; only the narrator is told a lie is one (D-0043)", () => {
    const k = { ...SEEN, source: "told" as const, from: "a maid", holder: "a page", telling: "guessed" as const };
    expect(told(k, "self")).toContain("a maid's own conclusion, not something seen");
    const lie = { ...k, telling: "invented" as const };
    expect(told(lie, "narrator")).toContain("twisted on purpose by a maid");
    expect(told(lie, "self")).not.toContain("twisted");
  });

  test("a rumour fades: past its days it stops going around", () => {
    expect(gossipDay({ ...base, day: 30, knowings: [SEEN], rng: dice(0) })).toEqual([]);
  });

  test("off is off; and no more in a day than the level allows", () => {
    expect(gossipDay({ ...base, level: "off", knowings: [SEEN], rng: dice(0) })).toEqual([]);
    const many = Array.from({ length: 10 }, (_, i) => ({ ...SEEN, of: `h${i}`, holder: `a guard ${i}` }));
    expect(gossipDay({ ...base, level: "natural", knowings: many, rng: dice(0) }).length).toBe(3);
  });

  test("described as someone's version, never as what happened", () => {
    expect(told({ ...SEEN, source: "told", from: "a kitchen maid", distortion: 60, blames: "Olenna Tyrell", holder: "Tyrion Lannister" }, "narrator"))
      .toBe("Tyrion Lannister heard from a kitchen maid: “a woman in a hooded cloak left the study late” — much garbled in the telling, and may be badly wrong, and believes Olenna Tyrell was behind it");
  });
});

describe("social: gossip runs along the story's own ties", () => {
  const bonds: Record<string, number> = {
    "a kitchen maid\u0000Tyrion Lannister": 50,
    "Tyrion Lannister\u0000Olenna Tyrell": 90, "Tyrion Lannister\u0000Cersei Lannister": 10,
    "Jaime Lannister\u0000Cersei Lannister": 95, "Olenna Tyrell\u0000Cersei Lannister": 20,
  };
  const closeness = (f: string, t: string) => bonds[`${f}\u0000${t}`] ?? 50;
  const together = (a: string, b: string) => [a, b].every((x) => ["Olenna Tyrell", "Margaery Tyrell"].includes(x));

  test("a friend before a stranger, a faction before outsiders, nobody they loathe, servants among servants", () => {
    const w = (h: string, t: string) => listenerWeight(h, t, { closeness, together });
    expect(w("Tyrion Lannister", "Olenna Tyrell")).toBeGreaterThan(w("Tyrion Lannister", "Margaery Tyrell"));
    expect(w("Olenna Tyrell", "Margaery Tyrell")).toBeGreaterThan(w("Olenna Tyrell", "Tyrion Lannister"));
    expect(w("Tyrion Lannister", "Cersei Lannister")).toBeLessThan(0.5);
    expect(w("a maid", "a guard")).toBeGreaterThan(w("a maid", "Tyrion Lannister"));
  });

  test("over many days, Tyrion tells Olenna far more often than anyone else", () => {
    let seed = 7;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const heard: Record<string, number> = {};
    const tyrion: Knowing = { ...SEEN, holder: "Tyrion Lannister", source: "told", from: "a kitchen maid" };
    for (let i = 0; i < 400; i++) {
      const r = gossipDay({ ...base, people: ["Cersei Lannister", "Olenna Tyrell", "Margaery Tyrell", "Varys"], knowings: [tyrion], rng, closeness, together });
      for (const k of r) heard[k.holder] = (heard[k.holder] ?? 0) + 1;
    }
    const others = Object.entries(heard).filter(([h]) => h !== "Olenna Tyrell").map(([, n]) => n);
    expect(heard["Olenna Tyrell"]).toBeGreaterThan(Math.max(...others) * 2);
    expect(heard["Cersei Lannister"] ?? 0).toBeLessThan(heard["Olenna Tyrell"] / 5);
  });

  test("devoted to whoever did it: tells no one but them — a warning, not gossip", () => {
    const jaime: Knowing = { ...SEEN, holder: "Jaime Lannister", source: "told", from: "a guard" };
    for (let i = 0; i < 20; i++) {
      const r = gossipDay({ ...base, people: ["Cersei Lannister", "Olenna Tyrell", "Tyrion Lannister"], knowings: [jaime], rng: dice(0, i / 20, 0.5), closeness });
      expect(r.map((k) => k.holder)).toEqual(["Cersei Lannister"]);
    }
    // And once she knows, there is no one left he would tell.
    const known = { ...SEEN, holder: "Cersei Lannister", source: "told" as const, from: "Jaime Lannister", spreads: false };
    expect(gossipDay({ ...base, knowings: [jaime, known], rng: dice(0), closeness })).toEqual([]);
  });

  test("devoted to whom it is about, not only to who did it: shields them too (I-W16)", () => {
    // Jaime (95 toward Cersei) knows something Tyrion did that touches her. Only the doer counted: he gossips freely.
    const aboutHer: Knowing = { ...SEEN, holder: "Jaime Lannister", source: "told", from: "a guard", by: ["Tyrion Lannister"], version: "Tyrion mocked Cersei at table" };
    const people = ["Olenna Tyrell", "Varys", "Cersei Lannister"];
    const about = (k: Knowing) => (k.version.includes("Cersei") ? ["Cersei Lannister"] : []);
    for (let i = 0; i < 20; i++) {
      const r = gossipDay({ ...base, people, knowings: [aboutHer], rng: dice(0, i / 20, 0.5), closeness, about });
      expect(r.map((k) => k.holder)).toEqual(["Cersei Lannister"]);
    }
    // Not given whom it touches, as before: only the doer counts, and anyone may hear it.
    const heard = new Set<string>();
    for (let i = 0; i < 20; i++) for (const k of gossipDay({ ...base, people, knowings: [aboutHer], rng: dice(0, i / 20, 0.5), closeness })) heard.add(k.holder);
    expect(heard.size).toBeGreaterThan(1);
    // About the player's character, whom nobody tells: someone devoted to her keeps it to themselves.
    const aboutYvenna = { ...aboutHer, version: "Tyrion mocked Yvenna at table" };
    const devoted = (f: string, t: string) => (f === "Jaime Lannister" && t === "Yvenna Hightower" ? 90 : 50);
    expect(gossipDay({ ...base, people, knowings: [aboutYvenna], rng: dice(0), closeness: devoted, about: () => ["Yvenna Hightower"] })).toEqual([]);
  });

  test("a telling knows whose words it was handed, for the wording only (I-W16)", () => {
    const heardIt: Knowing = { ...SEEN, holder: "a washerwoman", source: "told", from: "Ser Arys Oakheart", version: "I stood at her door all night" };
    const [k] = gossipDay({ ...base, people: ["Olenna Tyrell"], knowings: [heardIt], rng: dice(0) });
    expect(k).toMatchObject({ from: "a washerwoman", via: "Ser Arys Oakheart", version: "I stood at her door all night" });
    // Someone who saw it themselves was told by nobody.
    const [w] = gossipDay({ ...base, people: ["Olenna Tyrell"], knowings: [{ ...SEEN, holder: "a guard" }], rng: dice(0) });
    expect(w.via).toBeUndefined();
  });

  test("someone who cannot stand whoever did it is glad to pass it on", () => {
    // Olenna loathes Cersei: a roll that would make a neutral witness keep quiet does not stop her.
    expect(willSpread("Varys", ["Cersei Lannister"], "court", { rng: () => 0.1, closeness })).toBe(false);
    expect(willSpread("Olenna Tyrell", ["Cersei Lannister"], "court", { rng: () => 0.1, closeness })).toBe(true);
    expect(willSpread("Jaime Lannister", ["Cersei Lannister"], "court", { rng: () => 0.99, closeness })).toBe(true);
    expect(willSpread("Olenna Tyrell", ["Cersei Lannister"], "off", { rng: () => 0.99, closeness })).toBe(false);
  });
});

describe("gossip goes along the story's ties", () => {
  test("nobody tells a stranger: no bond, no scene shared, no faction — no listener", async () => {
    const { listenerWeight } = await import("./whispers");
    const acquainted = (a: string, b: string) => [a, b].sort().join("|") === "Cersei Lannister|Jaime Lannister";
    expect(listenerWeight("Cersei Lannister", "Jaime Lannister", { acquainted })).toBeGreaterThan(0);
    expect(listenerWeight("Cersei Lannister", "Olenna Tyrell", { acquainted })).toBe(0);
    expect(listenerWeight("Cersei Lannister", "Olenna Tyrell", { acquainted, together: () => true })).toBeGreaterThan(0);
    expect(listenerWeight("a maid", "a guard", { acquainted })).toBe(4);
    expect(listenerWeight("a maid", "Olenna Tyrell", { acquainted })).toBeLessThan(1);
  });
});

describe("gossip stays where people are", () => {
  const where: Record<string, string> = { "Tywin Lannister": "the Red Keep, King's Landing", "Meryn Trant": "the Red Keep, King's Landing",
    "Arys Oakheart": "Wrenhollow", "Emeric Hightower": "the Eyrie, the Vale" };
  const samePlace = (a: string, b: string) => a.split(",")[0] === b.split(",")[0];
  const placed = { where: (w: string) => where[w] ?? "", samePlace };
  const acquainted = () => true;

  test("nobody whispers to someone in another part of the realm — only writes, to someone dear to them", () => {
    const k: Knowing = { ...SEEN, holder: "Tywin Lannister", source: "told", from: "a guard", at: undefined };
    for (let i = 0; i < 30; i++) {
      const r = gossipDay({ ...base, people: ["Arys Oakheart", "Emeric Hightower", "Meryn Trant"], knowings: [k], rng: dice(0, i / 30, 0.5), acquainted, ...placed });
      for (const n of r) expect(["Arys Oakheart", "Emeric Hightower"]).not.toContain(n.holder);
    }
    expect(listenerWeight("Tywin Lannister", "Arys Oakheart", { acquainted }, true)).toBe(0);
    expect(listenerWeight("Tywin Lannister", "Arys Oakheart", { acquainted, closeness: () => 80 }, true)).toBeGreaterThan(0);
    expect(listenerWeight("a servant", "Arys Oakheart", { acquainted, closeness: () => 80 }, true)).toBe(0);
  });

  test("a servant is a servant somewhere: the Red Keep's do not tell the Eyrie's, nor Ser Emeric", () => {
    const k: Knowing = { ...SEEN, holder: "a servant", source: "told", from: "Meryn Trant", at: "the Red Keep, King's Landing" };
    for (let i = 0; i < 30; i++) {
      const r = gossipDay({ ...base, people: ["Emeric Hightower"], knowings: [k], rng: dice(0, i / 30, 0.5), acquainted, ...placed });
      for (const n of r) {
        expect(n.holder).not.toBe("Emeric Hightower");
        expect(n.at).toBe("the Red Keep, King's Landing");
      }
    }
  });

  test("a trace is found where it was left", () => {
    const trace = { id: "pin", text: "a pin under the table", by: ["Meryn Trant"], day: 1, at: "the Red Keep, King's Landing" };
    for (let i = 0; i < 30; i++) {
      const r = gossipDay({ ...base, level: "chaotic", people: ["Emeric Hightower", "Arys Oakheart"], knowings: [], traces: [trace], rng: dice(0, i / 30, i / 30), ...placed });
      for (const n of r) { expect(["Emeric Hightower", "Arys Oakheart"]).not.toContain(n.holder); expect(n.at).toBe(trace.at); }
    }
  });
});

describe("gossip goes only to someone they would tell", () => {
  const confides = (a: string, b: string) => a === "Jaime Lannister" && b === "Brienne of Tarth";
  const acquainted = () => true;

  test("standing in the same hall is no reason: Arys does not pass Tywin the kitchen talk", () => {
    expect(listenerWeight("Arys Oakheart", "Tywin Lannister", { acquainted, confides })).toBe(0);
    expect(listenerWeight("Jaime Lannister", "Brienne of Tarth", { acquainted, confides })).toBeGreaterThan(0);
    // Their own blood, their own side.
    expect(listenerWeight("Jaime Lannister", "Tywin Lannister", { acquainted, confides })).toBeGreaterThan(0);
    expect(listenerWeight("Arys Oakheart", "Meryn Trant", { acquainted, confides, together: () => true })).toBeGreaterThan(0);
    // Not kin for sharing a bastard's name, and not even kin when they loathe each other.
    expect(listenerWeight("Jon Snow", "Ramsay Snow", { acquainted, confides })).toBe(0);
    expect(listenerWeight("Jaime Lannister", "Tywin Lannister", { acquainted, confides, closeness: () => 20 })).toBe(0);
  });

  test("what nobody would repeat goes nowhere; a scandal goes first", () => {
    const dull: Knowing = { ...SEEN, of: "dull", holder: "a maid" };
    const hot: Knowing = { ...SEEN, of: "hot", holder: "a guard" };
    const juice = (of: string) => (of === "dull" ? 0 : 3);
    for (let i = 0; i < 20; i++) {
      const r = gossipDay({ ...base, level: "natural", knowings: [dull, hot], rng: dice(i / 20, 0.5, 0.5), juice });
      expect(r.every((k) => k.of === "hot")).toBe(true);
    }
    // The scandal is told first, whatever order they were learned in.
    const one = gossipDay({ ...base, level: "natural", knowings: [{ ...SEEN, of: "small", holder: "a maid" }, hot], rng: dice(0), juice: (of) => (of === "small" ? 1 : 3) });
    expect(one[0].of).toBe("hot");
  });
});
