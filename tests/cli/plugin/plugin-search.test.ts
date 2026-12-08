import { afterAll, describe, expect, test } from "bun:test";
import { runCli, tryParseJson } from "../_run.ts";

// A stand-in server: it answers GET /api/plugins/available and records the query it got.
const seen: string[] = [];
const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch(req) {
    const url = new URL(req.url);
    seen.push(url.pathname + url.search);
    return Response.json({
      plugins: [{ name: "embed-ollama", repo: "acme/arra-embed-ollama", provides: ["embedder"], description: "Embeddings", installed: false, source: "acme/arra-embed-ollama", index: "fleet" }],
      count: 1,
      warnings: ["plugin index not refreshed (HTTP 503)"],
      index: { url: "http://index.test/index.json", from: "stale" },
      indexes: [{ name: "fleet", url: "http://index.test/index.json", from: "stale", count: 1, private: true }],
    });
  },
});
const env = { ORACLE_API: `http://127.0.0.1:${server.port}` };
afterAll(() => server.stop(true));

describe("arra-cli plugin search", () => {
  test("sends the text and --provides to /api/plugins/available and prints the entries with their source", async () => {
    const result = await runCli(["plugin", "search", "ollama", "local", "--provides", "embedder"], env);
    const data = tryParseJson(result.stdout) as { plugins: Array<{ source: string; installed: boolean }> } | null;
    expect(result.code).toBe(0);
    expect(data?.plugins[0]).toMatchObject({ source: "acme/arra-embed-ollama", installed: false, index: "fleet" });
    expect(seen.at(-1)).toBe("/api/plugins/available?provides=embedder&q=ollama+local");
  }, 20_000);

  test("--index <name> is sent as ?index= and each row shows its index; the indexes list is printed", async () => {
    const result = await runCli(["plugin", "search", "--index", "fleet"], env);
    const data = tryParseJson(result.stdout) as { plugins: Array<{ index: string }>; indexes: Array<{ name: string }> } | null;
    expect(result.code).toBe(0);
    expect(seen.at(-1)).toBe("/api/plugins/available?index=fleet");
    expect(data?.plugins[0]?.index).toBe("fleet");
    expect(data?.indexes[0]?.name).toBe("fleet");
  }, 20_000);

  test("--index without a name is an error", async () => {
    const result = await runCli(["plugin", "search", "--index"], env);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("--index needs an index name");
  }, 20_000);

  test("a warning from the index goes to stderr, not into the JSON", async () => {
    const result = await runCli(["plugin", "search"], env);
    expect(result.code).toBe(0);
    expect(result.stderr).toContain("plugin index not refreshed");
    expect(tryParseJson(result.stdout)).not.toBeNull();
    expect(seen.at(-1)).toBe("/api/plugins/available");
  }, 20_000);

  test("an unknown flag is an error", async () => {
    const result = await runCli(["plugin", "search", "--bogus"], env);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("unknown flag: --bogus");
  }, 20_000);
});
