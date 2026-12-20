/**
 * A11: optional Hearth markers. A preset may place Story World (hearthWorld), who is playing (hearthTable) or the
 * planned scene (hearthScene); without them, or with one switched off, each goes after the transcript as always.
 * SillyTavern-shaped presets carry them like any other identifier.
 */
import { beforeEach, describe, expect, test } from "bun:test";
import { db, setSettings, wipe } from "./test-support";
import { MARKERS, DEFAULT_BLOCKS } from "./presets";

const { app } = await import("./index");
const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) => Promise.resolve(app.fetch(new Request(`http://hearth.test${path}`, init), HOME));
const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const ST = (world?: { on: boolean; where: "before" | "after" }) => ({
  temperature: 0.8,
  prompts: [
    { identifier: "main", name: "Main Prompt", system_prompt: true, role: "system", content: "PRESET MAIN." },
    { identifier: "charDescription", name: "Char Description", system_prompt: true, marker: true },
    ...(world ? [{ identifier: "hearthWorld", name: "Hearth: Story World", system_prompt: true, marker: true }] : []),
    { identifier: "chatHistory", name: "Chat History", system_prompt: true, marker: true },
  ],
  prompt_order: [{ character_id: 100001, order: [
    { identifier: "main", enabled: true },
    { identifier: "charDescription", enabled: true },
    ...(world?.where === "before" ? [{ identifier: "hearthWorld", enabled: world.on }] : []),
    { identifier: "chatHistory", enabled: true },
    ...(world?.where === "after" ? [{ identifier: "hearthWorld", enabled: world.on }] : []),
  ] }],
});
async function usePreset(preset: unknown) {
  const fd = new FormData();
  fd.append("files", new File([JSON.stringify(preset)], "probe.json"));
  expect((await ask("/api/import/presets", { method: "POST", body: fd })).status).toBe(200);
  const id = (db.query("SELECT id FROM presets ORDER BY created_at DESC LIMIT 1").get() as any).id;
  await ask(`/api/presets/${id}/activate`, { method: "POST" });
}
beforeEach(() => {
  wipe();
  db.query("INSERT INTO characters (id, name, description, created_at) VALUES ('c1','Arwyn','Lady of Old Oak.',1)").run();
  db.query("INSERT INTO personas (id, name, created_at) VALUES ('p1','Wren',1)").run();
  db.query("INSERT INTO chats (id, character_id, persona_id, title, created_at, updated_at, location) VALUES ('t1','c1','p1','A chat',1,1,'the gate of Bitterbridge')").run();
  db.query("INSERT INTO messages (id, chat_id, role, content, created_at) VALUES ('m0','t1','user','Hello.',10)").run();
  setSettings({ mode: "story", story_world: "1", provider: "openrouter", key_openrouter: "sk-proxy", model: "test/model" });
});
const inspect = async () => (await (await ask("/api/chats/t1/inspect", json({ mode: "reply", content: "" }))).json()) as any;
/** Everything sent before the conversation: the system prompt, or, in a SillyTavern preset's layout (D-0052), the
 * system messages that lead the request. */
const beforeText = (r: any) => {
  const lead: string[] = [String(r.system ?? "")];
  for (const m of r.messages ?? []) { if (m.role !== "system") break; lead.push(m.content); }
  return lead.join("\n\n");
};
const where = (r: any) => {
  const inSystem = beforeText(r).includes("Where the scene is: the gate of Bitterbridge");
  // The inspector's sections say where each part went: "Story World" after the transcript, or "(where the preset put it)".
  const afterTranscript = r.sections.some((x: any) => x.label === "Story World" && String(x.text ?? x.content ?? "").includes("Where the scene is"));
  return { inSystem, afterTranscript };
};

describe("Hearth's markers", () => {
  test("known as markers, and not in the default list", () => {
    for (const m of ["hearthWorld", "hearthTable", "hearthScene"]) expect(MARKERS.has(m)).toBe(true);
    expect(DEFAULT_BLOCKS.some((b) => String(b.marker).startsWith("hearth"))).toBe(false);
  });
  test("without one: after the transcript, as always", async () => {
    await usePreset(ST());
    expect(where(await inspect())).toEqual({ inSystem: false, afterTranscript: true });
  });
  test("placed before the transcript: Story World goes there, once, and not after it", async () => {
    await usePreset(ST({ on: true, where: "before" }));
    const r = await inspect();
    expect(where(r)).toEqual({ inSystem: true, afterTranscript: false });
    const sys = beforeText(r);
    expect(sys.indexOf("Lady of Old Oak.")).toBeLessThan(sys.indexOf("Where the scene is"));
    expect(sys).not.toContain("\u0000");
  });
  test("switched off, or placed after the transcript: the default placement", async () => {
    await usePreset(ST({ on: false, where: "before" }));
    expect(where(await inspect())).toEqual({ inSystem: false, afterTranscript: true });
    await usePreset(ST({ on: true, where: "after" }));
    expect(where(await inspect())).toEqual({ inSystem: false, afterTranscript: true });
  });
  test("an empty part leaves no trace where it was placed", async () => {
    setSettings({ story_world: "0" });
    await usePreset(ST({ on: true, where: "before" }));
    const sys = beforeText(await inspect());
    expect(sys).not.toContain("\u0000");
    expect(sys).not.toMatch(/\n{3,}/);
  });
});
