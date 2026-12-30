/** GET /api/vector/fanout: fan a vector query out across configured collections/backends. */
import { ensureVectorStoreConnected, getEmbeddingModels } from '@/vector/factory.ts';
import { queryFanout } from '@/vector/fanout-query.ts';
import { stableCacheKey } from '@/vector/query-cache.ts';
import { route } from '../route.ts';
import { cacheTenant, tenantFilterHits, tenantFilterQueryResult } from './tenant-filter-hits.ts';
import { FanoutQuery } from './model.ts';
import {
  activeFanoutConfig,
  fanoutCacheOf,
  requestedBackends,
  resolveStrategy,
  sanitize,
  withSupersedeStatus,
  type FanoutEndpointOptions,
} from './fanout-model.ts';

export default route('GET /api/vector/fanout', (app, path, options: FanoutEndpointOptions = {}) => {
  const endpointCache = fanoutCacheOf(options);
  const getFanoutConfig = options.getFanoutConfig ?? activeFanoutConfig;
  return app.get(
    path,
    async ({ query, set }) => {
      if (!query.q) {
        set.status = 400;
        return { error: 'Missing query parameter: q' };
      }
      const q = sanitize(query.q);
      if (!q) {
        set.status = 400;
        return { error: 'Invalid query: empty after sanitization' };
      }

      const models = options.getModels?.() ?? getEmbeddingModels();
      const fanoutConfig = getFanoutConfig();
      const strategy = resolveStrategy(query.strategy, fanoutConfig?.strategy);
      const backends = requestedBackends(query.fanout, models, fanoutConfig?.fanout);
      const limit = Math.min(100, Math.max(1, parseInt(query.limit ?? '20')));
      if (backends.length === 0) return { query: q, strategy, backends, results: [], errors: {} };

      const cacheKey = stableCacheKey({ q, backends, limit, strategy, type: query.type ?? 'all', tenant: cacheTenant() });
      if (query.cache !== 'false') {
        const cached = endpointCache.get(cacheKey);
        if (cached) return withSupersedeStatus({ ...(cached as Record<string, unknown>), cached: true });
      }

      const where = query.type && query.type !== 'all' ? { type: query.type } : undefined;
      const targets = await Promise.all(backends.map(async (key) => {
        const store = await (options.getStore?.(key, models) ?? ensureVectorStoreConnected(key, models));
        // filter each store's raw answer while its metadata (a tenant tag) is still there (#3383)
        return { key, store: { query: async (...a: Parameters<typeof store.query>) => tenantFilterQueryResult(await store.query(...a)) } };
      }));
      const fanned = await queryFanout({ text: q, limit, strategy, where, targets });
      const result = { query: q, ...fanned, results: tenantFilterHits(fanned.results, (hit) => hit.id) };
      if (query.cache !== 'false') endpointCache.set(cacheKey, result);
      return withSupersedeStatus(result);
    },
    {
      query: FanoutQuery,
      detail: {
        tags: ['vector'],
        menu: { group: 'hidden' },
        summary: 'Fan out vector search across configured collections/backends',
      },
    },
  );
});
