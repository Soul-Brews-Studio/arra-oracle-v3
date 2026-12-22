// The two hooks server.ts used to write inline, as named middleware so they sit in the one ordered list
// (src/middleware/switches.ts) like every other: the /api token check and the no-store response headers.
import { Elysia } from 'elysia';
import { masterReadsVectorExport } from './vector-export-reads.ts';
import { isApiAuthorized, isApiPathProtected, unauthorizedApiResponse } from '../server/api-token-auth.ts';

export function createApiTokenMiddleware() {
  return new Elysia({ name: 'api-token' })
    .onBeforeHandle({ as: 'global' }, function apiTokenOnBeforeHandle({ request, set }) {
      const pathname = new URL(request.url).pathname;
      if (isApiPathProtected(pathname) && !isApiAuthorized(request) && !masterReadsVectorExport(request)) { set.status = 401; return unauthorizedApiResponse(); }
    });
}

export const CACHE_HEADER_ENTRIES: [string, string][] = [
  ['Cache-Control', 'no-cache, no-store, must-revalidate'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
];

export function createCacheHeadersMiddleware() {
  return new Elysia({ name: 'cache-headers' })
    .onAfterHandle({ as: 'global' }, function cacheHeadersOnAfterHandle({ set }) {
      for (const [name, value] of CACHE_HEADER_ENTRIES) set.headers[name] = value;
    });
}
