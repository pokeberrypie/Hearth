/** The identity rules on their own (src/identity.ts, D-0019). bun test src/identity.test.ts */
import { describe, expect, test } from "bun:test";
import { decide, signalsFor, type Candidate, type Story } from "./identity";

const story: Story = { roomNames: ["Ser Arys Oakheart", "Yvenna Hightower"], roomText: "", books: ["reach"], loreText: "" };
const card = (o: Partial<Candidate> = {}): Candidate => ({ id: "c", name: "Cersei Lannister", text: "", books: [], sharedChat: false, ...o });

describe("identity evidence", () => {
  test("a name alone links nothing", () => expect(decide([card()], story, "").id).toBeNull());
  test("a shared earlier chat alone links nothing (R3)", () => expect(decide([card({ sharedChat: true })], story, "").id).toBeNull());
  test("a shared lorebook is decisive", () => expect(decide([card({ books: ["reach"] })], story, "").id).toBe("c"));
  test("two supporting signals link", () => {
    const s = { ...story, loreText: "Cersei Lannister rules from the Red Keep." };
    expect(signalsFor(card({ text: "Mother of Joffrey, rules from the Red Keep in King's Landing." }), s, "rules from the Red Keep")).toEqual(["lore", "description"]);
    expect(decide([card({ text: "rules from the Red Keep" })], s, "rules from the Red Keep").id).toBe("c");
  });
  test("titles and the name itself are not agreeing description", () =>
    expect(signalsFor(card({ text: "Queen Cersei Lannister." }), story, "the queen, Cersei Lannister")).toEqual([]));
  test("the card naming someone in the room is reciprocal; a room card naming the card is a relationship", () => {
    expect(signalsFor(card({ text: "Hates Yvenna Hightower." }), story, "")).toEqual(["reciprocal"]);
    expect(signalsFor(card(), { ...story, roomText: "Sworn to Cersei Lannister." }, "")).toEqual(["relationship"]);
  });
  test("two qualifying cards are a conflict", () => {
    const v = decide([card({ books: ["reach"] }), card({ id: "d", books: ["reach"] })], story, "");
    expect(v).toMatchObject({ id: null, conflict: true });
  });
});
