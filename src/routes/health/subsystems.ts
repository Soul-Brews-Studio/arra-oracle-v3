import { DB_PATH } from '@/config.ts';
import { isDbLockError, sqlite } from '@/db/index.ts';
import { withBusyTimeout } from '@/db/busy-timeout.ts';
import { cachedFtsCounts } from '@/db/fts-counts.ts';
import { getEmbedderRuntimeStatus, resolveEmbeddingProviderSelection, type EmbedderRuntimeStatus, type EmbeddingProviderSelection } from '@/vector/embedder-config.ts';
import { getDetectedEmbeddingProviders, type DetectedEmbeddingProvider } from '@/vector/provider-detection.ts';
import { cachedEntityCoverageStats, type EntityCoverageStats } from '@/search/entity-coverage.ts';
import type { VectorBackendHealth } from '@/vector/health.ts';
import type { VectorRuntimeStatus } from '@/vector/runtime-status.ts';
import type { VectorServerHealth } from './vector-server.ts';

type DbStatus = { status: 'connected' } | { status: 'error'; error: string };
type CanonicalSubsystemName = 'backend' | 'database' | 'fts' | 'vector' | 'embedder' | 'entities' | 'mcp' | 'plugins';
export type HealthStatusEnum = 'healthy' | 'starting' | 'degraded' | 'down';
export type EmbeddingProviderDetection = { checkedAt?: string; providers: DetectedEmbeddingProvider[] };
export type EmbeddingProviderProbe = () => Promise<EmbeddingProviderDetection>;
export type { EmbeddingProviderSelection };

export type HealthSubsystem = {
  status: HealthStatusEnum;
  label: string;
  detail: string;
  critical: boolean;
  checkedAt?: string;
  data?: Record<string, unknown>;
};

type CanonicalHealthSubsystems = Record<CanonicalSubsystemName, HealthSubsystem>;
export type HealthSubsystems = CanonicalHealthSubsystems & {
  db: HealthSubsystem;
  plugin: HealthSubsystem;
};

function err(error: unknown): string { return error instanceof Error ? error.message : String(error); }

export async function buildHealthSubsystems(input: {
  dbStatus: DbStatus;
  vector: VectorBackendHealth;
  vectorServer: VectorServerHealth;
  vectorRuntime: VectorRuntimeStatus;
  pluginStatus: 'ok' | 'degraded';
  pluginCount: number;
  toolCount: number;
  uptimeSeconds: number;
  embeddingProviders?: EmbeddingProviderProbe;
  embeddingProviderSelection?: EmbeddingProviderSelection;
  embedderStatus?: EmbedderRuntimeStatus;
  entityCoverage?: EntityCoverageStats;
}): Promise<HealthSubsystems> {
  return withAliases({
    backend: backendSubsystem(input.uptimeSeconds),
    database: databaseSubsystem(input.dbStatus),
    fts: ftsSubsystem(input.dbStatus),
    vector: vectorSubsystem(input.vector, input.vectorServer, input.vectorRuntime),
    embedder: await embedderSubsystem(input.embeddingProviders, input.vector, input.embeddingProviderSelection, input.embedderStatus),
    entities: entityCoverageSubsystem(input.entityCoverage ?? cachedEntityCoverageStats()),
    mcp: mcpSubsystem(input.toolCount),
    plugins: pluginSubsystem(input.pluginStatus, input.pluginCount),
  });
}

export function drainingSubsystems(): HealthSubsystems {
  const item = (label: string) => down(label, 'server is draining requests');
  return withAliases({
    backend: item('backend reachable'), database: item('database writable'),
    fts: item('FTS healthy'), vector: item('vector backend'),
    embedder: item('embedder reachable'), entities: item('entity sidecar coverage'), mcp: item('MCP launchable'),
    plugins: item('plugins loaded'),
  });
}

export function rollupHealthStatus(subsystems: HealthSubsystems): HealthStatusEnum {
  const values = Object.values(subsystems);
  if (values.some((item) => item.critical && item.status === 'down')) return 'down';
  if (values.some((item) => item.critical && item.status === 'starting')) return 'starting';
  if (values.some((item) => item.status !== 'healthy')) return 'degraded';
  return 'healthy';
}

function withAliases(subsystems: CanonicalHealthSubsystems): HealthSubsystems {
  return { ...subsystems, db: subsystems.database, plugin: subsystems.plugins };
}

