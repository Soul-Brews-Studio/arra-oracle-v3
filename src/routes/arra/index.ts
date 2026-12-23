/**
 * /api/arra/* — the owner's own arra: status, vault share/sync, snapshots, grouped search,
 * hubs joined, retire. Loopback only, and a write takes more than that (see guard.ts). The CLI, MCP tools and skills all call
 * these routes, so the four doors always agree (#3110).
 *
 * No route list here: every route is its own file and routes.gen.ts mounts them. This file only
 * puts the owner check in front of all of them. The hook is local to this instance, so it covers
 * exactly the routes .use()d below it (all of routes.gen.ts) and nothing else on the server.
 */

import { Elysia } from 'elysia';
import { denied, isOwnerRequest, pageRefusal, writeRefusal } from './guard.ts';
import routes from './routes.gen.ts';

/** Their body says whether it is a write, and a hook must not take the body (tests/build/no-hook-takes-parsed-body.test.ts): these two ask writeRefusal themselves. */
const ACTION_DOORS = new Set(['/api/arra/vault', '/api/arra/hub']);

/** A GET that does something: it asks every machine of the tailnet. */
const ASKS_AROUND = '/api/arra/discover';

export const arraRoutes = new Elysia()
  .onBeforeHandle(({ request, path, set }) => {
    if (!isOwnerRequest(request)) return denied(set, 403, '/api/arra is for this machine only; remote nodes use /api/federation');
    const reads = /^(GET|HEAD|OPTIONS)$/i.test(request.method) && path !== ASKS_AROUND;
    const refused = (reads ? null : pageRefusal(request)) ?? (ACTION_DOORS.has(path) ? null : writeRefusal(request));
    if (refused) return denied(set, refused.status, refused.error);
  })
  .use(routes);
