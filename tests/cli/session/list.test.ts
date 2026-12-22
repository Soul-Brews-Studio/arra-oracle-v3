import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { runCli, tryParseJson } from "../_run.ts";
import { ensureServer, stopServer } from "../_server.ts";

// The server is the one of this repo, started here: the command has one right outcome.
async function run(...args: string[]): Promise<string> {
  const { code, stdout, stderr } = await runCli(["session", "list", ...args]);
  expect({ code, stderr }).toMatchObject({ code: 0 });
  return stdout;
}

describe("arra-cli session list", () => {
  beforeAll(async () => { await ensureServer(); }, 30_000);
  afterAll(() => stopServer());

  test("default JSON output returns a sessions array", async () => {
    const data = tryParseJson(await run()) as { api: string; sessions: unknown[] };
    expect(typeof data.api).toBe("string");
    expect(Array.isArray(data.sessions)).toBe(true);
  }, 15_000);

  test("--yml flag produces non-JSON output", async () => {
    const out = await run("--yml");
    expect(tryParseJson(out)).toBeNull();
    expect(out).toContain("sessions:");
  }, 15_000);
});
