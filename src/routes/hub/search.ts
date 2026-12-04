/** GET /api/federation/search?q=: shared rows only, ids, titles, scores (node token). */
import { t } from 'elysia';
import { sqlite } from '../../db/index.ts';
import { hubName } from '../../arra/hub.ts';
import { groupedSearch } from '../../arra/search.ts';
import { route } from '../route.ts';
import { nodeOr401 } from './model.ts';

export default route('GET /api/federation/search', (app, path) => app.get(path, async ({ query, request, set }) => {
  const auth = nodeOr401(request, set);
  if ('error' in auth) return auth.error;
  const r = await groupedSearch(sqlite, `shared:${query.q}`, query.limit ? Number(query.limit) : 10);
  return { ok: true, hub: hubName(), query: r.query, groups: r.groups.map((g) => ({ source: g.source, ranking: g.ranking, results: g.results.map(({ snippet: _s, ...hit }) => hit) })) };
}, { query: t.Object({ q: t.String({ minLength: 1 }), limit: t.Optional(t.String()) }), detail: { tags: ['federation'], summary: 'Search shared rows: ids, titles, scores (no bodies)' } }));
