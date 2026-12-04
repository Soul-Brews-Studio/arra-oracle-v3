// The settings routes behind their auth guard. The routes are one file each and routes.gen.ts lists them; this
// file lists none. It stays because the guard is folder-wide: onBeforeHandle is local to this instance, so it
// covers exactly the routes used below it (every /api/settings/* route) and nothing else on the server.
import { Elysia } from 'elysia';
import { SESSION_COOKIE_NAME, isAuthenticated } from '../auth/session.ts';
import settingsRouteList from './routes.gen.ts';

export const settingsRoutes = new Elysia()
  .onBeforeHandle(({ server, request, cookie, set }) => {
    const sessionValue = cookie[SESSION_COOKIE_NAME]?.value as string | undefined;
    if (!isAuthenticated(server, request, sessionValue)) {
      set.status = 401;
      return { error: 'Unauthorized', requiresAuth: true };
    }
  })
  .use(settingsRouteList);

export * from './model.ts';
