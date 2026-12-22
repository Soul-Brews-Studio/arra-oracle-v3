// What core's hooks do for core routes and the runtime-routes mount would otherwise skip: it answers plugin routes
// in an onRequest hook, before any onBeforeHandle / onAfterHandle runs (#3152). So the mount calls these itself.
// Same checks, same 401 bodies (src/middleware/auth.ts, src/server/api-token-auth.ts), same headers (security-headers.ts,
// server-hooks.ts). The plugin's own response body is never touched.
import { ownPageRefusal } from '../connect/cross-site.ts';
import { holdsMasterToken } from '../middleware/all-spaces.ts';
import { apiKeyAuthFailure, apiKeyUnauthorizedResponse } from '../middleware/auth.ts';
import { configuredMcpHttpToken } from '../mcp/http-auth.ts';
import { applyCorsHeaders } from '../middleware/cors.ts';
import { securityHeaderEntries } from '../middleware/security-headers.ts';
import { CACHE_HEADER_ENTRIES } from '../middleware/server-hooks.ts';
import { middlewareEnabled } from '../middleware/switches.ts';
import { isApiAuthorized, isApiTokenEnabled, isPluginPathProtected, unauthorizedApiResponse } from '../server/api-token-auth.ts';
import type { May } from './standing.ts';
import { noCredentialsConfigured, storeAdminDenied, type StoreAdminDenial } from '../server/store-admin.ts';

/**
 * A 401 when the request fails ARRA_API_KEY or ARRA_API_TOKEN auth, else undefined. Nothing set = never blocks. A `masterOnly` route takes
 * ORACLE_MCP_HTTP_TOKEN here too: a request carries one Bearer, and masterOnlyFailure asks for that one (docs/admin-trust.md).
 */
export function pluginAuthFailure(request: Request, masterOnly = false): Response | undefined {
  const { ORACLE_MCP_HTTP_TOKEN } = process.env;
  if (masterOnly && ORACLE_MCP_HTTP_TOKEN?.trim() && holdsMasterToken(request.headers, { ORACLE_MCP_HTTP_TOKEN })) return undefined;
  const keyFailure = apiKeyAuthFailure(request);
  if (keyFailure) return unauthorized(request, apiKeyUnauthorizedResponse(keyFailure));
  const pathname = new URL(request.url).pathname;
  if (isApiTokenEnabled() && isPluginPathProtected(pathname) && !isApiAuthorized(request)) {
    return unauthorized(request, unauthorizedApiResponse());
  }
  return undefined;
}

const NEEDS_TOKEN = 'This needs the master token of this server, sent as a Bearer. A login does not open it, and Studio sends no token: use the command line or an MCP client that holds it.';

/**
 * For a master-only route (master-only.ts): the master token. `loginReads` (its LOGIN_READS) also takes a trusted login in ARRA_ADMIN_LOGINS, as
 * src/server/store-admin.ts judges it for a write, and only from a page of this Studio. Open local mode opens neither: where no credential is
 * configured nobody can be told from the owner. 401 = nobody, 403 = somebody else; undefined = go on.
 */
export function masterOnlyFailure(request: Request, loginReads = false): Response | undefined {
  const denied = masterOnlyDenied(request, loginReads);
  return denied ? withCoreHeaders(readable(request, Response.json({ error: denied.error }, { status: denied.status }))) : undefined;
}

/** What host.plugins.call may do for this request (standing.ts): the same line as at the door. */
export const standingOf = (request: Request): May => (onlyReads) => !masterOnlyDenied(request, onlyReads);

function masterOnlyDenied(request: Request, loginReads: boolean): StoreAdminDenial | null {
  if (holdsMasterToken(request.headers)) return null;
  const nothingSet = noCredentialsConfigured();
  const denied = nothingSet ? { status: request.headers.get('authorization')?.trim() ? 403 as const : 401 as const, error: 'This is for the owner of this server, and none is configured here: set ORACLE_MCP_HTTP_TOKEN or ARRA_ADMIN_LOGINS.' }
    : storeAdminDenied(request, process.env, 'POST');
  if (!loginReads) {
    const tokenSet = !!configuredMcpHttpToken() || !!process.env.ARRA_API_KEY?.trim();
    return { status: denied?.status ?? 403, error: tokenSet ? NEEDS_TOKEN : `${NEEDS_TOKEN} None is set here: set ORACLE_MCP_HTTP_TOKEN.` };
  }
  if (denied) return denied;
  const refused = /^(GET|HEAD)$/i.test(request.method) ? ownPageRefusal(request) : null;
  return refused ? { status: 403, error: refused } : null;
}

// Core's 401 is an Elysia object answer: JSON with `application/json`, no charset suffix.
function unauthorized(request: Request, body: unknown): Response {
  return withCoreHeaders(readable(request, new Response(JSON.stringify(body), { status: 401, headers: { 'content-type': 'application/json' } })));
}

/** A refusal, and only a refusal, says so to a Studio on an allowed origin too (as denyStoreAdmin does), which otherwise sees a bare network error. */
function readable(request: Request, response: Response): Response {
  const headers: Record<string, string | number | string[]> = {};
  if (middlewareEnabled('cors') && applyCorsHeaders(headers, request)) for (const [name, value] of Object.entries(headers)) response.headers.set(name, String(value));
  return response;
}

/** The response with the security, cache and referrer headers core puts on every answer. */
export function withCoreHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of [...securityHeaderEntries(), ...CACHE_HEADER_ENTRIES]) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
