// The vector routes behind the store-admin gate (#3383). The routes are one file each and routes.gen.ts lists them; this file lists none.
// The gate is a request hook that tests the path itself: it covers every method but GET/HEAD/OPTIONS (all 21 writes), GET /api/vector/export*
// (every tenant's text, with no tenant filter) and the whole /api/vector-db/* passthrough to the sidecar. The sidecar (src/vector-server.ts)
// mounts routes.gen.ts directly: it is not reached except through this app, and it binds loopback.
import { Elysia } from 'elysia';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { denyStoreAdmin } from '@/server/store-admin-gate.ts';
import { vectorProxyEndpoint } from './proxy.ts';
import routes from './routes.gen.ts';

const READ = /^(GET|HEAD|OPTIONS)$/;
/** The hook is app-wide once mounted, so a write is only this folder's when it is under /api/vector/ (every write route here is). */
const VECTOR = /^\/api\/vector\//;
const EXPORT = /^\/api\/vector\/export(\/|$)/;
const VECTOR_DB = /^\/api\/vector-db(\/|$)/;

/** True for what the gate covers: a write, an export, or the sidecar passthrough. */
export function needsStoreAdmin(method: string, pathname: string): boolean {
  return (!READ.test(method.toUpperCase()) && VECTOR.test(pathname)) || EXPORT.test(pathname) || VECTOR_DB.test(pathname);
}

export function createVectorApi(env?: Record<string, string | undefined>) {
  return new Elysia({ name: 'vector-store-admin' })
    // onRequest, not onBeforeHandle: body validation runs before beforeHandle, so a malformed write got a 422 that described the schema.
    // onRequest is app-wide once mounted, which is why it tests the path first and lets every other route through.
    .onRequest(({ request, set }) => {
      if (!needsStoreAdmin(request.method, new URL(request.url).pathname)) return;
      const denied = storeAdminDenied(request, env ?? process.env);
      if (denied) return denyStoreAdmin(request, set, denied);
    })
    .use(vectorProxyEndpoint)
    .use(routes);
}

export default createVectorApi();
