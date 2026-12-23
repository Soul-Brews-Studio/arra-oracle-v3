import { AsyncLocalStorage } from "node:async_hooks";
import { isLoopbackBase, ownerRoute, tokenFetch } from "@/arra/loopback-base.ts";
type CliResult = { ok: boolean; output?: string; error?: string };
const VECTOR_ENDPOINT = "/api/v1/vector/config";

function apiBase(): string {
  const raw =
    process.env.ORACLE_API ??
    process.env.NEO_ARRA_API ??
    "http://localhost:47778";
  return String(raw).replace(/\/$/, "");
}
function json(data: unknown): string {
  return JSON.stringify(data, null, 2);
}
function wantsJson(args: string[]): boolean {
  return args.includes("--json");
}
function compact(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}
function bool(value: string | undefined): boolean {
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error("enabled must be true or false");
}
function requireArg(value: string | undefined, usage: string): string {
  if (!value || value.startsWith("-")) throw new Error(usage);
  return value;
}
function clean(args: string[]): string[] {
  return args.filter(
    (arg) => !["--json", "--yml", "--yaml", "--yes", "-y"].includes(arg),
  );
}

/** Set while an HTTP or MCP caller asks: this process's own token is for the person at the command line, never lent to somebody else. */
const withoutToken = new AsyncLocalStorage<boolean>();

