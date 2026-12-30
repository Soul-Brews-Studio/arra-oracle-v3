import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { runCli, tryParseJson } from "../_run.ts";
import { ensureServer, stopServer } from "../_server.ts";

// The server is the one of this repo, started here: the command has one right outcome.
async function run(...args: string[]): Promise<string> {
  const { code, stdout, stderr } = await runCli(["menu", "list", ...args]);
  expect({ code, stderr }).toMatchObject({ code: 0 });
  return stdout;
}

describe("arra-cli menu list", () => {
  beforeAll(async () => { await ensureServer(); }, 30_000);
  afterAll(() => stopServer());

  test("default JSON output returns items array", async () => {
    const data = tryParseJson(await run()) as { api: string; endpoint: string; items: unknown[] };
    expect(typeof data.api).toBe("string");
    expect(data.endpoint).toBe("/api/menu");
    expect(data.items.length).toBeGreaterThan(0);
  }, 15_000);

  test("--custom → hits /api/menu/custom", async () => {
    const data = tryParseJson(await run("--custom")) as { endpoint: string; items: unknown[] };
    expect(data.endpoint).toBe("/api/menu/custom");
    expect(Array.isArray(data.items)).toBe(true);
  }, 15_000);

  test("--yml flag produces non-JSON output", async () => {
    const out = await run("--yml");
    expect(tryParseJson(out)).toBeNull();
    expect(out).toContain("endpoint: /api/menu");
    expect(out).toContain("items:");
  }, 15_000);
});
