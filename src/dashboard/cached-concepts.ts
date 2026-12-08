// The dashboard's concept totals, remembered per tenant and never counted on the server thread: the first call
// answers `counting` and starts the count on the worker, later calls get the last count, and a stale one is
// recounted once in the background (src/db/background-count.ts). Concept totals move slowly, so ten minutes of
// staleness costs nothing. ORACLE_DASHBOARD_CONCEPTS_TTL_MS overrides it (0 recounts on every call).
import { sqlite } from '../db/index.ts';
import { backgroundCached, countOnWorker } from '../db/background-count.ts';
import { countDashboardConcepts, type ConceptTotals } from './concept-counts.ts';

const TTL_MS = Number(process.env.ORACLE_DASHBOARD_CONCEPTS_TTL_MS ?? 10 * 60_000);
const cache = new Map<string, { at: number; value: ConceptTotals; refreshing?: boolean }>();

export function cachedDashboardConcepts(tenantId: string, now = Date.now()): ConceptTotals {
  return backgroundCached({
    cache, key: tenantId, ttlMs: TTL_MS, now, sqlite,
    pending: { total: 0, top: [], counting: true },
    countHere: () => countDashboardConcepts(sqlite, tenantId),
    countThere: () => countOnWorker<ConceptTotals>('dashboardConcepts', sqlite, tenantId),
  });
}
