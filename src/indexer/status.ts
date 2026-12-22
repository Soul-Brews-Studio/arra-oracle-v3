/**
 * Indexing status updates for tray app
 */

import { eq, sql } from 'drizzle-orm';
import { asOracleDb, type OracleDbInput } from '../db/drizzle-input.ts';
import { indexingStatus } from '../db/schema.ts';
import { activeTenantId, allSpacesActive, DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import type { IndexerConfig } from '../types.ts';

/**
 * Update indexing status for tray app
 */
export function setIndexingStatus(
  input: OracleDbInput,
  config: IndexerConfig,
  isIndexing: boolean,
  current: number = 0,
  total: number = 0,
  error?: string,
  tenantId?: string,
): void {
  const db = asOracleDb(input);
  // Ensure repo_root column exists (migration)
  try {
    db.run(sql`ALTER TABLE indexing_status ADD COLUMN repo_root TEXT`);
  } catch {
    // Column already exists
  }

  const now = Date.now();
  db.update(indexingStatus)
    .set({
      isIndexing: isIndexing ? 1 : 0,
      progressCurrent: current,
      progressTotal: total,
      startedAt: isIndexing ? sql`coalesce(${indexingStatus.startedAt}, ${now})` : sql`${indexingStatus.startedAt}`,
      completedAt: isIndexing ? null : now,
      error: error || null,
      repoRoot: config.repoRoot,
      tenantId: tenantId ?? null,
    })
    .where(eq(indexingStatus.id, 1))
    .run();
}

/** A run is shown to its own space only (#3388); `NULL` reads as the default space. An all-spaces read (the admin's) sees any. */
export function indexingVisible(rowTenantId: string | null | undefined, viewer = activeTenantId(), all = allSpacesActive()): boolean {
  return all || (rowTenantId ?? DEFAULT_TENANT_ID) === viewer;
}

/** The root endpoint's `indexing` flag: whether a run this space may see is going on; null where the table is missing. */
export function indexingFlag(sqlite: { prepare(sql: string): { get(): unknown } }): boolean | null {
  try {
    const row = sqlite.prepare('SELECT is_indexing AS c, tenant_id AS t FROM indexing_status LIMIT 1').get() as { c: number; t: string | null } | undefined;
    return (row?.c ?? 0) === 1 && indexingVisible(row?.t);
  } catch { return null; }
}
