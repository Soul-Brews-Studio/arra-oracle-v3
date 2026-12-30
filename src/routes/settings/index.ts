// The settings routes behind their auth guard and the store-admin gate. The routes are one file each and routes.gen.ts lists them; this
// file lists none. It stays because the guard is folder-wide: onBeforeHandle is local to this instance, so it
// covers exactly the routes used below it (every /api/settings/* route) and nothing else on the server.
// Settings are store-wide (the disabled tools, the auth switch): a write is admin-only (#3388), a read stays open to the guard's callers.
import { Elysia } from 'elysia';
import { storeAdminGate, isRead } from '@/server/store-admin-gate.ts';
import { getScopedSetting } from '@/db/scoped-settings.ts';
import { SESSION_COOKIE_NAME, isAuthenticated, verifySessionToken } from '../auth/session.ts';
import { holdsMasterToken } from '@/middleware/all-spaces.ts';
import { DEFAULT_TENANT_ID, TENANT_API_KEY_HEADER, TENANT_TOKEN_HEADER, parseTenantApiKeys, parseTenantTokens, tenantIdFromHeaders, validateTenantToken } from '@/middleware/tenant.ts';
import settingsRouteList from './routes.gen.ts';

type Env = Record<string, string | undefined>;
const SETTINGS = /^\/api\/(v1\/)?settings(\/|$)/;
const OWN_SETTINGS = /^\/api\/(v1\/)?settings\/?$/;

/** The space a request names (header or API key), or the default space. A bad header is no space: the tenant layer answers it 400. */
function namedSpace(request: Request): string {
  try { return tenantIdFromHeaders(request.headers) ?? DEFAULT_TENANT_ID; } catch { return DEFAULT_TENANT_ID; }
}

/** Signed in to a space whose sign-in lock is on: the session its own password (or a passkey) gave. Asked inside the space's tenant context. */
function signedInToLocked(headers: Headers, space: string): boolean {
  const session = headers.get('cookie')?.match(/(?:^|;\s*)oracle_session=([^;]+)/)?.[1];
  return !!session && getScopedSetting('auth_enabled') === 'true' && verifySessionToken(session, space);
}

/** The request shows the token, the API key or the session of this one space. A space that has none has nobody to show it: its settings are the admin's. */
function showsOwnCredential({ headers }: Request, space: string, env: Env): boolean {
  try {
    if (signedInToLocked(headers, space)) return true;
    const tokens = parseTenantTokens(env.ORACLE_TENANT_TOKENS ?? '');
    if (tokens[space] && headers.get(TENANT_TOKEN_HEADER)?.trim()) { validateTenantToken(headers, space, tokens); return true; }
    const key = headers.get(TENANT_API_KEY_HEADER)?.trim(); // asked alone: beside a space's name a wrong key says nothing
    return !!key && !!parseTenantApiKeys(env.ORACLE_TENANT_API_KEYS ?? '')[space] && tenantIdFromHeaders(new Headers({ [TENANT_API_KEY_HEADER]: key })) === space;
  } catch { return false; }
}

/**
 * Every settings write is store-wide (the tool switch) except POST /api/settings/: it writes the password, auth switch and locale of the
 * space the request names. A named space keeps control of its own with its token, its API key or its sign-in; anything else needs an admin.
 */
export const needsSettingsAdmin = (method: string, pathname: string, request?: Request, env: Env = process.env): boolean => {
  if (isRead(method) || !SETTINGS.test(pathname)) return false;
  if (request && OWN_SETTINGS.test(pathname) && method.toUpperCase() === 'POST') {
    const space = namedSpace(request);
    return space === DEFAULT_TENANT_ID || !showsOwnCredential(request, space, env);
  }
  return true;
};

export function createSettingsRoutes(env?: Record<string, string | undefined>) {
  return new Elysia()
    .use(storeAdminGate('settings-store-admin', (method, path, request) => needsSettingsAdmin(method, path, request, env), env))
    .onBeforeHandle(({ server, request, cookie, set }) => {
      const sessionValue = cookie[SESSION_COOKIE_NAME]?.value as string | undefined;
      // The owner's token repairs a space whose password is lost. A login does not: it reads and writes behind the lock like anybody.
      if (!holdsMasterToken(request.headers, env) && !isAuthenticated(server, request, sessionValue)) {
        set.status = 401;
        return { error: 'Unauthorized', requiresAuth: true };
      }
    })
    .use(settingsRouteList);
}

export const settingsRoutes = createSettingsRoutes();

export * from './model.ts';
