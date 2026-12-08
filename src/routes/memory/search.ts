import { route } from '../route.ts';
import { candidatePoolSize } from '@/search/retrieve-depth.ts';
import { asOfResponse } from '../search/asof.ts';
import { SemanticMemoryQuery, parseMemoryLimit } from './model.ts';
import { MEMORY_CONFIDENCE_STRATEGY } from '@/search/memory-confidence.ts';
import { rankMemories } from './rank.ts';
import { entityScoreFromHit, mergeHits, msAsOf } from './hits.ts';
import { memoryDeps, type MemoryRouteOptions } from './options.ts';

export default route('GET /api/memory/search', (app, path, options: MemoryRouteOptions = {}) => {
  const { store, vectorIndex } = memoryDeps(options);
  return app.get(path, async ({ query, set }) => {
    if (!query.q?.trim()) {
      set.status = 400;
      return { success: false, error: 'Missing query parameter: q', results: [] };
    }
    const limit = parseMemoryLimit(query.limit);
    try {
      msAsOf(query.asOf);
      const candidateLimit = candidatePoolSize(limit);
      const hits = await vectorIndex.search(query.q, candidateLimit);
      const records = store.getByIds(hits.map((hit) => hit.memoryId), { asOf: query.asOf });
      const merged = mergeHits(hits, records);
      const scores = new Map(hits.map((hit) => [hit.memoryId, hit.score]));
      const entityScores = new Map(hits.map((hit) => [hit.memoryId, entityScoreFromHit(hit)]));
      const results = rankMemories(merged, {
        mode: 'semantic',
        asOf: query.asOf,
        score: (memory) => scores.get(memory.id),
        entityScore: (memory) => entityScores.get(memory.id),
      }).slice(0, limit);
      return {
        success: true, query: query.q, ...asOfResponse(msAsOf(query.asOf)), total: results.length,
        confidence: MEMORY_CONFIDENCE_STRATEGY,
        ranking: { strategy: 'valid_time_confidence_heat_entity_match', candidatePool: candidateLimit },
        results,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'memory vector search failed';
      set.status = message.includes('valid-time') ? 400 : 503;
      return { success: false, error: message, results: [] };
    }
  }, {
    query: SemanticMemoryQuery,
    detail: { tags: ['memory'], menu: { group: 'hidden' }, summary: 'Search memories by vector similarity' },
  });
});
