// An Elysia plugin that puts the store-admin gate (src/server/store-admin.ts, #3383) in front of the routes a predicate picks (#3388).
// onRequest, not onBeforeHandle: body validation runs before beforeHandle, so a caller who is not an admin would be answered 422 with the schema.
// The plugin is global (an onRequest hook sees every request), so the predicate must name the routes by method and path.
import { Elysia } from 'elysia';
import { applyCorsHeaders } from '@/middleware/cors.ts';
import { middlewareEnabled } from '@/middleware/switches.ts';
import { storeAdminDenied, type StoreAdminDenial, type StoreAdminOptions } from '@/server/store-admin.ts';

type Env = Record<string, string | undefined>;
type Answer = { status?: number | string; headers: Record<string, string | number | string[]> };

export const isRead = (method: string): boolean => /^(GET|HEAD|OPTIONS)$/i.test(method);

/**
 * The gate's answer to a caller it refuses. An answer from onRequest skips the cors middleware's afterHandle hook, so the CORS headers are
 * put on here by the same function with the same allow-list: a Studio on an allowed origin can read the status and the message instead of
 * a bare network error, and an origin that is not on the list gets none, as on any other route.
 */
export function denyStoreAdmin(request: Request, set: Answer, denied: StoreAdminDenial): { error: string } {
  set.status = denied.status;
  if (middlewareEnabled('cors')) applyCorsHeaders(set.headers, request);
  return { error: denied.error };
}

export function storeAdminGate(name: string, needsAdmin: (method: string, pathname: string, request: Request) => boolean, env?: Env, options?: StoreAdminOptions) {
  return new Elysia({ name })
    .onRequest(({ request, set }) => {
      if (!needsAdmin(request.method, new URL(request.url).pathname, request)) return;
      const denied = storeAdminDenied(request, env ?? process.env, request.method, options);
      if (denied) return denyStoreAdmin(request, set, denied);
    });
}
