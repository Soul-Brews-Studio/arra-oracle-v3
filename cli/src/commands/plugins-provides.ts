import { emit } from "./_output.ts";
import { sessionFetch } from "./session-api.ts";

/**
 * `arra plugin ls --provides <value>` lists the server's catalog plugins that provide <value> (GET /api/plugins/catalog
 * ?provides=); `arra plugin search [text] [--provides <value>] [--index <name>]` lists plugins in the static indexes that are
 * not installed yet (GET /api/plugins/available), each with its `index` and the `source` to give `POST /api/plugins/install`.
 */
export interface ProvidesArgs { provides?: string; index?: string; text: string[]; error?: string }

export function parseProvidesArgs(args: string[]): ProvidesArgs {
  const out: ProvidesArgs = { text: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--provides" || a.startsWith("--provides=")) {
      const value = a === "--provides" ? args[++i] : a.slice("--provides=".length);
      if (!value || value.startsWith("--")) return { ...out, error: "--provides needs a value, e.g. --provides embedder" };
      out.provides = value;
    } else if (a === "--index" || a.startsWith("--index=")) {
      const value = a === "--index" ? args[++i] : a.slice("--index=".length);
      if (!value || value.startsWith("--")) return { ...out, error: "--index needs an index name, e.g. --index fleet (arra plugin index list shows them)" };
      out.index = value;
    } else if (["--json", "--yml", "--yaml"].includes(a)) {
      // consumed by emit()
    } else if (a.startsWith("-")) {
      return { ...out, error: `unknown flag: ${a}` };
    } else {
      out.text.push(a);
    }
  }
  return out;
}

async function getJson(path: string, params: Record<string, string | undefined>): Promise<{ ok: true; json: any } | { ok: false; error: string }> {
  const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => !!entry[1])).toString();
  try {
    const res = await sessionFetch(`${path}${query ? `?${query}` : ""}`);
    const json: any = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: `${path} answered ${res.status}${json?.error ? `: ${json.error}` : ""}` };
    return { ok: true, json };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** `plugin ls --provides <value>`: the catalog's plugins that provide it. */
export async function pluginsListProvides(args: string[]): Promise<number> {
  const parsed = parseProvidesArgs(args);
  if (parsed.error || !parsed.provides) {
    console.error(`\x1b[31m✗\x1b[0m ${parsed.error ?? "usage: arra-cli plugin ls --provides <value>"}`);
    return 1;
  }
  const got = await getJson("/api/plugins/catalog", { provides: parsed.provides });
  if (!got.ok) { console.error(`\x1b[31m✗\x1b[0m ${got.error}`); return 1; }
  const plugins = (got.json?.plugins ?? []).map((p: any) => ({ name: p.name, tier: p.tier, enabled: p.enabled, version: p.version, provides: p.provides, what: p.what }));
  emit({ provides: parsed.provides, plugins }, args);
  return 0;
}

/** `plugin search [text] [--provides <value>] [--index <name>]`: plugins in the static indexes that are not installed. */
export async function pluginsSearch(args: string[]): Promise<number> {
  const parsed = parseProvidesArgs(args);
  if (parsed.error) { console.error(`\x1b[31m✗\x1b[0m ${parsed.error}`); return 1; }
  const got = await getJson("/api/plugins/available", { provides: parsed.provides, q: parsed.text.join(" "), index: parsed.index });
  if (!got.ok) { console.error(`\x1b[31m✗\x1b[0m ${got.error}`); return 1; }
  for (const warning of got.json?.warnings ?? []) console.error(`\x1b[33m!\x1b[0m ${warning}`);
  emit({ plugins: got.json?.plugins ?? [], indexes: got.json?.indexes ?? [] }, args);
  return 0;
}
