// The tier routes as the server mounts them: the tier list is one for every space, so PUT /api/tiers and PATCH /api/tiers/:key ask for a store
// admin (src/server/store-admin.ts) before the body is read, and POST /api/tiers/resolve asks for one when it is no dry run (resolve.ts, which
// has the body). Reads, a note's move and a tier's own tool are not asked here. The MCP tier tools call routes.gen.ts in-process, without the gate
// and the option: src/mcp/member-policy.ts judges those callers.
import { Elysia } from 'elysia';
import { storeAdminGate } from '@/server/store-admin-gate.ts';
import { WITH_LISTED_ORIGINS } from '@/server/store-admin.ts';
import { createRoutes } from './routes.gen.ts';

const LIST = /^\/api\/(v1\/)?tiers\/?$/;
const ONE = /^\/api\/(v1\/)?tiers\/[^/]+\/?$/;
export const needsTiersAdmin = (method: string, pathname: string): boolean =>
  (method.toUpperCase() === 'PUT' && LIST.test(pathname)) || (method.toUpperCase() === 'PATCH' && ONE.test(pathname));

export function createTierRoutes(env?: Record<string, string | undefined>) {
  return new Elysia().use(storeAdminGate('tiers-store-admin', needsTiersAdmin, env, WITH_LISTED_ORIGINS)).use(createRoutes({ applyAdmin: { env } }));
}

export const tierRoutes = createTierRoutes();
