/**
 * What the chat list shows of the last message (I-D9), and what background readers take as story (I-D12).
 *   bun test src/previews.test.ts
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { storyOnly } from "./steward";

const APP = readFileSync(join(import.meta.dir, "..", "public", "app.js"), "utf8");
function lift(name: string): string {
  const start = APP.indexOf(`function ${name}(`);
  return APP.slice(start, APP.indexOf("\n}\n", start) + 3);
}
const previewText = new Function(`${lift("previewText")}; return previewText;`)() as (s: string) => string;

describe("chat list previews (I-D9)", () => {
  test("marks are gone; a roll keeps its total", () => {
    expect(previewText("[[scene: the mill at night]] Marla looks up. [[npc: Marla, the ferrywoman]]")).toBe("Marla looks up.");
    expect(previewText("You swing. [[2d6+3: 4, 5 + 3 = 12]] It lands.")).toBe("You swing. 12 It lands.");
    expect(previewText("[[1d20: 18]]")).toBe("18");
  });
  test("sheets and thinking go with their contents; tags go", () => {
    expect(previewText("<think>plan</think><p>She *left*.</p><status>HP 3</status>")).toBe("She left.");
  });
  test("a message that was only marks reads as nothing", () => expect(previewText("[[fight over]]")).toBe(""));
});

describe("storyOnly drops hidden blocks with their contents (I-D12)", () => {
  test("status, tracker and thinking", () => {
    expect(storyOnly("She left.<status>Arys: wounded</status>")).toBe("She left.");
    expect(storyOnly("<tracker>Day 3</tracker>Rain.<thinking>should he die?</thinking>")).toBe("Rain.");
  });
});