function backendSubsystem(uptimeSeconds: number): HealthSubsystem {
  return {
    status: 'healthy', label: 'backend reachable', critical: true,
    detail: `HTTP API responding; uptime ${Math.round(uptimeSeconds)}s`,
    data: { uptimeSeconds },
  };
}

// The write probe takes SQLite's write lock. Behind an indexer's write it used to wait out the connection's 5 s
// busy_timeout on the server thread; it now waits PROBE_BUSY_MS at most. A lock held by another writer is not an
// unwritable database: that answer is "writable, busy", and only a real failure is "down". A healthy answer is kept
// 30 s, so the Studio's poll does not probe every time.
let lastWritable = 0;
const PROBE_BUSY_MS = 250;

function databaseSubsystem(dbStatus: DbStatus): HealthSubsystem {
  if (dbStatus.status !== 'connected') return down('database writable', dbStatus.error, { path: DB_PATH });
  if (Date.now() - lastWritable < 30_000) return healthy('database writable', `SQLite connected and writable at ${DB_PATH}`, { path: DB_PATH, writable: true });
  try {
    withBusyTimeout(sqlite, PROBE_BUSY_MS);
    sqlite.exec('SAVEPOINT oracle_health_write');
    sqlite.prepare("UPDATE settings SET updated_at = updated_at WHERE key = '__oracle_health_probe__'").run();
    sqlite.exec('ROLLBACK TO oracle_health_write');
    sqlite.exec('RELEASE oracle_health_write');
    lastWritable = Date.now();
    return healthy('database writable', `SQLite connected and writable at ${DB_PATH}`, { path: DB_PATH, writable: true });
  } catch (error) {
    try { sqlite.exec('ROLLBACK TO oracle_health_write'); sqlite.exec('RELEASE oracle_health_write'); } catch {}
    if (isDbLockError(error)) {
      return healthy('database writable', `SQLite connected at ${DB_PATH}; another writer holds the lock right now`, { path: DB_PATH, writable: true, busy: true });
    }
    return down('database writable', `SQLite write probe failed: ${err(error)}`, { path: DB_PATH, writable: false });
  } finally {
    try { withBusyTimeout(sqlite); } catch {}
  }
}

function ftsSubsystem(dbStatus: DbStatus): HealthSubsystem {
  if (dbStatus.status !== 'connected') return down('FTS healthy', 'database is unavailable');
  try {
    // counted on the worker, kept a minute (src/db/fts-counts.ts): 9.5 s on the server thread on a cold start.
    const { documents: docs, indexed, counting } = cachedFtsCounts();
    if (counting) return healthy('FTS healthy', 'FTS counts: first count since start still running', { counting: true });
    const missing = Math.max(0, docs - indexed);
    const status = docs > 0 && indexed === 0 ? 'degraded' : 'healthy';
    return {
      status, label: 'FTS healthy', critical: status === 'healthy',
      detail: docs === 0 ? 'FTS5 table ready; no documents yet' : `FTS5 indexed ${indexed}/${docs} documents`,
      data: { indexed, documents: docs, missing },
    };
  } catch (error) {
    return down('FTS healthy', `FTS5 check failed: ${err(error)}`);
  }
}

function vectorSubsystem(vector: VectorBackendHealth, server: VectorServerHealth, runtime: VectorRuntimeStatus): HealthSubsystem {
  const configuredProxy = server.configured || runtime.vectorMode === 'proxied';
  if (configuredProxy) {
    if (server.status === 'ok') return healthy('vector backend', `vector proxy reachable at ${server.url ?? runtime.vectorUrl ?? 'configured proxy'}`, { ...server });
    return down('vector backend', `configured vector proxy unreachable: ${server.error ?? server.status}`, { ...server });
  }
  if (vector.status === 'ok') return healthy('vector backend', `${vector.engines.length} vector collection(s) available`, { engines: vector.engines.length });
  if (runtime.vectorMode === 'disabled') return degraded('vector backend', `degraded: FTS-only (${runtime.vectorDisabledReason ?? 'vector disabled'})`);
  if (vector.status === 'degraded') return { status: 'degraded', label: 'vector backend', critical: false, detail: 'some vector collections are unavailable; FTS fallback remains active', data: { engines: vector.engines.length } };
  return degraded('vector backend', `degraded: FTS-only (${vector.engines[0]?.error ?? 'no vector collections available'})`);
}

