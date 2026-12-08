import { emit } from "./_output.ts";
import { sessionFetch } from "./session-api.ts";

/**
 * `arra plugin index list | add <name> <url> [--token-env VAR] | rm <name> | default on|off`: the plugin indexes that
 * `arra plugin search` reads, kept in the server's plugin-indexes.json (GET/POST/DELETE /api/plugins/indexes, PUT
 * /api/plugins/indexes/default). A token is never taken on the command line: --token-env names the environment variable
 * that holds it.
 */
const USAGE = "usage: arra plugin index list | add <name> <url> [--token-env VAR] | rm <name> | default on|off";
const fail = (message: string): number => { console.error(`\x1b[31m✗\x1b[0m ${message}`); return 1; };

async function request(method: string, path: string, body?: unknown): Promise<{ ok: boolean; json: any }> {
  try {
    const res = await sessionFetch(path, {
      method,
      ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    });
    const json = (await res.json().catch(() => null)) as { error?: string } | null;
    return { ok: res.ok, json: res.ok ? json : { error: `${path} answered ${res.status}${json?.error ? `: ${json.error}` : ""}` } };
  } catch (err) {
    return { ok: false, json: { error: err instanceof Error ? err.message : String(err) } };
  }
}

export async function pluginsIndex(args: string[]): Promise<number> {
  const [sub, ...rest] = args.filter((a) => !["--json", "--yml", "--yaml"].includes(a));
  if (sub === "list" || sub === "ls") {
    const got = await request("GET", "/api/plugins/indexes");
    if (!got.ok) return fail(got.json.error);
    for (const warning of got.json?.warnings ?? []) console.error(`\x1b[33m!\x1b[0m ${warning}`);
    emit({ override: got.json.override, includeDefault: got.json.includeDefault, indexes: got.json.indexes }, args);
    return 0;
  }
  if (sub === "add") {
    const positional: string[] = [];
    let tokenEnv: string | undefined;
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i]!;
      if (a === "--token-env" || a.startsWith("--token-env=")) tokenEnv = a === "--token-env" ? rest[++i] : a.slice("--token-env=".length);
      else if (a === "--token" || a.startsWith("--token=")) return fail("a token is never taken on the command line: export it and pass its variable name with --token-env VAR");
      else if (a.startsWith("-")) return fail(`unknown flag: ${a.split("=")[0]}`);
      else positional.push(a);
    }
    if (positional.length !== 2) return fail(USAGE);
    if (rest.includes("--token-env") && !tokenEnv) return fail("--token-env needs the name of an environment variable");
    const got = await request("POST", "/api/plugins/indexes", { name: positional[0], url: positional[1], ...(tokenEnv ? { tokenEnv } : {}) });
    if (!got.ok) return fail(got.json.error);
    emit(got.json, args);
    return 0;
  }
  if (sub === "rm" || sub === "remove") {
    if (rest.length !== 1) return fail(USAGE);
    const got = await request("DELETE", `/api/plugins/indexes/${encodeURIComponent(rest[0]!)}`);
    if (!got.ok) return fail(got.json.error);
    emit(got.json, args);
    return 0;
  }
  if (sub === "default") {
    if (rest.length !== 1 || !["on", "off"].includes(rest[0]!)) return fail(USAGE);
    const got = await request("PUT", "/api/plugins/indexes/default", { include: rest[0] === "on" });
    if (!got.ok) return fail(got.json.error);
    emit(got.json, args);
    return 0;
  }
  return fail(USAGE);
}
