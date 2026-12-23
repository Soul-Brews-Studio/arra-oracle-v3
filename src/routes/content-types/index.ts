// The content-type routes as the server mounts them: the types are one registry for every space, so a write asks for a store admin
// (src/server/store-admin.ts) and a read stays open. routes.gen.ts lists the routes; this file lists none. The MCP tool oracle_type_set
// calls its route in-process, without this gate: src/mcp/member-policy.ts judges those callers.
import { Elysia } from 'elysia';
import { isRead, storeAdminGate } from '@/server/store-admin-gate.ts';
import { WITH_LISTED_ORIGINS } from '@/server/store-admin.ts';
import routes from './routes.gen.ts';

const TYPES = /^\/api\/(v1\/)?content-types(\/|$)/;
export const needsTypesAdmin = (method: string, pathname: string): boolean => !isRead(method) && TYPES.test(pathname);

export const contentTypesRoutes = new Elysia().use(storeAdminGate('content-types-store-admin', needsTypesAdmin, undefined, WITH_LISTED_ORIGINS)).use(routes);
