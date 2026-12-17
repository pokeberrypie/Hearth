/**
 * A backup without your keys unless you ask (R11).
 *
 * The default backup is the file people put in a cloud folder or hand to someone, so it must not be able to spend
 * money or open this machine's tables. And the obvious way to build one — blank the keys in a copy — would have been a
 * trap: restoring merges the backup's rows over the library's, so a blank key in the backup would wipe the working key
 * on the device it was restored to. These test that the keys are absent (not blank), absent from the file's bytes
 * (not merely from its rows), that restoring leaves the device's own keys alone, and that the library being backed up
 * is never touched.
 */

import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { unzipSync } from "fflate";

import { db, wipe, setSettings, getSettings, TEST_DIR } from "./test-support";
import { KEY_FIELDS } from "./schema";

const { app } = await import("./index");

const HOME = { incoming: { socket: { remoteAddress: "127.0.0.1" } } };
const ask = (path: string, init: RequestInit = {}) =>
  Promise.resolve(app.fetch(new Request(`http://home.test${path}`, init), HOME));

const SECRET = "sk-or-v1-THIS-MUST-NOT-LEAVE";
const VOICE = "el-THIS-NEITHER";
const HOST = "host-key-THIS-NEITHER";

function seed() {
  wipe();
  const t = Date.now();
  db.query("INSERT INTO characters (id, name, created_at) VALUES ('wren', 'Wren', ?)").run(t);
  db.query("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES ('evening', 'wren', 'By the fire', ?, ?)").run(t, t);
  db.query("INSERT INTO messages (id, chat_id, role, name, content, created_at) VALUES ('m1','evening','user','Ash','Is the kettle on?',?)").run(t);
  db.query("INSERT INTO shares (id, chat_id, token, name, open, created_at) VALUES ('s1','evening','invite-token-SECRET','Table',1,?)").run(t);
  db.query("INSERT INTO players (id, share_id, token, name, created_at, seen_at) VALUES ('p1','s1','seat-token-SECRET','Ash',?,?)").run(t, t);
  setSettings({ key_openrouter: SECRET, key_elevenlabs: VOICE, host_key: HOST, model: "kept-model", custom_base: "https://my.endpoint/v1" });
  writeFileSync(join(TEST_DIR, ".env"), "OTHER_APP_KEY=also-secret");
}

async function backup(query = "") {
  const res = await ask(`/api/backup/export${query}`);
  expect(res.status).toBe(200);
  return { name: res.headers.get("content-disposition") ?? "", files: unzipSync(new Uint8Array(await res.arrayBuffer())) };
}

/** The backup's database, opened from its bytes. */
function open(bytes: Uint8Array) {
  const path = join(tmpdir(), `backup-under-test-${crypto.randomUUID()}.db`);
  writeFileSync(path, bytes);
  return { d: new Database(path, { readonly: true }), done: () => rmSync(path, { force: true }) };
}

const leftovers = () => readdirSync(TEST_DIR).filter((f) => f.startsWith("export-"));

describe("the default backup", () => {
  test("carries no key, no host key and no live seat — and no trace of them in its bytes", async () => {
    seed();
    const { name, files } = await backup();
    expect(name).not.toContain("WITH-KEYS");
    const bytes = files["hearth.db"];
    const raw = new TextDecoder("latin1").decode(bytes);
    for (const s of [SECRET, VOICE, HOST, "invite-token-SECRET", "seat-token-SECRET"]) expect(raw.includes(s)).toBe(false);

    const { d, done } = open(bytes);
    try {
      const keys = (d.query(`SELECT key FROM settings WHERE key IN (${[...KEY_FIELDS, "host_key"].map(() => "?").join(",")})`)
        .all(...KEY_FIELDS, "host_key") as any[]).map((r) => r.key);
      expect(keys).toEqual([]);
      // Everything else is there.
      expect((d.query("SELECT value FROM settings WHERE key = 'model'").get() as any).value).toBe("kept-model");
      expect((d.query("SELECT value FROM settings WHERE key = 'custom_base'").get() as any).value).toBe("https://my.endpoint/v1");
      expect((d.query("SELECT content FROM messages WHERE id = 'm1'").get() as any).content).toBe("Is the kettle on?");
      // The table is closed, and the seat's row kept (the transcript names its player) with a token nobody holds.
      expect((d.query("SELECT open FROM shares WHERE id = 's1'").get() as any).open).toBe(0);
      const seat = d.query("SELECT name, token FROM players WHERE id = 'p1'").get() as any;
      expect(seat.name).toBe("Ash");
      expect(seat.token).toMatch(/^[0-9a-f]{32}$/);
    } finally { d.close(); done(); }
  });

  test("leaves other programs' key files behind", async () => {
    seed();
    const { files } = await backup();
    expect(Object.keys(files)).not.toContain(".env");
  });

  test("does not touch the library it was made from, and leaves no copy lying about", async () => {
    seed();
    await backup();
    expect(getSettings().key_openrouter).toBe(SECRET);
    expect(getSettings().host_key).toBe(HOST);
    expect((db.query("SELECT open, token FROM shares WHERE id = 's1'").get() as any)).toEqual({ open: 1, token: "invite-token-SECRET" });
    expect(leftovers()).toEqual([]);
  });

  test("restored onto a device that has keys, keeps that device's keys", async () => {
    seed();
    const { files } = await backup();
    // The other device: its own keys, nothing else.
    wipe();
    setSettings({ key_openrouter: "sk-the-new-phones-own", key_elevenlabs: "el-the-new-phones-own" });
    const zipFd = new FormData();
    const { zipSync } = await import("fflate");
    zipFd.append("file", new File([zipSync({ "hearth.db": files["hearth.db"] })], "hearth-backup.zip"));
    const res = await ask("/api/import/backup", { method: "POST", body: zipFd });
    const text = await res.text();
    expect(text).toContain("finished");
    expect(getSettings().key_openrouter).toBe("sk-the-new-phones-own");
    expect(getSettings().key_elevenlabs).toBe("el-the-new-phones-own");
    expect(getSettings().model).toBe("kept-model");
    expect(db.query("SELECT id FROM messages WHERE id = 'm1'").get()).toBeTruthy();
  });
});

describe("a backup with credentials, when asked for", () => {
  test("is the whole library, says so in its name, and takes the key files too", async () => {
    seed();
    const { name, files } = await backup("?credentials=1");
    expect(name).toContain("WITH-KEYS");
    expect(Object.keys(files)).toContain(".env");
    const { d, done } = open(files["hearth.db"]);
    try {
      expect((d.query("SELECT value FROM settings WHERE key = 'key_openrouter'").get() as any).value).toBe(SECRET);
      expect((d.query("SELECT value FROM settings WHERE key = 'host_key'").get() as any).value).toBe(HOST);
    } finally { d.close(); done(); }
    rmSync(join(TEST_DIR, ".env"), { force: true });
    expect(existsSync(join(TEST_DIR, ".env"))).toBe(false);
  });
});
