/**
 * LanceDB table-version housekeeping for the adapter (BL-503, port of #3211 by tt3p): every write is a new table version, and the
 * entity sidecar grew to ~200k of them. Automatic cleanup is throttled per table path per process, so every adapter instance for one
 * table (per-query and cached) shares one throttle. Split out of lancedb.ts to keep that file under the 250-line rule.
 */
const HOUR_MS = 60 * 60 * 1000;
const LIST_PREFIX_CHUNK = 50;

const lastCleanupAt = new Map<string, number>();
const cleanupInFlight = new Map<string, Promise<boolean>>();

/** Test hook: forget throttle state between tests. */
export function resetVersionCleanupStateForTests(): void {
  lastCleanupAt.clear();
  cleanupInFlight.clear();
}

function envMs(raw: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * ORACLE_LANCE_CLEANUP_INTERVAL_MS: min gap between automatic cleanups of one table (default 1 h; 0 = never automatic).
 * ORACLE_LANCE_CLEANUP_OLDER_THAN_MS: versions older than this are pruned (default 1 h; the current version is always kept).
 */
export function versionCleanupConfig(env: Record<string, string | undefined> = process.env) {
  return {
    intervalMs: envMs(env.ORACLE_LANCE_CLEANUP_INTERVAL_MS, HOUR_MS),
    olderThanMs: envMs(env.ORACLE_LANCE_CLEANUP_OLDER_THAN_MS, HOUR_MS),
  };
}

/**
 * Prune versions older than `olderThanMs` (and compact). Never throws: another process may prune the same table at the same
 * moment, and a lost race must not fail the write that triggered it. One run per table at a time. Returns whether it succeeded.
 */
export function runVersionCleanup(key: string, name: string, openTable: () => Promise<any | null>, olderThanMs: number): Promise<boolean> {
  const pending = cleanupInFlight.get(key);
  if (pending) return pending;
  const run = (async () => {
    try {
      const table = await openTable();
      if (!table) return false;
      const stats = await table.optimize({ cleanupOlderThan: new Date(Date.now() - olderThanMs) });
      const removed = stats?.prune?.oldVersionsRemoved ?? 0;
      if (removed > 0) console.error(`[LanceDB] Pruned ${removed} old versions of ${name}`);
      return true;
    } catch (e) {
      console.warn(`[LanceDB] version cleanup of ${name} failed:`, e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      cleanupInFlight.delete(key);
    }
  })();
  cleanupInFlight.set(key, run);
  return run;
}

/** Waits for a cleanup of this table that any adapter of this process has running; throws when it takes past the limit. */
export async function runningCleanup(key: string, limitMs: number): Promise<void> {
  const pending = cleanupInFlight.get(key);
  if (!pending) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<'late'>((resolve) => { timer = setTimeout(resolve, limitMs, 'late'); });
  const first = await Promise.race([pending, late]);
  clearTimeout(timer);
  if (first === 'late') throw new Error(`a version cleanup is still running after ${limitMs} ms; nothing was deleted`);
}

/** Run `cleanup` if this table has not been cleaned within the interval (and none is running). */
export async function maybeRunVersionCleanup(key: string, cleanup: () => Promise<boolean>): Promise<boolean> {
  const { intervalMs } = versionCleanupConfig();
  if (intervalMs <= 0) return false;
  const last = lastCleanupAt.get(key);
  if (cleanupInFlight.has(key) || (last !== undefined && Date.now() - last < intervalMs)) return false;
  lastCleanupAt.set(key, Date.now());
  return cleanup();
}

/** Ids starting with any of the prefixes. starts_with, not LIKE: ids contain `_` and `%`, which LIKE would treat as wildcards. Chunked so the filter string stays bounded. */
export async function listIdsByPrefixIn(table: any, prefixes: string[]): Promise<string[]> {
  const out = new Set<string>();
  for (let i = 0; i < prefixes.length; i += LIST_PREFIX_CHUNK) {
    const chunk = prefixes.slice(i, i + LIST_PREFIX_CHUNK);
    const where = chunk.map((p) => `starts_with(id, '${p.replaceAll("'", "''")}')`).join(' OR ');
    const rows = await table.query().where(where).select(['id']).toArray();
    for (const row of rows) {
      const id = String(row.id);
      if (chunk.some((p) => id.startsWith(p))) out.add(id);
    }
  }
  return [...out];
}

export async function compactTable(table: any): Promise<{ before?: number; after?: number }> {
  const fragments = async (): Promise<number | undefined> => {
    try { return (await table.stats())?.fragmentStats?.numFragments; } catch { return undefined; }
  };
  const before = await fragments();
  await table.optimize();
  return { before, after: await fragments() };
}
