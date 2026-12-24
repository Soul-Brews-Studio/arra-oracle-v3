/**
 * `vectors purge-private [--model k] [--apply]` (#3383). Private spaces (ORACLE_PRIVATE_SPACES) are keyword-only, but an
 * older version embedded them into the shared vector store. Dry run (default) prints counts only: how many private ids
 * sit in each model's store. --apply deletes them (and their `:entity:` ids) from the main and entity collections in
 * batches of 500 (also those of copies whose rows the move removed, src/indexer/vectors-to-remove.ts), drops their manifest rows and cancels their pending jobs. A note that
 * has the id of such a copy now gets a job: its vector may have gone too. A store without deleteDocuments is refused.
 */
import type { Database } from 'bun:sqlite';
import { noteIdsOf, privateIdsLower, strangeId } from '@/indexer/private-docs.ts';
import { oldAmong, removedVectors, vectorsRemoved, vectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import { withoutMarkedCopies } from '@/indexer/duplicate-marks.ts';
import { verifyVectorIndex } from '@/indexer/vector-index-verify.ts';
import { startVectorQueue } from '@/indexer/vector-queue.ts';
import { entityCollectionName } from '@/vector/entities.ts';
import { wholeStore } from '@/vector/shared-vector-guard.ts';
import { CANCELLED } from '@/indexer/jobs-claim.ts';
import type { EmbeddingModelConfig } from '@/vector/factory.ts';
import type { VectorStoreAdapter } from '@/vector/types.ts';

const BATCH = 500;
type Store = Pick<VectorStoreAdapter, 'connect' | 'close' | 'getStats'> & Partial<VectorStoreAdapter>;
type Db = Pick<Database, 'prepare'>;

export interface PurgeOptions {
  sqlite: Db;
  models: Record<string, EmbeddingModelConfig>;
  createStore: (preset: EmbeddingModelConfig) => Store;
  apply: boolean;
  model?: string;
  /** Person-run: when a store reads empty but the manifest has rows, move that model's manifest rows to a backup table and go on. */
  clearManifest?: boolean;
  /** Only the vectors of removed copies (vectors-to-remove.ts), not every private id: the last step of the move. */
  onlyRemoved?: boolean;
  log?: (line: string) => void;
}
export interface PurgeModelReport { key: string; main: number; entity: number; deleted?: number; manifest?: number; jobs?: number }
export interface PurgeReport { applied: boolean; models: PurgeModelReport[]; refused?: string; cleared?: Record<string, number> }

function privateIdsInDb(sqlite: Db, priv: string[]): string[] {
  const rows = sqlite.prepare(`SELECT id FROM oracle_documents WHERE lower(tenant_id) IN (${priv.map(() => '?').join(',')})`).all(...priv) as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

/** The same without the vectors that say only what a note which has the id of a removed copy says now: they are its own (vectors-to-remove.ts). */
async function privateIdsPresent(sqlite: Db, store: Store, privSet: Set<string>, mainIds: string[], entity: boolean): Promise<string[] | null> {
  const there = await idsPresent(sqlite, store, privSet, mainIds, entity), removed = removedVectors(sqlite);
  if (!there || !removed) return there;
  const old = await oldAmong(removed, there, store.getDocumentsByIds?.bind(store), removed.mustGo);
  return there.filter((id) => removed.now(id) !== 'open' || old.has(id));
}

/** Ids in this store that belong to a private document (document ids and `:entity:` ids alike). Counts only leave this module. */
async function idsPresent(sqlite: Db, store: Store, privSet: Set<string>, mainIds: string[], entity: boolean): Promise<string[] | null> {
  // opens the table and throws on an open error (a plain getStats reads that as 0, and the listing then as empty)
  await store.getStatsStrict?.();
  if (!entity) {
    const check = await verifyVectorIndex(store, mainIds);
    if (!check.checked) return null;
    const missing = new Set(check.missingIds);
    return mainIds.filter((id) => !missing.has(id));
  }
  const read = store.getAllMetadata?.bind(store) ?? store.getAllEmbeddings?.bind(store);
  if (!read) return null;
  const count = (await store.getStats()).count;
  const snapshot = await read(count + 1);
  // of the closest note its id can belong to: one that is private or taken out, or one that has a row
  const row = sqlite.prepare('SELECT 1 FROM oracle_documents WHERE id = ?'), noteOf = (id: string) => noteIdsOf(id).find((one) => privSet.has(one) || row.get(one));
  return snapshot.ids.filter((id) => id.includes(':entity:') && (strangeId(id) || privSet.has(noteOf(id) ?? '')));
}

// A collection that does not exist yet (sqlite-vec: no such table; LanceDB: Table '<x>' was not found). A bare IO
// 'Not found' inside a broken store is NOT this: it refuses.
const MISSING = /no such (table|collection)|table '[^']*' was not found|(collection|table) .*does not exist/i;

/** Only a collection that does not exist yet holds nothing. Any other listing error is rethrown, never read as "empty". */
async function listed<T>(fn: () => Promise<T>, empty: T): Promise<T> {
  try { return await fn(); } catch (error) {
    if (MISSING.test(error instanceof Error ? error.message : String(error))) return empty;
    throw error;
  }
}

async function guarded<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try { return await fn(); } catch { return fallback; }
}

