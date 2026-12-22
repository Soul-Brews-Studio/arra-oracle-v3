// The settings routes behind their auth guard and the store-admin gate. The routes are one file each and routes.gen.ts lists them; this
// file lists none. It stays because the guard is folder-wide: onBeforeHandle is local to this instance, so it
// covers exactly the routes used below it (every /api/settings/* route) and nothing else on the server.
// Settings are store-wide (the disabled tools, the auth switch): a write is admin-only (#3388), a read stays open to the guard's callers.
import { Elysia } from 'elysia';
import { storeAdminGate, isRead } from '@/server/store-admin-gate.ts';
import { SESSION_COOKIE_NAME, isAuthenticated } from '../auth/session.ts';
import { DEFAULT_TENANT_ID, tenantIdFromHeaders } from '@/middleware/tenant.ts';
import settingsRouteList from './routes.gen.ts';

const SETTINGS = /^\/api\/(v1\/)?settings(\/|$)/;
const OWN_SETTINGS = /^\/api\/(v1\/)?settings\/?$/;

/** The space a request names (header or API key), or the default space. A bad header is no space: the tenant layer answers it 400. */
function namedSpace(request: Request): string {
  try { return tenantIdFromHeaders(request.headers) ?? DEFAULT_TENANT_ID; } catch { return DEFAULT_TENANT_ID; }
}

/**
 * Every settings write is store-wide (the tool switch) except POST /api/settings/: it writes the password, auth switch and locale of the
 * space the request names. A named space keeps control of its own; the default space is the owner's and needs an admin.
 */
export const needsSettingsAdmin = (method: string, pathname: string, request?: Request): boolean => {
  if (isRead(method) || !SETTINGS.test(pathname)) return false;
  if (request && OWN_SETTINGS.test(pathname) && method.toUpperCase() === 'POST') return namedSpace(request) === DEFAULT_TENANT_ID;
  return true;
};

export function createSettingsRoutes(env?: Record<string, string | undefined>) {
  return new Elysia()
    .use(storeAdminGate('settings-store-admin', needsSettingsAdmin, env))
    .onBeforeHandle(({ server, request, cookie, set }) => {
      const sessionValue = cookie[SESSION_COOKIE_NAME]?.value as string | undefined;
      if (!isAuthenticated(server, request, sessionValue)) {
        set.status = 401;
        return { error: 'Unauthorized', requiresAuth: true };
      }
    })
    .use(settingsRouteList);
}

export const settingsRoutes = createSettingsRoutes();

export * from './model.ts';
