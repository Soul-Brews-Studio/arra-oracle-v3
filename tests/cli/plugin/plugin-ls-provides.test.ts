import { afterAll, describe, expect, test } from "bun:test";
import { runCli, tryParseJson } from "../_run.ts";

// A stand-in server: it answers GET /api/plugins/catalog and records the query it got.
const seen: string[] = [];
const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch(req) {
    const url = new URL(req.url);
    seen.push(url.pathname + url.search);
    const wanted = url.searchParams.get("provides");
    const all = [
      { name: "embed-ollama", tier: "extra", enabled: false, version: "1.0.0", provides: ["embedder"], what: "local embeddings", pageChains: [] },
      { name: "map3d", tier: "core", enabled: true, provides: ["page"], what: "3D map" },
    ];
    return Response.json({ plugins: all.filter((p) => !wanted || p.provides.includes(wanted)) });
  },
});
const env = { ORACLE_API: `http://127.0.0.1:${server.port}` };
afterAll(() => server.stop(true));

describe("arra-cli plugin ls --provides", () => {
  test("asks the catalog for that value and prints the plugins that provide it", async () => {
    const result = await runCli(["plugin", "ls", "--provides", "embedder"], env);
    const data = tryParseJson(result.stdout) as { provides: string; plugins: Array<{ name: string; provides: string[] }> } | null;
    expect(result.code).toBe(0);
    expect(data?.provides).toBe("embedder");
    expect(data?.plugins.map((p) => p.name)).toEqual(["embed-ollama"]);
    expect(seen.at(-1)).toBe("/api/plugins/catalog?provides=embedder");
  }, 20_000);

  test("an unknown value is an empty list, exit 0; --provides=value works too", async () => {
    const result = await runCli(["plugin", "list", "--provides=teleport"], env);
    expect(result.code).toBe(0);
    expect((tryParseJson(result.stdout) as { plugins: unknown[] }).plugins).toEqual([]);
  }, 20_000);

  test("--provides without a value is an error", async () => {
    const result = await runCli(["plugin", "ls", "--provides"], env);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("--provides needs a value");
  }, 20_000);
});
