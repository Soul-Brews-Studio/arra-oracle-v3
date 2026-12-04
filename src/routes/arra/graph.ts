/** GET /api/arra/graph: the memory graph — #3110 graph view. */
import { t } from 'elysia';
import { sqlite } from '../../db/index.ts';
import { buildGraph } from '../../arra/graph.ts';
import { route } from '../route.ts';
import { failed } from './guard.ts';

export default route('GET /api/arra/graph', (app, path) => app.get(path, ({ query, set }) => {
  try { return { ok: true, ...buildGraph(sqlite, { source: query.source || undefined, limit: query.limit ? Number(query.limit) : undefined }) }; }
  catch (error) { return failed(set, error); }
}, {
  query: t.Object({ source: t.Optional(t.String()), limit: t.Optional(t.String()) }),
  detail: { tags: ['arra'], summary: 'Memory graph: documents, concepts, sources, vaults, nodes, RETIRED rows' },
}));