async function deleteBatches(store: Store, ids: string[]): Promise<void> {
  for (let i = 0; i < ids.length; i += BATCH) await store.deleteDocuments!(ids.slice(i, i + BATCH));
}

export async function runPurgePrivate(opts: PurgeOptions): Promise<PurgeReport> {
  const log = opts.log ?? (() => {});
  const priv = privateIdsLower();
  if (priv.length === 0) { log('No private space is set (ORACLE_PRIVATE_SPACES is empty): nothing to purge.'); return { applied: opts.apply, models: [] }; }
  const keys = Object.keys(opts.models).filter((k) => !opts.model || k === opts.model);
  if (opts.model && keys.length === 0) throw new Error(`unknown model: ${opts.model}`);
  const removed = vectorsToRemove(opts.sqlite), down = removedVectors(opts.sqlite); // no space column names them any more
  const privIds = [...new Set([...removed, ...(opts.onlyRemoved ? [] : privateIdsInDb(opts.sqlite, priv))])];
  const privSet = new Set(privIds);
  const report: PurgeReport = { applied: opts.apply, models: [] };

  const opened: Store[] = [];
  try {
    const toClear: string[] = [];
    const plans: Array<{ key: string; main: Store; entity: Store; mainIds: string[]; entityIds: string[] }> = [];
    for (const key of keys) {
      const preset = opts.models[key];
      const main = wholeStore(opts.createStore(preset));
      const entity = wholeStore(opts.createStore({ ...preset, collection: entityCollectionName(preset.collection) }));
      opened.push(main, entity);
      await main.connect(); await entity.connect();
      let mainIds: string[] | null, entityIds: string[] | null;
      try {
        mainIds = await listed(() => privateIdsPresent(opts.sqlite, main, privSet, privIds, false), []);
        entityIds = await listed(() => privateIdsPresent(opts.sqlite, entity, privSet, privIds, true), []);
      } catch (error) {
        report.refused = `${key}: could not list the store's ids (${error instanceof Error ? error.message : String(error)}); nothing was changed`;
        log(report.refused); return report;
      }
      if (mainIds === null || entityIds === null) { report.refused = `${key}: this store cannot list its ids, so private ids cannot be counted`; log(report.refused); return report; }
      // a store that reads empty while the manifest still has rows is not "clean": the table may be unreadable
      const rows = manifestRowCount(opts.sqlite, key);
      // strict count: a transient error must not make a non-empty store look empty
      if ((await (main.getStatsStrict ?? main.getStats).call(main)).count === 0 && rows > 0) {
        if (opts.clearManifest && opts.apply) toClear.push(key); // moved in the apply step, after every refusal check
        else {
          report.refused = `${key}: the store reads as empty but the manifest still has ${rows} row(s) for it; cannot confirm, nothing was changed. `
            + `Next: re-index this model (its manifest then matches the store), or if the store really is empty a person can re-run with --apply --clear-manifest to move those rows to ${BACKUP_TABLE}`;
          log(report.refused); return report;
        }
      }
      plans.push({ key, main, entity, mainIds, entityIds });
      report.models.push({ key, main: mainIds.length, entity: entityIds.length });
      log(`${key}: ${mainIds.length} private id(s) in main, ${entityIds.length} in entities`);
    }
    if (!opts.apply) {
      log('Dry run: nothing was changed. Re-run with --apply to delete them (a person runs this, not an agent).');
      return report;
    }
    const cannot = plans.find((p) => (p.mainIds.length > 0 && !p.main.deleteDocuments) || (p.entityIds.length > 0 && !p.entity.deleteDocuments));
    if (cannot) { report.refused = `${cannot.key}: this store has no deleteDocuments; refusing to purge (a rebuild would be needed)`; log(report.refused); return report; }

    for (const key of toClear) {
      const moved = moveManifestToBackup(opts.sqlite, key);
      (report.cleared ??= {})[key] = moved;
      log(`${key}: store is empty; moved ${moved} manifest row(s) to ${BACKUP_TABLE} (re-index to rebuild them)`);
    }
    const left = new Set<string>();
    for (const [i, p] of plans.entries()) {
      await deleteBatches(p.main, p.mainIds);
      await deleteBatches(p.entity, p.entityIds);
      // drop a private id's manifest row only when the store, listed again after the deletes, confirms it is gone
      const still = new Set(await listed(() => privateIdsPresent(opts.sqlite, p.main, privSet, privIds, false), []));
      const manifest = removeManifestRows(opts.sqlite, p.key, privIds.filter((id) => !still.has(id)));
      for (const id of removed) if (still.has(id)) left.add(id);
      const jobs = cancelJobs(opts.sqlite, p.key, privIds.filter((id) => down?.now(id) !== 'open')); // that job is of the note that has the id now
      Object.assign(report.models[i], { deleted: p.mainIds.length + p.entityIds.length, manifest, jobs });
      log(`${p.key}: deleted ${p.mainIds.length + p.entityIds.length} vector id(s), ${manifest} manifest row(s), cancelled ${jobs} job(s)`);
    }
    const again = removed.filter((id) => down!.now(id) === 'open').map((id) => ({ id }));
    if (again.length) { // before they are off the list: a run that is killed here does it again
      const jobs = startVectorQueue(opts.sqlite as Database, () => Object.fromEntries(keys.map((key) => [key, opts.models[key]!]))).enqueue(withoutMarkedCopies(opts.sqlite as Database, again).kept, new Set(removed));
      log(`queued ${jobs.queued} vector job(s) for notes that have one of these ids now`);
      if (jobs.failed) for (const { id } of again) left.add(id);
    }
    // Written down until every store has been asked: with --model only one was.
    if (removed.length && !opts.model) vectorsRemoved(opts.sqlite, left);
    return report;
  } finally {
    for (const s of opened) await guarded(async () => { await s.close(); }, undefined);
  }
}

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += BATCH) out.push(items.slice(i, i + BATCH));
  return out;
}
const marks = (n: number) => Array(n).fill('?').join(',');

