/**
 * The LanceDB side of the copy (#3458). A collection is written only when this command made it (`<name>.copy.json`), under
 * the store's cross-process lock, and what it replaces or removes is pruned from disk.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Connection, Table } from '@lancedb/lancedb';
import { createEmpty, writeLocked } from '../adapters/lancedb-write.ts';
import { EmbedderIdentityGuard } from '../embedder-identity.ts';
import { assertSharedFolder, modelRecordPath } from '../lance-folder.ts';
import { idIn, prune } from '../lance-lock.ts';
import type { SourceRow } from './source.ts';

export interface TargetSpec { dir: string; collection: string; model: string; dimensions: number }
const markPath = ({ dir, collection }: Pick<TargetSpec, 'dir' | 'collection'>) => path.join(dir, `${collection}.copy.json`);

export async function connectTarget(dir: string): Promise<Connection> {
  const lancedb = await import('@lancedb/lancedb');
  return lancedb.connect(dir);
}

/** The table of an earlier run, or null. A table this command did not make, or made for another model, is refused. */
export async function copiedTable(db: Connection, spec: TargetSpec): Promise<Table | null> {
  assertSharedFolder(spec.dir, spec.collection);
  if (!(await db.tableNames()).includes(spec.collection)) return null;
  let mark: { model?: unknown; dimensions?: unknown } | null = null;
  try { mark = JSON.parse(fs.readFileSync(markPath(spec), 'utf8')); } catch { /* refused below */ }
  if (!mark) throw new Error(`${spec.collection}: the target has a table of this name that this command did not make; choose another --to`);
  if (mark.model !== spec.model || mark.dimensions !== spec.dimensions) throw new Error(`${spec.collection}: the target was copied with another model or size; choose another --to`);
  return db.openTable(spec.collection);
}

/** The mark before the table, so a run that stops in between can go on. The other two files are what the server checks. */
export async function makeTable(db: Connection, spec: TargetSpec): Promise<Table> {
  const record = JSON.stringify({ model: spec.model, dimensions: spec.dimensions });
  fs.writeFileSync(markPath(spec), record, { mode: 0o600 });
  fs.writeFileSync(modelRecordPath(spec.dir, spec.collection), record, { mode: 0o600 });
  await new EmbedderIdentityGuard({ adapterName: 'lancedb', collectionName: spec.collection, storagePath: spec.dir, modelName: spec.model, embedder: { name: spec.model, dimensions: spec.dimensions } }).check();
  return writeLocked(spec.dir, async () => ((await db.tableNames()).includes(spec.collection) ? db.openTable(spec.collection) : createEmpty(db, spec.collection, spec.dimensions)));
}

export async function targetIds(table: Table): Promise<string[]> {
  return (await table.query().select(['id']).toArray()).map((row) => String(row.id));
}

const same = (stored: { text: unknown; metadata: unknown; vector: Iterable<number> } | undefined, row: SourceRow): boolean => {
  if (!stored || stored.text !== row.text || stored.metadata !== row.metadata) return false;
  const vector = Float32Array.from(stored.vector);
  return Buffer.from(vector.buffer).equals(Buffer.from(row.vector.buffer));
};

/** Writes the rows that are not there as they are. Returns how many were new and how many replaced an older one. */
export async function writeRows(table: Table, spec: TargetSpec, rows: SourceRow[]): Promise<{ added: number; replaced: number }> {
  return writeLocked(spec.dir, async () => {
    await table.checkoutLatest();
    const held = new Map((await table.query().where(idIn(rows.map((row) => row.id))).select(['id', 'text', 'metadata', 'vector']).toArray()).map((row) => [String(row.id), row]));
    const due = rows.filter((row) => !same(held.get(row.id) as never, row));
    if (due.length === 0) return { added: 0, replaced: 0 };
    const replaced = due.filter((row) => held.has(row.id)).length;
    await table.mergeInsert('id').whenMatchedUpdateAll().whenNotMatchedInsertAll().execute(due.map((row) => ({ id: row.id, text: row.text, metadata: row.metadata, vector: Array.from(row.vector) })));
    return { added: due.length - replaced, replaced };
  });
}

/** Removes `gone`, and prunes when anything of this run was removed or replaced. */
export async function finishTable(table: Table, spec: TargetSpec, gone: string[], changed: boolean): Promise<void> {
  if (!gone.length && !changed) return;
  await writeLocked(spec.dir, async () => {
    await table.checkoutLatest();
    for (let i = 0; i < gone.length; i += 500) await table.delete(idIn(gone.slice(i, i + 500)));
    await prune(table);
  });
}
