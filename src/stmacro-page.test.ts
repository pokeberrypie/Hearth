/**
 * The page's copy of the macro engine (D-0057, I-W35): public/stmacro.js is src/stmacro.ts built for the browser by
 * scripts/build-stmacro.ts. It must be that build, or the page and the server evaluate a preset's macros differently.
 */
import { expect, test } from "bun:test";
import { buildStMacro } from "../scripts/build-stmacro";

test("public/stmacro.js is the current build of src/stmacro.ts", async () => {
  expect(await Bun.file(new URL("../public/stmacro.js", import.meta.url).pathname).text()).toBe(await buildStMacro());
});

test("the page loads it before app.js", async () => {
  const html = await Bun.file(new URL("../public/index.html", import.meta.url).pathname).text();
  expect(html.indexOf('<script src="/stmacro.js"></script>')).toBeGreaterThan(-1);
  expect(html.indexOf('<script src="/stmacro.js"></script>')).toBeLessThan(html.indexOf('<script src="/app.js"></script>'));
});
