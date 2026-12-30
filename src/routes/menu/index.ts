// The menu routes as the server mounts them: the menu is one for the whole server, so every write asks for a store admin
// (src/server/store-admin.ts) and every read stays open. routes.gen.ts lists the routes; this file lists none. The MCP tool oracle_menu_set
// calls its route in-process, without this gate: src/mcp/member-policy.ts judges those callers.
import { Elysia } from 'elysia';
import { isRead, storeAdminGate } from '@/server/store-admin-gate.ts';
import { WITH_LISTED_ORIGINS } from '@/server/store-admin.ts';
import { createRoutes, type Options } from './routes.gen.ts';

const MENU = /^\/api\/(v1\/)?menu(\/|$)/;
export const needsMenuAdmin = (method: string, pathname: string): boolean => !isRead(method) && MENU.test(pathname);

export function createMenuRoutes(options = {} as Options, env?: Record<string, string | undefined>) {
  return new Elysia().use(storeAdminGate('menu-store-admin', needsMenuAdmin, env, WITH_LISTED_ORIGINS)).use(createRoutes(options));
}
