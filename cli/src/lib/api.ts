/**
 * ARRA Oracle HTTP API helper for arra-cli plugins.
 *
 * Resolves ORACLE_API, --at, project/global ARRA config, then legacy NEO_ARRA_API
 * (default http://localhost:47778).
 * Note: issue #770 spec listed 3457 — real oracle default is 47778 (ORACLE_DEFAULT_PORT).
 * Override: ORACLE_API=http://localhost:47778 arra-cli <cmd>
 */

import { DEFAULT_ORACLE_API, oracleApiBase } from "./config.ts";
import { noneHere } from "./make-arra.ts";
import { ownArra } from "./own-arra.ts";
import { isLoopbackBase, ownerRoute, tokenFetch, tokenToSend } from "../../../src/arra/loopback-base.ts";

export { oracleApiBase };

/**
 * The master token from the environment, for the routes only an admin may call (vector config, reindex with a path, #3383).
 * Never logged, never put in an error message. A caller's own Authorization header is not replaced.
 * `ownerOnly`: the server asks for its owner there (ownerRoute, or a plugin route).
 */
function masterBearer(ownerOnly: boolean): string | undefined {
  const token = tokenToSend(process.env, { loopback: true, owner: ownerOnly });
  return token ? `Bearer ${token}` : undefined;
}

export function withMasterBearer(base: string, path: string, opts?: RequestInit, ownerOnly = false): RequestInit | undefined {
  // Loopback only: the base may come from a repo-local .arra/config.json or --at, and must never get the master token (#3383).
  const bearer = isLoopbackBase(base) ? masterBearer(ownerOnly || ownerRoute(path, opts?.method)) : undefined;
  if (!bearer) return opts;
  const headers = new Headers(opts?.headers);
  if (!headers.has("authorization")) headers.set("authorization", bearer);
  return { ...opts, headers };
}

/** A refusal to a request that carried no token: says on stderr which one is missing, and hands the answer on. A server on another machine gets none from here. */
export function sayNoTokenSent(base: string, response: Response, opts?: RequestInit): Response {
  if ((response.status !== 401 && response.status !== 403) || new Headers(opts?.headers).has("authorization")) return response;
  if (isLoopbackBase(base)) {
    if (!tokenToSend(process.env, { loopback: true })) console.error(`arra-cli sent no token to ${new URL(base).origin}: ORACLE_MCP_HTTP_TOKEN is not set here. Set it to the value that server was started with.`);
  } else {
    console.error(`arra-cli sent no token to ${new URL(base).origin}: it sends the master token to a server on this machine only. Run arra-cli on that machine with ORACLE_MCP_HTTP_TOKEN set, use the Studio it serves, or its /mcp address with the master token.`);
  }
  return response;
}

/** Your own arra answers in this process, without a server. */
async function askOwn(path: string, opts?: RequestInit): Promise<Response> {
  const [{ askOwnArra }, { wentWrong }] = await Promise.all([import("../../../src/own/app.ts"), import("../../../src/own/went-wrong.ts")]);
  return askOwnArra(path, opts).catch((error) => { throw new Error(wentWrong(error).join("\n")); });
}

/** `ownerOnly`: the path is a plugin route that only the owner of the server may call. */
export async function apiFetch(path: string, opts?: RequestInit, { ownerOnly = false } = {}): Promise<Response> {
  if (ownArra()) return askOwn(path, opts);
  const baseUrl = oracleApiBase();
  const url = `${baseUrl}${path}`;
  try {
    return sayNoTokenSent(baseUrl, await tokenFetch(url, withMasterBearer(baseUrl, path, opts, ownerOnly)), opts);
  } catch (err) {
    const newHere = baseUrl === DEFAULT_ORACLE_API && noneHere();
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Cannot reach ARRA Oracle at ${baseUrl}\n` +
      `  → Is the server running? Try: bun run server  (in arra-oracle-v3 repo)\n` +
      `  → Override with ORACLE_API=http://localhost:<port> or arra --at <target> <command>\n` +
      (newHere ? `  → Notes of your own need no server: arra help\n` : "") +
      `  Original: ${msg}`
    );
  }
}
