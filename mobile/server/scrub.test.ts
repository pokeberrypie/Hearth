/**
 * The keys-free backup on the phone's engine.
 *
 * The phone runs sql.js, not bun:sqlite, so the statements that take the keys out of a backup copy (SCRUB_SECRETS in
 * src/backup.ts) are run here on a sql.js database exactly as db.mobile.ts's scrubbedCopy runs them: on a separate
 * database made from an export, then vacuumed, then exported. The library's own database must be untouched.
 */

import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ALTER_TABLES, CREATE_CHAT_MEMBERS, CREATE_KITS, CREATE_SHARES, CREATE_TABLES } from "../../src/schema";
import { SCRUB_SECRETS } from "../../src/backup";

const modules = join(import.meta.dir, "..", "node_modules", "sql.js");
const have = existsSync(modules);
const WASM = join(modules, "dist", "sql-wasm.wasm");

describe.skipIf(!have)("the keys-free backup, in sql.js", () => {
  test("takes out the keys and the live tokens, leaves the library alone, and leaves no trace in the bytes", async () => {
    const SQL = await (await import("sql.js")).default({ locateFile: () => WASM });
    const lib = new SQL.Database();
    lib.run("PRAGMA foreign_keys = ON;");
    for (const s of [CREATE_TABLES, CREATE_CHAT_MEMBERS, CREATE_SHARES, CREATE_KITS]) lib.run(s);
    for (const s of ALTER_TABLES) { try { lib.run(s); } catch {} }
    const t = Date.now();
    lib.run("INSERT INTO settings (key, value) VALUES ('key_openrouter','sk-PHONE-SECRET'), ('host_key','HOST-SECRET'), ('model','kept')");
    lib.run("INSERT INTO characters (id, name, created_at) VALUES ('c','C',?)", [t]);
    lib.run("INSERT INTO chats (id, character_id, title, created_at, updated_at) VALUES ('ch','c','x',?,?)", [t, t]);
    lib.run("INSERT INTO shares (id, chat_id, token, name, open, created_at) VALUES ('s','ch','INVITE-SECRET','T',1,?)", [t]);
    lib.run("INSERT INTO players (id, share_id, token, name, created_at, seen_at) VALUES ('p','s','SEAT-SECRET','Ash',?,?)", [t, t]);

    // As scrubbedCopy does it.
    const copy = new SQL.Database(lib.export());
    for (const s of SCRUB_SECRETS) copy.run(s);
    copy.run("VACUUM");
    const bytes = copy.export();
    copy.close();

    const raw = new TextDecoder("latin1").decode(bytes);
    for (const s of ["sk-PHONE-SECRET", "HOST-SECRET", "INVITE-SECRET", "SEAT-SECRET"]) expect(raw.includes(s)).toBe(false);
    const out = new SQL.Database(bytes);
    expect(out.exec("SELECT key FROM settings ORDER BY key")[0].values.flat()).toEqual(["model"]);
    expect(out.exec("SELECT open FROM shares")[0].values.flat()).toEqual([0]);
    expect(String(out.exec("SELECT token FROM players")[0].values[0][0])).toMatch(/^[0-9a-f]{32}$/);
    out.close();

    expect(lib.exec("SELECT value FROM settings WHERE key = 'key_openrouter'")[0].values[0][0]).toBe("sk-PHONE-SECRET");
    expect(lib.exec("SELECT token FROM shares")[0].values[0][0]).toBe("INVITE-SECRET");
    lib.close();
  });
});
