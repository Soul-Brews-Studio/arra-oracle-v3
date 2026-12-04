import { route } from '../route.ts';
import { MemoryTiersQuery, parseMemoryLimit } from './model.ts';
import { memoryDeps, type MemoryRouteOptions } from './options.ts';

export default route('GET /api/memory/tiers', (app, path, options: MemoryRouteOptions = {}) => {
  const { store } = memoryDeps(options);
  return app.get(path, ({ query }) => ({
    strategy: 'heat-based-tiered-salience',
    tiers: ['core', 'warm', 'cold'],
    eviction: 'cold memories are preserved and excluded from ambient recall unless requested',
    ...store.tierSummary(parseMemoryLimit(query.limit, 5, 25)),
  }), {
    query: MemoryTiersQuery,
    detail: { tags: ['memory'], menu: { group: 'hidden' }, summary: 'Summarize core/warm/cold memory tiers' },
  });
});
