/** GET /api/arra/graph: the memory graph — #3110 graph view. */
import { t } from 'elysia';
import { sqlite } from '../../db/index.ts';
import { documentInventory, sourceInventory } from '../../db/cached-inventory.ts';
import { buildGraph } from '../../arra/graph.ts';
import { SELF } from '../../arra/status.ts';
import { currentTenantId } from '../../middleware/tenant.ts';
import { statsTenant } from '../health/tenant-stats.ts';
import { route } from '../route.ts';
import { failed } from './guard.ts';

// The drawn documents are an index walk (src/arra/graph.ts graphQuery). The two numbers around them, how many were
// left out and which sources exist, walked every document on the server thread (0.2-0.5 s per tab); they come from
// the count worker's cache, the same counts /api/stats and the space switcher use. With a source picked, "left out"
// counts that source's live documents.
export default route('GET /api/arra/graph', (app, path) => app.get(path, async ({ query, set }) => {
  try {
    const source = query.source || undefined;
    const [inventory, bySource] = await Promise.all([documentInventory(statsTenant()), sourceInventory(currentTenantId() ?? 'default')]);
    const total = source ? (bySource[source === SELF ? SELF : source] ?? 0) : inventory.total;
    const graph = buildGraph(sqlite, { source, limit: query.limit ? Number(query.limit) : undefined, total, sources: Object.keys(bySource).sort() });
    return { ok: true, ...graph };
  } catch (error) { return failed(set, error); }
}, {
  query: t.Object({ source: t.Optional(t.String()), limit: t.Optional(t.String()) }),
  detail: { tags: ['arra'], summary: 'Memory graph: documents, concepts, sources, vaults, nodes, RETIRED rows' },
}));
