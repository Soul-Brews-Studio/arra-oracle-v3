/**
 * The smart-delete step of OracleIndexer.index(): drop indexer-created rows whose source file is gone.
 * Moved out of index.ts unchanged (logic, safety guards and log line included).
 */

import fs from 'fs';
import path from 'path';
import { Database } from 'bun:sqlite';
import { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { inArray, type SQL } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { oracleDocuments } from '../db/schema.ts';
import { FTS_DELETE_BY_ID } from '../search/fts-lookup.ts';
import { removeDocumentPointers } from '../search/pointer-index.ts';
import { releaseMarksTo } from './duplicate-marks.ts';
import type { IndexerConfig, OracleDocument } from '../types.ts';
import { leftOutVaults } from './vault-scope.ts';

export interface SmartDeleteArgs {
  db: BunSQLiteDatabase<typeof schema>;
  sqlite: Database;
  config: IndexerConfig;
  /** The detected project of the repo root (`this.project` in OracleIndexer). */
  project: string | null;
  tenantId: string | undefined;
  /** Rows this indexer owns for the tenant: created_by 'indexer' or NULL. */
  indexerOwnedWhere: SQL;
  /** What this run produced (already chunked). */
  indexDocuments: OracleDocument[];
}

export function smartDeleteStaleDocs({ db, sqlite, config, project, tenantId, indexerOwnedWhere, indexDocuments }: SmartDeleteArgs): void {
  // Smart deletion: remove indexer-created docs whose source file no longer exists.
  //
  // Deletion MUST be scoped to what this run actually produced. Writes are
  // project-scoped (storage.ts tags every row with doc.project || project), so an
  // unscoped delete pulls in every OTHER project's rows and marks them stale purely
  // because their sourceFile does not resolve under *this* repoRoot — silently
  // destroying a shared oracle.db from an unrelated repo. See arra-oracle-v3#2996.
  //
  // Scoping by `project === this.project` alone would be wrong: a run legitimately
  // emits docs for OTHER projects (e.g. ψ/learn/<org>/<repo>/ is tagged with that
  // nested repo). So the owned set is "every project this run just produced", which
  // both covers nested projects and excludes projects this repoRoot never writes.
  const runProjects = new Set(
    indexDocuments.map(doc => (doc.project ?? project)?.toLowerCase() ?? null),
  );

  const ownedDocs = db.select({
    id: oracleDocuments.id,
    sourceFile: oracleDocuments.sourceFile,
    project: oracleDocuments.project,
  })
    .from(oracleDocuments)
    .where(indexerOwnedWhere)
    .all();
  // Trade-off: rows for a project this run no longer emits are never reclaimed
  // (they leak as staleness). That is deliberate — leaking a stale row is
  // recoverable, deleting another repo's index is not.
  const allIndexerDocs = ownedDocs.filter(d => runProjects.has(d.project ?? null));

  const goneIds = (docs: typeof ownedDocs) => docs
    .filter(d => !fs.existsSync(path.join(config.repoRoot, d.sourceFile)))
    .map(d => d.id);
  const idsToDelete = goneIds(allIndexerDocs);

  // Rows from the project vaults this run left out (vault-scope.ts, #3388): the run emits nothing for them, yet it saw the
  // vault under this root, so a row whose file is gone goes as before. A row whose file is still there stays.
  const leftOut = leftOutVaults(config);
  const leftOutDocs = leftOut.size === 0 ? [] : ownedDocs.filter(d =>
    !runProjects.has(d.project ?? null) && leftOut.has(`${d.sourceFile.split('/').slice(0, 4).join('/')}/`));
  const leftOutGone = goneIds(leftOutDocs);

  // Safety: if smart-delete would drop more than half of existing indexer
  // docs, we're almost certainly running from the wrong repoRoot — the docs
  // on disk at this repoRoot just don't match what's in the DB. Abort rather
  // than wiping historical data. Set ORACLE_FORCE_REINDEX=1 to override.
  const forceFlag = process.env.ORACLE_FORCE_REINDEX === '1';
  // Left-out rows count in the total, as they did when the run still emitted them, but they never stop a run by themselves.
  const tooManyInAll = !forceFlag &&
    idsToDelete.length + leftOutGone.length > (allIndexerDocs.length + leftOutDocs.length) / 2;
  if (
    tooManyInAll &&
    allIndexerDocs.length > 0 &&
    idsToDelete.length / allIndexerDocs.length > 0.5
  ) {
    throw new Error(
      `Refusing to delete ${idsToDelete.length}/${allIndexerDocs.length} docs (>50%). ` +
      `repoRoot="${config.repoRoot}" likely doesn't match the source files this DB was built from. ` +
      `Set ORACLE_REPO_ROOT to the correct path, or ORACLE_FORCE_REINDEX=1 to override.`
    );
  }

  if (!tooManyInAll) idsToDelete.push(...leftOutGone);
  else if (leftOutGone.length > 0) {
    console.warn(`Smart delete: kept ${leftOutGone.length} stale docs of vaults this run left out (>50%). Set ORACLE_FORCE_REINDEX=1 to remove them.`);
  }

  console.log(`Smart delete: ${idsToDelete.length} stale docs (preserving oracle_learn)`);

  if (idsToDelete.length > 0) {
    db.delete(oracleDocuments).where(inArray(oracleDocuments.id, idsToDelete)).run();
    const BATCH_SIZE = 500;
    const deleteFts = sqlite.prepare(FTS_DELETE_BY_ID);
    for (let i = 0; i < idsToDelete.length; i += BATCH_SIZE) {
      const batch = idsToDelete.slice(i, i + BATCH_SIZE);
      for (const id of batch) deleteFts.run(id); // by rowid: oracle_fts.id is UNINDEXED
      removeDocumentPointers(sqlite, tenantId, batch);
    }
    // Copies marked as duplicates of a deleted row are now the only copy: they go live again.
    const released = releaseMarksTo(sqlite, idsToDelete);
    if (released > 0) console.log(`Smart delete: ${released} duplicate mark(s) released (their first copy is gone)`);
  }
}
