/**
 * Stopping means stopping. Listening for SIGINT/SIGTERM replaces the runtime's default of ending the process, so a
 * handler that only closed the hosting socket left Hearth running forever: Ctrl+C did nothing, and a test server told
 * to stop went on answering with old code. These run a real process and send it real signals — the bug lives in the
 * runtime's signal handling, where no mock reaches.
 */

import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "hearth-signals-"));

/** A process that hosts (with a listener that records its close), installs the shutdown, and also loads the tunnel. */
function child(closedFile: string) {
  const src = `
    import { writeFileSync } from "node:fs";
    import { provideListener, setHosting, stopOnSignals } from ${JSON.stringify(join(import.meta.dir, "hosting"))};
    await import(${JSON.stringify(join(import.meta.dir, "door"))});
    provideListener((port) => ({ close() { writeFileSync(${JSON.stringify(closedFile)}, "closed"); }, port }));
    setHosting(true, 7871);
    stopOnSignals();
    console.log("ready");
    setInterval(() => {}, 1000);
  `;
  return Bun.spawn(["bun", "-e", src], { stdout: "pipe", stderr: "pipe" });
}

async function ready(p: ReturnType<typeof child>) {
  const reader = p.stdout.getReader();
  let out = "";
  while (!out.includes("ready")) {
    const { value, done } = await reader.read();
    if (done) throw new Error("child ended before it was ready: " + (await new Response(p.stderr).text()));
    out += new TextDecoder().decode(value);
  }
}

async function exitWithin(p: ReturnType<typeof child>, ms: number): Promise<number | null> {
  return await Promise.race([p.exited, Bun.sleep(ms).then(() => null)]);
}

describe("the server stops when told to", () => {
  for (const [sig, code] of [["SIGTERM", 143], ["SIGINT", 130]] as const) {
    test(`${sig} ends the process, and the hosting socket is closed on the way out`, async () => {
      const closed = join(dir, `${sig}.closed`);
      const p = child(closed);
      await ready(p);
      p.kill(sig);
      const exited = await exitWithin(p, 5000);
      if (exited === null) p.kill("SIGKILL");
      expect(exited).toBe(code);
      expect(existsSync(closed) && readFileSync(closed, "utf8")).toBe("closed");
    }, 15000);
  }
});
