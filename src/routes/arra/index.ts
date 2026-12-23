/**
 * /api/arra/* — the owner's own arra: status, vault share/sync, snapshots, grouped search,
 * hubs joined, retire. Loopback only (see guard.ts). The CLI, MCP tools and skills all call
 * these routes, so the four doors always agree (#3110).
 *
 * No route list here: every route is its own file and routes.gen.ts mounts them. This file only
 * puts the owner check in front of all of them. The hook is local to this instance, so it covers
 * exactly the routes .use()d below it (all of routes.gen.ts) and nothing else on the server.
 */

import { Elysia } from 'elysia';
import { denied, isOwnerRequest, relayedLoginRefusal } from './guard.ts';
import routes from './routes.gen.ts';

export const arraRoutes = new Elysia()
  .onBeforeHandle(({ request, set }) => {
    if (!isOwnerRequest(request)) return denied(set, 403, relayedLoginRefusal(request) ?? '/api/arra is for this machine only; remote nodes use /api/federation');
  })
  .use(routes);
