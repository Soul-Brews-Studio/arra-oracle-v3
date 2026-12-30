import { afterAll, describe, expect, test } from "bun:test";
import { runCli, tryParseJson } from "../_run.ts";

// A stand-in server: it records each request's method, path and JSON body, and answers like /api/plugins/indexes.
const seen: Array<{ method: string; path: string; body: unknown }> = [];
const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  async fetch(req) {
    const url = new URL(req.url);
    seen.push({ method: req.method, path: url.pathname, body: req.method === "GET" || req.method === "DELETE" ? undefined : await req.json().catch(() => null) });
    if (req.method === "GET") return Response.json({ override: null, includeDefault: true, indexes: [{ name: "fleet", url: "https://f.example/i.json", source: "file", private: true, from: "network", count: 2 }], warnings: ["[fleet] slow"] });
    if (url.pathname.endsWith("/ghost")) return Response.json({ error: 'no index named "ghost"' }, { status: 404 });
    return Response.json({ ok: true });
  },
});
const env = { ORACLE_API: `http://127.0.0.1:${server.port}` };
afterAll(() => server.stop(true));

describe("arra-cli plugin index", () => {
  test("list prints the indexes and sends warnings to stderr", async () => {
    const result = await runCli(["plugin", "index", "list"], env);
    const data = tryParseJson(result.stdout) as { indexes: Array<{ name: string; private: boolean }> } | null;
    expect(result.code).toBe(0);
    expect(data?.indexes[0]).toMatchObject({ name: "fleet", private: true });
    expect(result.stderr).toContain("[fleet] slow");
    expect(seen.at(-1)).toMatchObject({ method: "GET", path: "/api/plugins/indexes" });
  }, 20_000);

  test("add <name> <url> --token-env VAR posts exactly those three fields", async () => {
    const result = await runCli(["plugin", "index", "add", "fleet", "https://f.example/i.json", "--token-env", "ARRA_PLUGIN_INDEX_TOKEN_FLEET"], env);
    expect(result.code).toBe(0);
    expect(seen.at(-1)).toEqual({ method: "POST", path: "/api/plugins/indexes", body: { name: "fleet", url: "https://f.example/i.json", tokenEnv: "ARRA_PLUGIN_INDEX_TOKEN_FLEET" } });
  }, 20_000);

  test("a --token flag is refused before any request is made", async () => {
    const before = seen.length;
    const result = await runCli(["plugin", "index", "add", "fleet", "https://f.example/i.json", "--token", "ghp_SECRET"], env);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("--token-env");
    expect(result.stderr).not.toContain("ghp_SECRET");
    expect(seen.length).toBe(before);
  }, 20_000);

  test("rm deletes by name; a 404 is an error exit; default on|off puts includeDefault", async () => {
    expect((await runCli(["plugin", "index", "rm", "fleet"], env)).code).toBe(0);
    expect(seen.at(-1)).toMatchObject({ method: "DELETE", path: "/api/plugins/indexes/fleet" });
    const ghost = await runCli(["plugin", "index", "rm", "ghost"], env);
    expect(ghost.code).toBe(1);
    expect(ghost.stderr).toContain("no index named");
    expect((await runCli(["plugin", "index", "default", "off"], env)).code).toBe(0);
    expect(seen.at(-1)).toEqual({ method: "PUT", path: "/api/plugins/indexes/default", body: { include: false } });
  }, 30_000);

  test("no subcommand prints the usage", async () => {
    const result = await runCli(["plugin", "index"], env);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("usage: arra plugin index");
  }, 20_000);
});
