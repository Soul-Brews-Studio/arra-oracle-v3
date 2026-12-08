import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { runCli, tryParseJson } from "../_run.ts";

type Call = { method: string; path: string; body?: any };

describe("arra-cli vector embedders", () => {
  let root: string;
  let env: Record<string, string>;
  let server: ReturnType<typeof Bun.serve>;
  let calls: Call[];

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "arra-vector-embedders-"));
    calls = [];
    const json = (value: unknown, status = 200) => Response.json(value, { status });
    server = Bun.serve({
      port: 0,
      async fetch(req) {
        const path = new URL(req.url).pathname;
        const body = req.method === "POST" ? await req.json().catch(() => undefined) : undefined;
        calls.push({ method: req.method, path, body });
        if (path === "/api/v1/vector/embedders" && req.method === "GET") return json({ embedders: [{ name: "gpu", endpoint: "http://h:1", enabled: true }], count: 1 });
        if (path === "/api/v1/vector/embedders/register") return json({ success: true, embedder: { ...body, enabled: body.enabled !== false } });
        if (path === "/api/v1/vector/embedders/gpu/test") return json({ success: true, name: "gpu", reachable: true, dimension: 1024, latencyMs: 12, models: ["bge-m3"] });
        if (path === "/api/v1/vector/embedders/down/test") return json({ success: false, name: "down", reachable: false, error: "refused" }, 503);
        if (path === "/api/v1/vector/embedders/gpu" && req.method === "DELETE") return json({ success: true, removed: "gpu" });
        if (path === "/api/v1/vector/config/bge-m3" && req.method === "PUT") return json({ success: true, collection: "bge-m3", body });
        return json({ error: "not found" }, 404);
      },
    });
    env = { HOME: join(root, "home"), ORACLE_API: server.url.toString().replace(/\/$/, ""), ORACLE_DATA_DIR: join(root, "data") };
  });

  afterEach(() => {
    server.stop(true);
    rmSync(root, { recursive: true, force: true });
  });

  test("list, add, test, rm call the embedder routes and print their answers", async () => {
    const list = await runCli(["vector", "embedders", "list", "--json"], env);
    expect(list.code).toBe(0);
    expect(tryParseJson<{ count: number }>(list.stdout)?.count).toBe(1);

    const add = await runCli(["vector", "embedders", "add", "gpu", "http://h:1", "--model", "bge-m3", "--json"], env);
    expect(add.code).toBe(0);
    expect(calls.find((c) => c.path.endsWith("/register"))?.body).toEqual({ name: "gpu", endpoint: "http://h:1", model: "bge-m3" });

    const ok = await runCli(["vector", "embedders", "test", "gpu", "--json"], env);
    expect(ok.code).toBe(0);
    expect(tryParseJson<{ dimension: number }>(ok.stdout)?.dimension).toBe(1024);

    const rm = await runCli(["vector", "embedders", "rm", "gpu", "--json"], env);
    expect(rm.code).toBe(0);
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/api/v1/vector/embedders/gpu" });
  });

  test("a failed test prints the reason and exits 1; missing arguments exit 1 with usage", async () => {
    const down = await runCli(["vector", "embedders", "test", "down", "--json"], env);
    expect(down.code).toBe(1);
    expect(down.stdout).toContain("refused");
    const noEndpoint = await runCli(["vector", "embedders", "add", "gpu"], env);
    expect(noEndpoint.code).toBe(1);
    expect(noEndpoint.stderr).toContain("usage: arra-cli vector embedders add <name> <endpoint>");
    expect(calls).toHaveLength(1);
  });

  test("vector-config embedders is the same command, and --embedder-service sets a collection's service", async () => {
    const list = await runCli(["vector-config", "embedders", "list", "--json"], env);
    expect(list.code).toBe(0);
    const set = await runCli(["vector-config", "set", "bge-m3", "--embedder-service", "gpu", "--json"], env);
    expect(set.code).toBe(0);
    expect(calls.at(-1)?.method).toBe("PUT");
  });
});
