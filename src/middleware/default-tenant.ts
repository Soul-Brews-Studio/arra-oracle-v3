/**
 * A request with no tenant is served as the default tenant (#3313). Decision on #3316: where ORACLE_TENANT_TOKENS has a
 * token for `default` (or the `*` entry), such a request must show that token as X-Oracle-Tenant-Token, exactly like
 * `X-Oracle-Tenant: default`, or it gets the same 400. With no token covering `default` nothing changes: open servers
 * and Studio keep working with no header.
 *
 * Still open with a default token, because they read no tenant's notes:
 * - the open API roots (/api/health, /api/docs, /api/connect: src/server/api-token-auth.ts), `/` and `/api`;
 * - what the SPA middleware itself answers (src/middleware/spa.ts spaTarget): the Studio app shell and the build's own
 *   files. It answers before any route, so such a request never reaches notes. No build, or the SPA switched off: none.
 * - a CORS preflight (OPTIONS with Access-Control-Request-Method): by spec it carries no header values, so neither the
 *   tenant nor its token; cors.ts answers every OPTIONS before any route. The real request after it is checked as usual.
 *   With the cors middleware switched off nothing answers it first, so it is checked like any request.
 * - two static GETs a browser loads by URL, which cannot carry a header: Simple Mode's page (/simple) and an installed
 *   plugin's page module or stylesheet (/api/plugins/:name/ui/:file, imported by Studio). Neither holds a tenant's notes.
 * - /mcp with a member token (src/connect, pinned to its own space) or a paired oracle's token (pinned to this
 *   server's own space, shared tiers only): src/mcp/tenant.ts mcpCallTenant picks their tenant, never the header.
 *
 * Every other path is checked (fail closed, like plugin routes in api-token-auth.ts).
 */
import { isLiveMemberToken } from '../connect/store.ts';
import { peerForToken } from '../mcp/peer-tokens.ts';
import { isOpenApiPath } from '../server/api-token-auth.ts';
import { spaTarget } from './spa.ts';
import { middlewareEnabled } from './switches.ts';
import { DEFAULT_TENANT_ID, asksAllSpaces, parseTenantTokens, tenantIdFromHeaders, validateTenantToken } from './tenant.ts';

type FetchHandler = (request: Request) => Response | Promise<Response>;

function namesATenant(headers: Headers): boolean {
  try { return !!tenantIdFromHeaders(headers); } catch { return true; } // a bad header: tenantIdFor answers it
}

const PLUGIN_UI_FILE = /^\/api\/(v1\/)?plugins\/[^/]+\/ui\/[^/]+$/;

function isPreflight(request: Request): boolean {
  return request.method === 'OPTIONS' && request.headers.has('access-control-request-method') && middlewareEnabled('cors');
}

function readsNoTenant(request: Request, pathname: string): boolean {
  if (pathname === '/' || pathname === '/api' || isOpenApiPath(pathname) || isPreflight(request)) return true;
  if ((request.method === 'GET' || request.method === 'HEAD') && (pathname === '/simple' || PLUGIN_UI_FILE.test(pathname))) return true;
  // A plugin route may sit at any path (/feed/latest, /x/export.json): only what the SPA really serves is exempt.
  return middlewareEnabled('spa') && spaTarget(request) !== null;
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
