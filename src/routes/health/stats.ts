import { t } from 'elysia';
import { DB_PATH } from '../../config.ts';
import { isDbLockError, sqlite } from '../../db/index.ts';
import { currentTenantId } from '../../middleware/tenant.ts';
import { readEmbedderRuntimeStatus, type EmbedderRuntimeStatus } from '../../vector/embedder-config.ts';
import { handleStats } from '../../server/handlers.ts';
import { handleVectorStats } from '../../server/vector-handlers.ts';
import { createStatsCache, type StatsCache } from './stats-cache.ts';
import { statsTenant, tenantStats } from './tenant-stats.ts';
import { withEnvelope } from '../response-envelope.ts';
import { parseSpace, type Space } from '../../arra/space.ts';
import { currentVaultReport } from '../../vault/report.ts';
import { route } from '../route.ts';

type VectorStats = Awaited<ReturnType<typeof handleVectorStats>>;
type StatsEndpointOptions = { vectorStats?: () => Promise<VectorStats>; embedderRuntime?: () => Promise<EmbedderRuntimeStatus>; cache?: StatsCache<any> };
type FtsStatus = 'healthy' | 'empty' | 'missing' | 'partial' | 'unavailable';
type VectorStatus = 'ok' | 'degraded' | 'down';

const fallbackVector = { vector: { enabled: false, count: 0, collection: 'oracle_knowledge' } };

