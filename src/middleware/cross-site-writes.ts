/**
 * A write sent by a page of another site is refused, for every route of this server and of its plugins, before a space is
 * resolved or a body is read. What counts as another site is crossOriginRefusal (src/connect/cross-site.ts): `Sec-Fetch-Site`, or without it
 * an `Origin` that is not this host. A request with neither (the CLI, curl, an MCP client, a paired oracle, the hub's nodes) is not touched.
 *
 * Let on:
 *   - an origin on the CORS list (src/middleware/cors.ts): the hosted Studio, the Vite ports, or what ARRA_CORS_ORIGINS names. The person who
 *     runs the server named it as a page that may write here. A login does not count there (src/connect/identity.ts);
 *   - a caller who shows this server's own token: a browser never adds that by itself;
 *   - the routes in OPEN_TO_OTHER_SITES, each with its reason.
 * Reads are not judged here; a read that starts something asks for its page itself (ownPageRefusal).
 */
import { crossOriginRefusal } from '@/connect/cross-site.ts';
import { isApiAuthorized, isApiTokenEnabled } from '@/server/api-token-auth.ts';
import { holdsMasterToken } from './all-spaces.ts';
import { allowedCorsOrigin } from './cors.ts';

type FetchHandler = (request: Request) => Response | Promise<Response>;
const READS = /^(GET|HEAD|OPTIONS)$/i;

/** Exact paths, after the /api/v1 rewrite. */
export const OPEN_TO_OTHER_SITES: Record<string, string> = {
  '/mcp': 'it takes a Bearer for every call, which a browser never adds by itself, and desktop MCP clients send an Origin of their own',
};

/** crossOriginRefusal, but a page whose exact origin is on the CORS list is fine. */
export function unlistedOriginRefusal(request: Request): string | null {
  return allowedCorsOrigin(request.headers.get('origin')) ? null : crossOriginRefusal(request);
}

export function crossSiteWriteRefusal(request: Request): string | null {
  if (READS.test(request.method)) return null;
  const refused = unlistedOriginRefusal(request);
  if (!refused) return null;
  if (Object.hasOwn(OPEN_TO_OTHER_SITES, new URL(request.url).pathname.replace(/\/+$/, ''))) return null;
  if (holdsMasterToken(request.headers) || (isApiTokenEnabled() && isApiAuthorized(request))) return null;
  return refused;
}

export function createCrossSiteWritesFetch(next: FetchHandler): FetchHandler {
  return (request) => {
    const refused = crossSiteWriteRefusal(request);
    return refused ? Response.json({ success: false, error: refused }, { status: 403 }) : next(request);
  };
}
