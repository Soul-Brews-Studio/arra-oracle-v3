/**
 * The smart-delete step of OracleIndexer.index(): drop indexer-created rows whose source file is gone.
 * Moved out of index.ts unchanged (logic, safety guards and log line included).
 */

import fs from 'fs';
import path from 'path';
import { Database } from 'bun:sqlite';
import { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { type SQL } from 'drizzle-orm';
import * as schema from '../db/schema.ts';
import { oracleDocuments } from '../db/schema.ts';
import { closedAmong } from './closed-notes.ts';
import { pagesIn } from './project-pages.ts';
import { isOfAnother, madeHere, vaultOfRow } from './read-here.ts';
import { removeDocuments } from './remove-documents.ts';
import { projectPlaces } from './row-source.ts';
import type { IndexerConfig, OracleDocument } from '../types.ts';
import { leftOutVaults } from './vault-scope.ts';
import { noteVectorsToRemove } from './vectors-to-remove.ts';

export interface SmartDeleteArgs {
  db: BunSQLiteDatabase<typeof schema>;
  sqlite: Database;
  config: IndexerConfig;
  /** The detected project of the repo root (`this.project` in OracleIndexer). */
  project: string | null;
  tenantId: string;
  /** Rows this indexer owns for the tenant: created_by 'indexer' or NULL. */
  indexerOwnedWhere: SQL;
  /** What this run produced (already chunked). */
  indexDocuments: OracleDocument[];
}

/** Gone from disk for sure. A file that cannot be looked at (no permission, a disk error) is not gone. */
function isGone(file: string): boolean {
  try { fs.statSync(file); return false; } catch (error) {
    return ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');
  }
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

  // One note here that names a project, or one hand-off, and this run speaks of that project, or of every inbox. The rows of its other pages were read
  // from the project's own folder (the Vaults page), or on another machine: that such a page is not here says nothing. So a row of another project goes
  // only when a run of this folder made it (read-here.ts), or when it is of a vault below this folder, and that is here. It never goes while the folder
  // of any project has a page of its name.
  const forceFlag = process.env.ORACLE_FORCE_REINDEX === '1';
  const folder = { space: tenantId, root: config.repoRoot, own: project }, isMadeHere = madeHere(sqlite, folder), pages = pagesIn(projectPlaces(config.repoRoot));
  let unknown = 0;
  /** Can this run say of the row that its page is gone? */
  const isOfHere = ({ id, sourceFile, project: its }: typeof ownedDocs[number]): boolean => {
    const vault = isOfAnother(its, folder) ? vaultOfRow(sourceFile, its) : undefined;
    return vault === undefined || (vault === null ? isMadeHere(id) : !isGone(path.join(config.repoRoot, vault)));
  };
  const mayGo = (doc: typeof ownedDocs[number]): boolean => {
    if (isOfAnother(doc.project, folder) && pages(doc.sourceFile).length > 0) return false;
    const wasHere = isOfHere(doc);
    if (!wasHere && !forceFlag) unknown += 1;
    return wasHere || forceFlag;
  };
  const goneIds = (docs: typeof ownedDocs) => docs
    .filter(d => isGone(path.join(config.repoRoot, d.sourceFile)) && mayGo(d))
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
  // Left-out rows count in the total, as they did when the run still emitted them, but they never stop a run by themselves.
  const ofHere = allIndexerDocs.filter(isOfHere).length; // the rows it never takes out do not say that this is the right folder
  const tooManyInAll = !forceFlag &&
    idsToDelete.length + leftOutGone.length > (ofHere + leftOutDocs.length) / 2;
  if (
    tooManyInAll &&
    ofHere > 0 &&
    idsToDelete.length / ofHere > 0.5
  ) {
    throw new Error(
      `Refusing to delete ${idsToDelete.length}/${ofHere} docs (>50%). ` +
      `repoRoot="${config.repoRoot}" likely doesn't match the source files this DB was built from. ` +
      `Set ORACLE_REPO_ROOT to the correct path, or ORACLE_FORCE_REINDEX=1 to override.`
    );
  }

  if (!tooManyInAll) idsToDelete.push(...leftOutGone);
  else if (leftOutGone.length > 0) {
    console.warn(`Smart delete: kept ${leftOutGone.length} stale docs of vaults this run left out (>50%). Set ORACLE_FORCE_REINDEX=1 to remove them.`);
  }

  if (unknown > 0) console.warn(`Smart delete: kept ${unknown} docs of other projects whose page is not here: no run of this folder has read it, so it may lie in another one. Set ORACLE_FORCE_REINDEX=1 to remove them.`);

  console.log(`Smart delete: ${idsToDelete.length} stale docs (preserving oracle_learn)`);

  if (idsToDelete.length > 0) {
    noteVectorsToRemove(sqlite, [...closedAmong(sqlite, idsToDelete)]); // a vector outlives its row, and nothing else would say that it is closed
    // Copies marked as duplicates of a deleted row are now the only copy: they go live again.
    const { released } = removeDocuments({ sqlite, db }, idsToDelete);
    if (released > 0) console.log(`Smart delete: ${released} duplicate mark(s) released (their first copy is gone)`);
  }
}
