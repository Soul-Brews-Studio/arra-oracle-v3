import { t } from 'elysia';
import { DB_PATH } from '@/config.ts';
import { isDbLockError } from '@/db/index.ts';
import { documentInventory, filesByType, spaceInventory } from '@/db/cached-inventory.ts';
import type { DocumentInventory } from '@/db/document-inventory.ts';
import { currentTenantId } from '@/middleware/tenant.ts';
import { readEmbedderRuntimeStatus, type EmbedderRuntimeStatus } from '@/vector/embedder-config.ts';
import { handleVectorStats } from '@/server/vector-handlers.ts';
import { createStatsCache, type StatsCache } from './stats-cache.ts';
import { isIndexingNow, statsTenant } from './tenant-stats.ts';
import { withEnvelope } from '../response-envelope.ts';
import { parseSpace, type Space } from '@/arra/space.ts';
import { currentVaultReport } from '@/vault/report.ts';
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
    by_type_files: t.Optional(t.Record(t.String(), t.Number())),
    is_indexing: t.Optional(t.Boolean()),
    indexing: t.Optional(t.Boolean()),
    vector: t.Optional(t.Object({
      enabled: t.Boolean(), count: t.Number(), collection: t.String(),
      collections: t.Optional(t.Array(t.Object({
        key: t.String(), model: t.String(), dims: t.Nullable(t.Number()), rows: t.Nullable(t.Number()),
        primary: t.Boolean(), enabled: t.Boolean(), pending_jobs: t.Number(), error: t.Optional(t.String()),
      }))),
    })),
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

// The document fields, from counts the worker made (src/db/cached-inventory.ts). The two shapes are the ones
// tenantStats() and handleStats() returned while they counted on the server thread: 0.3-10 s per call on a
// 524k-document index, holding every other request (2026-12-07).
function documentFields(inventory: DocumentInventory, tenantId: string | null) {
  const indexing = isIndexingNow();
  return tenantId
    ? { total: inventory.total, total_docs: inventory.total, by_type: inventory.byType, indexing, tenant: { id: tenantId, scope: 'tenant_id' } }
    : { total: inventory.total, by_type: inventory.byType, is_indexing: indexing, database: DB_PATH };
}

function ftsHealth(inventory: DocumentInventory): { status: FtsStatus; indexed: number; missing: number; error?: string } {
  const { total, ftsIndexed: indexed } = inventory;
  if (indexed === null) return { status: 'unavailable', indexed: 0, missing: total, error: inventory.ftsError ?? 'unreadable' };
  const missing = Math.max(0, total - indexed);
  const status: FtsStatus = total === 0 ? 'empty' : indexed === 0 ? 'missing' : missing > 0 ? 'partial' : 'healthy';
  return { status, indexed, missing };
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
    const [all, files] = await Promise.all([statsCached(), filesNow()]);
    const withFiles = files ? { ...all, by_type_files: files } : all;
    return space ? { ...withFiles, ...(await spaceInventory(space, statsTenant())), space } : withFiles;
  }, {
    response: withEnvelope(statsResponseSchema()),
    detail: {
      tags: ['health'],
      menu: { group: 'tools', order: 50 },
      description: 'Returns document inventory and index progress along with vector collection metadata. ?space=self|hub:<name> scopes the document counts.',
      summary: 'Database and vector stats',
    },
  });

  // Files per type, outside the stats cache so a cold first answer without them is not kept: once the count lane has
  // counted (0.6 s), every answer carries them. A cold count never holds the cards back.
  function filesNow(): Promise<Record<string, number> | undefined> {
    return Promise.race([filesByType(statsTenant()).catch(() => undefined), Bun.sleep(150).then(() => undefined)]);
  }

  function statsCached(): Promise<any> { return cacheFor(currentTenantId() ?? 'default').get(async () => {
    try {
      const tenantId = statsTenant();
      const inventory = await documentInventory(tenantId);
      const stats = documentFields(inventory, tenantId);
      const vault = currentVaultReport();
      const vaultRepo = vault.repo;
      const vaultFields = { vault_repo: vaultRepo, vault_path: vault.path, vault_state: vault.state };
      const fts = ftsHealth(inventory);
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
