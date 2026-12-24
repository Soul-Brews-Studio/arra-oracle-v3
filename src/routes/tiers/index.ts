// The tier routes as the server mounts them: the tier list is one for every space, so a write asks for a store admin (src/server/store-admin.ts)
// before the body is read, except the ones named in OPEN. Of those, resolve.ts asks when it is no dry run and move.ts when the note would be shared;
// they have the body. The MCP tier tools call routes.gen.ts in-process, without the gate and the option: src/mcp/member-policy.ts and move.ts judge
// those callers.
import { Elysia } from 'elysia';
import { isRead, storeAdminGate } from '@/server/store-admin-gate.ts';
import { WITH_LISTED_ORIGINS } from '@/server/store-admin.ts';
import { createRoutes } from './routes.gen.ts';

const TIERS = /^\/api\/(v1\/)?tiers(\/|$)/;
const OPEN = /^POST \/api\/(v1\/)?tiers\/(resolve|move|tool\/[^/]+)\/?$/i;
export const needsTiersAdmin = (method: string, pathname: string): boolean => !isRead(method) && TIERS.test(pathname) && !OPEN.test(`${method} ${pathname}`);

export function createTierRoutes(env?: Record<string, string | undefined>) {
  return new Elysia().use(storeAdminGate('tiers-store-admin', needsTiersAdmin, env, WITH_LISTED_ORIGINS)).use(createRoutes({ applyAdmin: { env } }));
}

export const tierRoutes = createTierRoutes();
