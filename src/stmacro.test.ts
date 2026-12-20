// Differential regression for the SillyTavern macro engine. Every case in stmacro.fixtures.json was evaluated by a pinned,
// local SillyTavern (see the fixture's `reference`) and its answer recorded; Hearth's engine must give the same text and
// leave the chat's variables as SillyTavern left them. `deviations` are the recorded cases Hearth answers differently on
// purpose or knowingly (malformed nesting); they are pinned too, so a change in either direction is seen.
// Global variables were not recorded by the reference; each case's starting globals are the chain Hearth produced while
// matching the reference's text, so they test consistency, not an independent answer.
import { describe, expect, test } from "bun:test";
import { evaluate, truthy, roll, formatDate, usesMacros, coverage } from "./stmacro";
import fixtures from "./stmacro.fixtures.json";

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const run = (c: any) => {
  const locals = clone(c.before), globals = clone(c.globals ?? {});
  const r = evaluate(c.text, { locals, globals, values: fixtures.values });
  return { text: r.text, locals, warnings: r.warnings };
};

describe("matches the reference SillyTavern", () => {
  test(`${fixtures.match.length} recorded cases`, () => {
    const wrong: string[] = [];
    for (const c of fixtures.match as any[]) {
      const r = run(c);
      if (r.text !== c.out) wrong.push(`${JSON.stringify(c.text)}\n  want ${JSON.stringify(c.out)}\n  got  ${JSON.stringify(r.text)}`);
      else if (JSON.stringify(r.locals) !== JSON.stringify(c.after) && !sameVars(r.locals, c.after))
        wrong.push(`${JSON.stringify(c.text)}\n  vars want ${JSON.stringify(c.after)}\n  got ${JSON.stringify(r.locals)}`);
    }
    expect(wrong.slice(0, 40).join("\n")).toBe("");
  });
  test("known deviations stay as recorded", () => {
    for (const c of fixtures.deviations as any[]) expect(run(c).text).toBe(c.hearth);
  });
});

/** Variables compare by value: key order does not matter. */
function sameVars(a: any, b: any): boolean {
  const norm = (v: any): any => v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, norm(v[k])])) : v;
  return JSON.stringify(norm(a)) === JSON.stringify(norm(b));
}

describe("semantics the reference fixes by rule", () => {
  test("truthiness", () => {
    for (const f of ["", " ", "false", "OFF", "0", "0.0"]) expect(truthy(f)).toBe(false);
    for (const t of ["no", "null", "1", "x"]) expect(truthy(t)).toBe(true);
  });
  test("dice with a fixed generator", () => {
    expect(roll("2d1-1", () => 0)).toBe("1");
    expect(roll("6", () => 0.999)).toBe("6");
    expect(roll("0", Math.random)).toBe("");
  });
  test("date formatting", () => {
    const d = new Date(2026, 11, 20, 14, 5);
    expect(formatDate(d, "MMMM D, YYYY")).toBe("December 20, 2026");
    expect(formatDate(d, "h:mm A")).toBe("2:05 PM");
  });
  test("random and pick use the supplied generator and key", () => {
    const env = { locals: {}, globals: {}, values: {}, rng: () => 0, pickKey: "chat-1" };
    expect(evaluate("{{random::a,b,c}}", env).text).toBe("a");
    const p = evaluate("{{pick::a::b::c}}", env).text;
    expect(evaluate("{{pick::a::b::c}}", env).text).toBe(p);
  });
});

describe("fails clearly instead of leaking", () => {
  test("unknown macros stay as written and are reported", () => {
    const r = evaluate("x{{nosuch::{{user}}}}", { locals: {}, globals: {}, values: { user: "Ann" } });
    expect(r.text).toBe("x{{nosuch::Ann}}");
    expect(r.warnings.some((w) => w.kind === "unknown")).toBe(true);
  });
  test("a switched-off conditional section disappears, instructions and all", () => {
    const tpl = "{{setvar::conflict::off}}{{if {{getvar::conflict}}}}\nWrite @Conflict.\n{{/if}}Rest";
    expect(evaluate(tpl, { locals: {}, globals: {}, values: {} }).text).toBe("Rest");
  });
  test("usesMacros tells plain text from a template", () => {
    expect(usesMacros("Plain {{char}} text")).toBe(false);
    expect(usesMacros("{{if .x}}a{{/if}}")).toBe(true);
    expect(usesMacros("Plain text")).toBe(false);
  });
  test("coverage lists every macro with its class", () => {
    const c = coverage();
    expect(c.find((m) => m.name === "if")?.status).toBe("supported");
    expect(c.find((m) => m.name === "outlet")?.status).toBe("unsupported");
  });
});
