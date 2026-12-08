import { route } from '../route.ts';
import { asOfResponse } from '../search/asof.ts';
import { RecallMemoryQuery, parseMemoryLimit } from './model.ts';
import { MEMORY_CONFIDENCE_STRATEGY } from '@/search/memory-confidence.ts';
import { rankMemories } from './rank.ts';
import { invalidAsOf, msAsOf } from './hits.ts';
import { memoryDeps, type MemoryRouteOptions } from './options.ts';

export default route('GET /api/memory/recall', (app, path, options: MemoryRouteOptions = {}) => {
  const { store } = memoryDeps(options);
  return app.get(path, ({ query, set }) => {
    const limit = parseMemoryLimit(query.limit);
    const includeCold = query.includeCold === undefined ? undefined : query.includeCold === 'true' || query.includeCold === '1';
    try {
      const candidates = store.recall(query.q ?? '', limit, { asOf: query.asOf, includeCold });
      const items = rankMemories(candidates, { mode: 'keyword', asOf: query.asOf });
      return { query: query.q ?? '', ...asOfResponse(msAsOf(query.asOf)), total: items.length, confidence: MEMORY_CONFIDENCE_STRATEGY, items };
    } catch (error) {
      return invalidAsOf(set, error);
    }
  }, {
    query: RecallMemoryQuery,
    detail: { tags: ['memory'], menu: { group: 'hidden' }, summary: 'Recall persisted memories by keyword' },
  });
});
