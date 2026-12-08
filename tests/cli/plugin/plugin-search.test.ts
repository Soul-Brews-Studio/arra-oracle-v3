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
      plugins: [{ name: "embed-ollama", repo: "acme/arra-embed-ollama", provides: ["embedder"], description: "Embeddings", installed: false, source: "acme/arra-embed-ollama" }],
      count: 1,
      warnings: ["plugin index not refreshed (HTTP 503)"],
      index: { url: "http://index.test/index.json", from: "stale" },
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
    expect(data?.plugins[0]).toMatchObject({ source: "acme/arra-embed-ollama", installed: false });
    expect(seen.at(-1)).toBe("/api/plugins/available?provides=embedder&q=ollama+local");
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