async function request(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<any> {
  const init: RequestInit = { method };
  const headers: Record<string, string> = {};
  // The master token, for the store-admin gate (#3383). Never printed.
  const mcpToken = process.env.ORACLE_MCP_HTTP_TOKEN?.trim(); // first where the server asks for its owner
  const token = (ownerRoute(path, method) && mcpToken) || process.env.ARRA_API_TOKEN?.trim() || process.env.ARRA_API_KEY?.trim() || mcpToken;
  if (token && !withoutToken.getStore() && isLoopbackBase(apiBase())) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  if (Object.keys(headers).length) init.headers = headers;
  const response = await tokenFetch(`${apiBase()}${path}`, init);
  if (!response.ok)
    throw new Error(
      `${method} ${path} failed: HTTP ${response.status} ${await response.text()}`,
    );
  return response.json();
}

function resolveKey(payload: any, collection: string): string | undefined {
  if (payload.config.collections[collection]) return collection;
  return Object.entries(payload.config.collections).find(
    ([, item]: any) => item.collection === collection,
  )?.[0] as string | undefined;
}

function rows(payload: any) {
  return Object.entries(payload.config.collections).map(([key, item]: any) => ({
    key,
    collection: item.collection,
    model: item.model,
    provider: item.provider,
    adapter: item.adapter,
    enabled: item.enabled !== false,
    primary: item.primary,
    docs: payload.doc_counts?.[key] ?? 0,
    status: payload.health?.[key]?.status ?? "unknown",
    source: payload.source,
  }));
}

function formatTable(payload: any): string {
  const lines = ["Collection | Adapter | Model | Enabled | Docs | Status"];
  for (const row of rows(payload)) {
    const mark = row.primary ? " ★" : "";
    lines.push(`${row.collection ?? row.key}${mark} | ${row.adapter ?? "lancedb"} | ${row.model ?? row.key} | ${row.enabled} | ${row.docs} | ${row.status}`);
  }
  if (lines.length === 1) lines.push("(none) | - | - | true | 0 | unknown");
  const embedder = payload.config?.embedder ? `Embedder: ${compact(JSON.stringify(payload.config.embedder))}` : undefined;
  const data = payload.config?.dataPath ? `Data: ${payload.config.dataPath}` : undefined;
  return [lines.join("\n"), "★ = primary", embedder, data].filter(Boolean).join("\n");
}

function formatCollection(payload: any, key: string): string {
  const row = rows(payload).find((item) => item.key === key) ?? {};
  return [
    `collection: ${(row as any).collection ?? key}`,
    `key: ${key}`,
    `adapter: ${(row as any).adapter ?? "lancedb"}`,
    `model: ${(row as any).model ?? key}`,
    `enabled: ${(row as any).enabled ?? true}`,
    `docs: ${(row as any).docs ?? 0}`,
    `status: ${(row as any).status ?? "unknown"}`,
  ].join("\n");
}

function fieldPayload(args: string[]): Record<string, unknown> {
  const rest = clean(args);
  const payload: Record<string, unknown> = {};
  if (rest[0]?.startsWith("--") || rest.some((arg) => arg.startsWith("--"))) {
    for (let i = 0; i < rest.length; i += 1) {
      const field = rest[i]?.replace(/^--/, "").replace(/^url$/, "endpoint");
      const next = rest[i + 1];
      if (!field) throw new Error("usage: vector-config set <collection> --field <value>");
      if (field === "primary" && (next === undefined || next.startsWith("--"))) {
        payload.primary = true;
        continue;
      }
      if (!next || next.startsWith("--")) throw new Error("usage: vector-config set <collection> --field <value>");
      payload[field] = field === "enabled" || field === "primary" ? bool(next) : next;
      i += 1;
    }
    return payload;
  }
  for (let i = 0; i < rest.length; i += 2) {
    const field = rest[i];
    const value = rest[i + 1];
    if (!field || !value)
      throw new Error("usage: vector-config set <collection> <field> <value>");
    payload[field] = field === "enabled" ? bool(value) : value;
  }
  return payload;
}

async function readOne(sub: string, rest: string[]): Promise<CliResult> {
  const payload = await request(VECTOR_ENDPOINT);
  const collection =
    sub === "get"
      ? requireArg(rest[0], "usage: vector-config get <collection>")
      : rest.find((arg) => !arg.startsWith("--"));
  if (!collection) {
    const body = { source: payload.source, collections: rows(payload) };
    return { ok: true, output: wantsJson(rest) ? json(body) : formatTable(payload) };
  }
  const key = resolveKey(payload, collection);
  if (!key) throw new Error(`unknown collection: ${collection}`);
  const row = rows(payload).find((item) => item.key === key) ?? {};
  const body =
    sub === "get"
      ? {
          source: payload.source,
          key,
          config: payload.config.collections[key],
          count: (row as any).docs,
          health: payload.health?.[key],
        }
      : { source: payload.source, ...(row as object) };
  return { ok: true, output: wantsJson(rest) ? json(body) : formatCollection(payload, key) };
}

/** `lendToken: false` for every caller but the command line: the request then goes out as nobody's, and the server's gate answers it. */
export const vectorConfigCli = (args: string[], lendToken = true): Promise<CliResult> => withoutToken.run(!lendToken, () => run(args));

async function run(args: string[]): Promise<CliResult> {
  try {
    const [raw = "list", ...rest] = args;
    const sub = raw.toLowerCase();
    if (sub === "list") {
      const payload = await request(VECTOR_ENDPOINT);
      const body = { source: payload.source, count: rows(payload).length, collections: rows(payload) };
      return { ok: true, output: wantsJson(rest) ? json(body) : formatTable(payload) };
    }
    if (sub === "stats" || sub === "get") return readOne(sub, rest);
    if (sub === "set")
      return {
        ok: true,
        output: json(
          await request(
            `${VECTOR_ENDPOINT}/${encodeURIComponent(requireArg(rest[0], "usage: vector-config set <collection>"))}`,
            "PUT",
            fieldPayload(rest.slice(1)),
          ),
        ),
      };
    if (sub === "add")
      return {
        ok: true,
        output: json(
          await request(
            `${VECTOR_ENDPOINT}/${encodeURIComponent(requireArg(rest[0], "usage: vector-config add <collection>"))}`,
            "POST",
            fieldPayload(rest.slice(1)),
          ),
        ),
      };
    if (sub === "remove" || sub === "rm") {
      if (!rest.includes("--yes") && !rest.includes("-y")) throw new Error("remove requires --yes");
      return {
        ok: true,
        output: json(
          await request(
            `${VECTOR_ENDPOINT}/${encodeURIComponent(requireArg(rest[0], "usage: vector-config remove <collection>"))}`,
            "DELETE",
          ),
        ),
      };
    }
    if (sub === "set-primary" || sub === "primary")
      return {
        ok: true,
        output: json(
          await request(
            `${VECTOR_ENDPOINT}/${encodeURIComponent(requireArg(rest[0], "usage: vector-config set-primary <collection>"))}/primary`,
            "POST",
          ),
        ),
      };
    if (sub === "reload")
      return {
        ok: true,
        output: json(await request(`${VECTOR_ENDPOINT}/reload`, "POST")),
      };
    if (sub === "test")
      return {
        ok: true,
        output: json(
          await request(
            `${VECTOR_ENDPOINT}/${encodeURIComponent(requireArg(rest[0], "usage: vector-config test <collection>"))}/test`,
            "POST",
          ),
        ),
      };
    throw new Error(
      "try: vector-config list|get|stats|set|add|remove|set-primary|reload|test",
    );
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
