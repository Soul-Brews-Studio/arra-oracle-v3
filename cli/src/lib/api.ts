/**
 * ARRA Oracle HTTP API helper for arra-cli plugins.
 *
 * Resolves ORACLE_API, --at, project/global ARRA config, then legacy NEO_ARRA_API
 * (default http://localhost:47778).
 * Note: issue #770 spec listed 3457 — real oracle default is 47778 (ORACLE_DEFAULT_PORT).
 * Override: ORACLE_API=http://localhost:47778 arra-cli <cmd>
 */

import { oracleApiBase } from "./config.ts";
import { isLoopbackBase, tokenFetch } from "../../../src/arra/loopback-base.ts";

export { oracleApiBase };

/**
 * The master token from the environment, for the routes only an admin may call (vector config, reindex with a path, #3383).
 * Never logged, never put in an error message. A caller's own Authorization header is not replaced.
 * A plugin route for the owner only, and a write under /api/arra, take ORACLE_MCP_HTTP_TOKEN where both are set (src/plugins/route-guard.ts), so it goes first there.
 */
function masterBearer(ownerOnly: boolean): string | undefined {
  const token = (ownerOnly && process.env.ORACLE_MCP_HTTP_TOKEN?.trim()) || process.env.ARRA_API_TOKEN?.trim() || process.env.ARRA_API_KEY?.trim() || process.env.ORACLE_MCP_HTTP_TOKEN?.trim();
  return token ? `Bearer ${token}` : undefined;
}

function withMasterBearer(base: string, opts?: RequestInit, ownerOnly = false): RequestInit | undefined {
  // Loopback only: the base may come from a repo-local .arra/config.json or --at, and must never get the master token (#3383).
  const bearer = isLoopbackBase(base) ? masterBearer(ownerOnly) : undefined;
  if (!bearer) return opts;
  const headers = new Headers(opts?.headers);
  if (!headers.has("authorization")) headers.set("authorization", bearer);
  return { ...opts, headers };
}

/** `ownerOnly`: the path is one only the owner of the server may call: a plugin's closed route, or /api/arra. */
export async function apiFetch(path: string, opts?: RequestInit, { ownerOnly = false } = {}): Promise<Response> {
  const baseUrl = oracleApiBase();
  const url = `${baseUrl}${path}`;
  try {
    return await tokenFetch(url, withMasterBearer(baseUrl, opts, ownerOnly));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Cannot reach ARRA Oracle at ${baseUrl}\n` +
      `  → Is the server running? Try: bun run server  (in arra-oracle-v3 repo)\n` +
      `  → Override with ORACLE_API=http://localhost:<port> or arra --at <target> <command>\n` +
      `  Original: ${msg}`
    );
  }
}
