// The feed routes behind the session check: every route in routes.gen.ts answers 401 to a caller that is not
// authenticated. No route list here: the routes are routes.gen.ts.
import { Elysia } from 'elysia';
import { SESSION_COOKIE_NAME, isAuthenticated } from '../auth/session.ts';
import routes from './routes.gen.ts';

export const feedRoutes = new Elysia()
  .onBeforeHandle(({ server, request, cookie, set }) => {
    const sessionValue = cookie[SESSION_COOKIE_NAME]?.value as string | undefined;
    if (!isAuthenticated(server, request, sessionValue)) {
      set.status = 401;
      return { error: 'Unauthorized', requiresAuth: true };
    }
  })
  .use(routes);

export * from './model.ts';
