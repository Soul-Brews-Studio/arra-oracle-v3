/**
 * /api/federation/* on a hub — the door other nodes use (#3110 step 4). The routes are one file
 * each (routes.gen.ts mounts them; model.ts holds what they share). This file has no route list: it only puts
 * the private-address check in front of every one of them. The hook is local to this instance, so it
 * covers exactly the routes .use()d below it and nothing else on the server.
 */

import { Elysia } from 'elysia';
import { recordKnock } from '../../arra/door-log.ts';
import { denied, isPrivateRequest } from '../arra/guard.ts';
import routes from './routes.gen.ts';

export const hubRoutes = new Elysia()
  .onBeforeHandle(({ request, set }) => {
    if (!isPrivateRequest(request)) {
      recordKnock('outside');
      return denied(set, 403, 'hub door is open to tailnet and LAN addresses only');
    }
  })
  .use(routes);