function statsResponseSchema() {
  return t.Object({
    total: t.Optional(t.Number()),
    total_docs: t.Optional(t.Number()),
    by_type: t.Record(t.String(), t.Number()),
    is_indexing: t.Optional(t.Boolean()),
    indexing: t.Optional(t.Boolean()),
    vector: t.Optional(t.Object({ enabled: t.Boolean(), count: t.Number(), collection: t.String() })),
    vector_status: t.Optional(t.Union([t.Literal('ok'), t.Literal('degraded'), t.Literal('down')])),
    vector_error: t.Optional(t.String()),
    vector_reason: t.Optional(t.String()),
    embedder_provider: t.Optional(t.String()),
    fts: t.Optional(t.Object({ status: t.String(), indexed: t.Number(), missing: t.Number(), error: t.Optional(t.String()) })),
    fts_status: t.Optional(t.String()),
    fts_indexed: t.Optional(t.Number()),
    database: t.Optional(t.String()),
    vault_repo: t.Optional(t.Nullable(t.String())),
    vault_path: t.Optional(t.Nullable(t.String())),
    vault_state: t.Optional(t.String()),
    tenant: t.Optional(t.Object({ id: t.String(), scope: t.String() })),
    error: t.Optional(t.String()),
  });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function totalDocs(stats: Record<string, unknown>): number {
  const total = stats.total_docs ?? stats.total;
  return typeof total === 'number' && Number.isFinite(total) ? total : 0;
}

function ftsIndexedCount(): number {
  const tenantId = statsTenant();
  if (!tenantId) {
    // the shadow table's row count, read from its c0 index, instead of walking every FTS row's text
    return (sqlite.prepare('SELECT COUNT(*) AS count FROM oracle_fts_content').get() as { count: number }).count;
  }
  // Walk the tenant's documents by index and probe the FTS id index (0042); never scan oracle_fts.
  // The old JOIN with COALESCE(tenant_id, 'default') read every FTS row and its text: 3-9 s on a
  // 3.8 GB hub (328k docs), on the main thread, on every Studio page load. Now 5 ms for 2,630 docs.
  // tenant_id is NOT NULL DEFAULT 'default' (schema.ts), so a plain = can use idx_documents_tenant.
  return (sqlite.prepare(`
    SELECT COUNT(*) AS count FROM oracle_documents d
    WHERE d.tenant_id = ? AND EXISTS (SELECT 1 FROM oracle_fts_content c WHERE c.c0 = d.id)
  `).get(tenantId) as { count: number }).count;
}

function readFtsHealth(total: number): { status: FtsStatus; indexed: number; missing: number; error?: string } {
  try {
    const indexed = ftsIndexedCount();
    const missing = Math.max(0, total - indexed);
    const status: FtsStatus = total === 0 ? 'empty' : indexed === 0 ? 'missing' : missing > 0 ? 'partial' : 'healthy';
    return { status, indexed, missing };
  } catch (error) {
    return { status: 'unavailable', indexed: 0, missing: total, error: errorMessage(error) };
  }
}

function vectorStatus(stats: VectorStats): VectorStatus {
  const engines = stats.vectors ?? [];
  if (!engines.length) return stats.vector.enabled ? 'ok' : 'down';
  const enabled = engines.filter((engine) => engine.enabled).length;
  return enabled === engines.length ? 'ok' : enabled === 0 ? 'down' : 'degraded';
}

export default route('GET /api/stats', (app, path, options: StatsEndpointOptions = {}) => {
  const readVectorStats = options.vectorStats ?? handleVectorStats;
  // Short TTL + in-flight collapsing. Every field below is a live probe, the
  // Studio calls this on each page load, and the server is single-threaded.
  // ORACLE_STATS_CACHE_TTL_MS=0 disables it. See #2843.
  // One cache per tenant: a shared cache served the first tenant's counts to every other (#3110).
  const caches = new Map<string, StatsCache<any>>();
  const cacheFor = (tenant: string): StatsCache<any> => {
    let c = caches.get(tenant);
    if (!c) { c = tenant === 'default' && options.cache ? options.cache : createStatsCache<any>(); caches.set(tenant, c); }
    return c;
  };
  return app.get(path, async ({ query }): Promise<any> => {
    // ?space= (Studio space switcher, #3110): the document counts for that space only. Without it
    // the Overview cards showed every space's total whatever was picked.
    const space = parseSpaceOrNull((query as { space?: string })?.space);
    const all = await statsCached();
    return space ? { ...all, ...spaceCounts(sqlite, space), space } : all;
  }, {
    response: withEnvelope(statsResponseSchema()),
    detail: {
      tags: ['health'],
      menu: { group: 'tools', order: 50 },
      description: 'Returns document inventory and index progress along with vector collection metadata. ?space=self|hub:<name> scopes the document counts.',
      summary: 'Database and vector stats',
    },
  });

  function statsCached(): Promise<any> { return cacheFor(currentTenantId() ?? 'default').get(async () => {
    try {
      const stats = tenantStats() ?? handleStats(DB_PATH);
      const vault = currentVaultReport();
      const vaultRepo = vault.repo;
      const vaultFields = { vault_repo: vaultRepo, vault_path: vault.path, vault_state: vault.state };
      const fts = readFtsHealth(totalDocs(stats));
      const embedder = await (options.embedderRuntime?.() ?? readEmbedderRuntimeStatus());
      const embedderFields = { embedder_provider: embedder.provider, ...(embedder.reason ? { vector_reason: embedder.reason } : {}) };
      try {
        const vectorStats = await readVectorStats();
        const status = embedder.status === 'degraded' ? 'degraded' : vectorStatus(vectorStats);
        return { ...stats, ...vectorStats, vector_status: status, ...embedderFields, fts, fts_status: fts.status, fts_indexed: fts.indexed, ...vaultFields };
      } catch (error) {
        const status = embedder.status === 'degraded' ? 'degraded' : 'down';
        return { ...stats, ...fallbackVector, vector_status: status, vector_error: errorMessage(error), ...embedderFields, fts, fts_status: fts.status, fts_indexed: fts.indexed, ...vaultFields };
      }
    } catch (err) {
      if (isDbLockError(err)) return { total_docs: 0, by_type: {}, indexing: true, error: 'db temporarily unavailable' };
      throw err;
    }
  }); }
});

function parseSpaceOrNull(raw: string | undefined): Space | null {
  try { return parseSpace(raw); } catch { return null; }
}

/** total_docs + by_type for one space (same rule as sourceOf: hub:* origins vs everything else). */
function spaceCounts(db: typeof sqlite, space: Space) {
  const where = space === 'self' ? "(origin IS NULL OR origin NOT LIKE 'hub:%')" : 'origin = ?';
  const rows = db.query(`SELECT type, count(*) AS n FROM oracle_documents WHERE superseded_by IS NULL AND ${where} GROUP BY type`)
    .all(...(space === 'self' ? [] : [space])) as Array<{ type: string; n: number }>;
  const by_type = Object.fromEntries(rows.map((r) => [r.type, r.n]));
  const total = rows.reduce((t, r) => t + r.n, 0);
  return { total, total_docs: total, by_type };
}
