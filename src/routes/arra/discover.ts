/**
 * GET /api/arra/discover: hub work for the box owner (#3110 step 4); the logic is hubAction in hub-actions.ts. A GET, but the server sends a request to
 * every machine it is given, or to the whole tailnet, for it: so it asks for what a write asks for.
 */
import { t } from 'elysia';
import { route } from '../route.ts';
import { denied, pageRefusal, writeRefusal } from './guard.ts';
import { run } from './hub-actions.ts';

const discover = run('discover');

export default route('GET /api/arra/discover', (app, path) => app.get(path, async ({ query, request, set }) => {
  const refused = pageRefusal(request) ?? writeRefusal(request);
  return refused ? denied(set, refused.status, refused.error) : await discover({ query, set });
}, { query: t.Object({ port: t.Optional(t.String()), hosts: t.Optional(t.String()) }), detail: { tags: ['arra'], summary: 'Find hubs on the tailnet' } }));