async function embedderSubsystem(read?: EmbeddingProviderProbe, vector?: VectorBackendHealth, selectedByOptions?: EmbeddingProviderSelection, runtimeStatus?: EmbedderRuntimeStatus): Promise<HealthSubsystem> {
  const probe = read ?? (() => getDetectedEmbeddingProviders(false, { timeoutMs: 750 }));
  const selection = selectedByOptions ?? resolveEmbeddingProviderSelection();
  const selected = selection.provider;
  const runtime = runtimeStatus ?? getEmbedderRuntimeStatus();
  if (runtime.status === 'connected') {
    return healthy('embedder reachable', `${runtime.provider} available`, { provider: runtime.provider, source: runtime.source, checkedAt: runtime.checkedAt });
  }
  if (runtime.status === 'degraded') {
    return degraded(
      'embedder reachable',
      `degraded: FTS-only (${runtime.reason ?? 'embedder unavailable'})`,
      { provider: runtime.provider, source: runtime.source, reason: runtime.reason, checkedAt: runtime.checkedAt },
    );
  }
  if (selected === 'none') {
    const vectorDocs = vectorDocCount(vector);
    if (vectorDocs > 0) {
      return degraded(
        'embedder reachable',
        `degraded: FTS-only (embedder disabled; ORACLE_EMBEDDER=none); drift warning: vector collections already contain ${vectorDocs} docs`,
        { warning: 'embedder_disabled_with_vector_docs', vectorDocs },
      );
    }
    return degraded('embedder reachable', 'degraded: FTS-only (embedder disabled; ORACLE_EMBEDDER=none)');
  }
  const lookup = selected === 'local' ? 'ollama' : selected;
  try {
    const detection = await probe();
    const provider = detection.providers.find((item) => item.type === lookup);
    if (provider?.available) return healthy('embedder reachable', `${selected} available`, { provider: selected, models: provider.models });
    if (!selection.explicit) {
      return degraded(
        'embedder reachable',
        `auto-detected ${selected} unavailable: ${provider?.error ?? 'not configured'}; set ORACLE_EMBEDDER=none for intentional FTS-only`,
        { provider: selected, source: selection.source, checkedAt: detection.checkedAt },
      );
    }
    return down('embedder reachable', `${selected} unavailable: ${provider?.error ?? 'not configured'}`, { provider: selected, checkedAt: detection.checkedAt });
  } catch (error) {
    if (!selection.explicit) {
      return degraded('embedder reachable', `auto-detected ${selected} probe failed: ${err(error)}`, { provider: selected, source: selection.source });
    }
    return down('embedder reachable', `embedder probe failed: ${err(error)}`, { provider: selected });
  }
}

function mcpSubsystem(toolCount: number): HealthSubsystem {
  return toolCount > 0
    ? healthy('MCP launchable', `${toolCount} MCP tool(s) registered`, { toolCount })
    : down('MCP launchable', 'no MCP tools registered', { toolCount });
}

function entityCoverageSubsystem(stats: EntityCoverageStats): HealthSubsystem {
  if (stats.error) return degraded('entity sidecar coverage', `entity coverage unavailable: ${stats.error}`, { ...stats });
  if (stats.counting) return healthy('entity sidecar coverage', 'entity coverage: first count since start still running', { ...stats });
  const percent = Number((stats.ratio * 100).toFixed(1));
  const detail = stats.docsIndexed === 0
    ? 'entity sidecar coverage ready; no indexed docs yet'
    : `entity links cover ${stats.docsWithEntities}/${stats.docsIndexed} indexed docs (${percent}%)`;
  return healthy('entity sidecar coverage', detail, { ...stats, percent });
}

function pluginSubsystem(status: 'ok' | 'degraded', count: number): HealthSubsystem {
  return status === 'ok'
    ? healthy('plugins loaded', `${count} plugin(s) loaded`, { count })
    : { status: 'degraded', label: 'plugins loaded', critical: false, detail: `${count} plugin(s); at least one degraded`, data: { count } };
}

function vectorDocCount(vector?: VectorBackendHealth): number {
  return (vector?.engines ?? []).reduce((sum, engine) => sum + Math.max(0, Number(engine.count ?? 0)), 0);
}

function healthy(label: string, detail: string, data?: Record<string, unknown>): HealthSubsystem {
  return { status: 'healthy', label, critical: true, detail, data };
}

function down(label: string, detail: string, data?: Record<string, unknown>): HealthSubsystem {
  return { status: 'down', label, critical: true, detail, data };
}

function degraded(label: string, detail: string, data?: Record<string, unknown>): HealthSubsystem {
  return { status: 'degraded', label, critical: false, detail, data };
}
