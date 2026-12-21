/**
 * A request with no tenant is served as the default tenant (#3313). Decision on #3316: where ORACLE_TENANT_TOKENS has a
 * token for `default` (or the `*` entry), such a request must show that token as X-Oracle-Tenant-Token, exactly like
 * `X-Oracle-Tenant: default`, or it gets the same 400. With no token covering `default` nothing changes: open servers
 * and Studio keep working with no header.
 *
 * Still open with a default token, because they read no tenant's notes:
 * - the open API roots (/api/health, /api/docs, /api/connect: src/server/api-token-auth.ts), `/` and `/api`;
 * - the Studio app shell and its build files: a GET for HTML, or for a file with an extension, outside /api and /mcp.
 * - /mcp with a member token (src/connect, pinned to its own space) or a paired oracle's token (pinned to this
 *   server's own space, shared tiers only): src/mcp/tenant.ts mcpCallTenant picks their tenant, never the header.
 *
 * Every other path is checked (fail closed, like plugin routes in api-token-auth.ts).
 */
import { isLiveMemberToken } from '../connect/store.ts';
import { peerForToken } from '../mcp/peer-tokens.ts';
import { isOpenApiPath } from '../server/api-token-auth.ts';
import { wantsHtml } from './spa.ts';
import { DEFAULT_TENANT_ID, asksAllSpaces, parseTenantTokens, tenantIdFromHeaders, validateTenantToken } from './tenant.ts';

type FetchHandler = (request: Request) => Response | Promise<Response>;

function namesATenant(headers: Headers): boolean {
  try { return !!tenantIdFromHeaders(headers); } catch { return true; } // a bad header: tenantIdFor answers it
}

function readsNoTenant(request: Request, pathname: string): boolean {
  if (pathname === '/' || pathname === '/api' || isOpenApiPath(pathname)) return true;
  const method = request.method.toUpperCase();
  if ((method !== 'GET' && method !== 'HEAD') || /^\/(api|mcp)(\/|$)/.test(pathname)) return false;
  return wantsHtml(request) || /\/[^/]+\.[a-z0-9]+$/i.test(pathname);
}

function pinnedOnMcp(request: Request, pathname: string): boolean {
  if (pathname.replace(/\/+$/, '') !== '/mcp') return false;
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? '';
  return !!token && (!!peerForToken(token) || isLiveMemberToken(token));
}

/** null = let the request on; else the 400 a request with `X-Oracle-Tenant: default` and no token would get. */
export function defaultTenantRefusal(request: Request): Response | null {
  if (asksAllSpaces(request.headers) || namesATenant(request.headers)) return null;
  try {
    const tokens = parseTenantTokens();
    if (!tokens[DEFAULT_TENANT_ID] && !tokens['*']) return null;
    const pathname = new URL(request.url).pathname;
    if (readsNoTenant(request, pathname) || pinnedOnMcp(request, pathname)) return null;
    validateTenantToken(request.headers, DEFAULT_TENANT_ID, tokens);
    return null;
  } catch (error) {
    return Response.json({ success: false, error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
}

export function createDefaultTenantFetch(next: FetchHandler): FetchHandler {
  return (request) => defaultTenantRefusal(request) ?? next(request);
}
