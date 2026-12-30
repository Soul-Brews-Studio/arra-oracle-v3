// The plugin routes behind the store-admin gate (#3388). The routes are one file each and routes.gen.ts lists them; this file lists none.
// Installing, removing, switching or toggling a plugin, and editing the search indexes, change the whole store: admin-only. Every read stays open.
import { Elysia } from 'elysia';
import { storeAdminGate, isRead } from '@/server/store-admin-gate.ts';
import { createRoutes as createGenRoutes, type Options } from './routes.gen.ts';

/** Every write under /api/plugins: install, uninstall, catalog, catalog-switch, indexes (+action, default), :name/state, :name/toggle. */
const PLUGINS_WRITE = /^\/api\/(v1\/)?plugins\/(install|uninstall|catalog(-switch)?(\/|$)|indexes(\/|$)|[^/]+\/(state|toggle)\/?$)/;
export const needsPluginsAdmin = (method: string, pathname: string): boolean => !isRead(method) && PLUGINS_WRITE.test(pathname);

export function createRoutes(options = {} as Options, env?: Record<string, string | undefined>) {
  return new Elysia({ name: 'plugins-store-admin-routes' })
    .use(storeAdminGate('plugins-store-admin', needsPluginsAdmin, env))
    .use(createGenRoutes(options));
}
export type { Options };