export const BACKUP_TABLE = 'vector_index_manifest_backup';

export function manifestRowCount(sqlite: Db, modelKey: string): number {
  try {
    return (sqlite.prepare('SELECT count(*) AS n FROM vector_index_manifest WHERE model_key = ?').get(modelKey) as { n: number }).n;
  } catch (error) {
    if (/no such table/i.test(error instanceof Error ? error.message : String(error))) return 0; // no manifest table: no rows
    throw error;
  }
}

function removeManifestRows(sqlite: Db, modelKey: string, ids: string[]): number {
  let n = 0;
  for (const part of chunks(ids)) {
    n += (sqlite.prepare(`DELETE FROM vector_index_manifest WHERE model_key = ? AND chunk_id IN (${marks(part.length)})`).run(modelKey, ...part) as { changes: number }).changes;
  }
  return n;
}

function cancelJobs(sqlite: Db, modelKey: string, ids: string[]): number {
  let n = 0;
  for (const part of chunks(ids)) {
    n += (sqlite.prepare(`UPDATE indexing_jobs SET status = 'error', error = ?, finished_at = ? WHERE model_key = ? AND status IN ('pending','claimed') AND doc_id IN (${marks(part.length)})`)
      .run(CANCELLED, Date.now(), modelKey, ...part) as { changes: number }).changes;
  }
  return n;
}

/** Move a model's manifest rows to a backup table (created on first use, with a moved_at column), in one transaction. */
function moveManifestToBackup(sqlite: Db, modelKey: string): number {
  const run = (q: string, ...a: Array<string | number>) => sqlite.prepare(q).run(...a) as { changes: number };
  run('BEGIN');
  try {
    run(`CREATE TABLE IF NOT EXISTS ${BACKUP_TABLE} AS SELECT *, 0 AS moved_at FROM vector_index_manifest WHERE 0`);
    run(`INSERT INTO ${BACKUP_TABLE} SELECT *, ? FROM vector_index_manifest WHERE model_key = ?`, Date.now(), modelKey);
    const n = run('DELETE FROM vector_index_manifest WHERE model_key = ?', modelKey).changes;
    run('COMMIT');
    return n;
  } catch (error) { run('ROLLBACK'); throw error; }
}
