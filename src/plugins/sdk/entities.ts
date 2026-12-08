/**
 * `host.entities` (#3153): the entity-link signal search ranks with. `signals` is `entitySignalsForCandidates`
 * (src/search/entity-ranking.ts) over `oracle_entity_links` with the query's acronyms expanded first, exactly what
 * `GET /api/memory/fanout` does; `boost` is `applyVectorEntityBoost` (src/routes/vector/entity-boost.ts), what
 * `GET /api/vector/search` does. The table stays core's: a plugin gets answers, never rows.
 */
import { currentTenantId } from '@/middleware/tenant.ts';
import type { HostEntities } from './types.ts';

export function createHostEntities(): HostEntities {
  return {
    signals: async (ids, query, opts) => {
      const [{ sqlite }, ranking, acronyms] = await Promise.all([import('@/db/index.ts'), import('@/search/entity-ranking.ts'), import('@/search/acronyms.ts')]);
      const tenant = opts?.tenant === undefined ? currentTenantId() : opts.tenant ?? undefined;
      return ranking.entitySignalsForCandidates(sqlite, ids, acronyms.augmentQueryWithAcronyms(query), tenant);
    },
    boost: async (hits, query) => {
      const [{ sqlite }, boost] = await Promise.all([import('@/db/index.ts'), import('@/routes/vector/entity-boost.ts')]);
      return boost.applyVectorEntityBoost(sqlite, hits as never, query, { tenantId: currentTenantId() }) as never;
    },
  };
}
