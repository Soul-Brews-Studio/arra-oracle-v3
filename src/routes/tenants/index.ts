// The tenant routes behind the store-admin gate (#3383). POST /api/tenants creates or renames a space, and its answer differs for a private
// id (the row exists) from an unused one: an oracle for a space that is meant to be invisible. It is admin-only, and the gate runs before
// the body is read, so every non-admin gets one answer whatever id it sends. GET /api/tenants and /api/tenants/:id are not touched.
import { Elysia } from 'elysia';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { denyStoreAdmin } from '@/server/store-admin-gate.ts';
import routes from './routes.gen.ts';

const UPSERT = /^\/api\/(v1\/)?tenants\/?$/;

export const needsTenantAdmin = (method: string, pathname: string): boolean => method.toUpperCase() === 'POST' && UPSERT.test(pathname);

export function createTenantsApi(env?: Record<string, string | undefined>) {
  return new Elysia({ name: 'tenants-store-admin' })
    .onRequest(({ request, set }) => {
      if (!needsTenantAdmin(request.method, new URL(request.url).pathname)) return;
      const denied = storeAdminDenied(request, env ?? process.env);
      if (denied) return denyStoreAdmin(request, set, denied);
    })
    .use(routes);
}

export default createTenantsApi();
