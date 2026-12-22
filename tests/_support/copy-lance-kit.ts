// A made-up sqlite-vec store and its note database, for the copy to LanceDB (#3458). 'relic' is the private space.
import { Database } from 'bun:sqlite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as lancedb from '@lancedb/lancedb';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import type { VectorDocument } from '@/vector/types.ts';
import { runCopy, type CopyOptions } from '@/vector/copy/run.ts';
import { DIMS, embedder } from '@tests/_support/two-engines-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

export const note = (id: string, tenant?: string, text = `made-up ${id}`, more: Record<string, string> = {}): VectorDocument =>
  ({ id, document: text, metadata: { ...(tenant ? { tenant_id: tenant } : {}), ...more } });

export function world() {
  const dir = tempDir('copy-lance-');
  const from = path.join(dir, 'vectors.db'), db = path.join(dir, 'oracle.db'), to = path.join(dir, 'lancedb-copy');
  const notes = new Database(db);
  notes.run('CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, tenant_id TEXT)');
  notes.close();
  const lines: string[] = [];
  const addNotes = (space: string, ...ids: string[]) => {
    const file = new Database(db);
    for (const id of ids) file.run('INSERT OR REPLACE INTO oracle_documents VALUES (?, ?)', [id, space]);
    file.close();
  };
  const withStore = async <T>(collection: string, work: (store: SqliteVecAdapter) => Promise<T>): Promise<T> => {
    const store = new SqliteVecAdapter(collection, from, embedder);
    await store.connect();
    try { return await work(store); } finally { await store.close(); }
  };
  return {
    dir, from, db, to, lines, addNotes, withStore,
    add: (collection: string, docs: VectorDocument[]) => withStore(collection, (store) => store.addDocuments(docs)),
    remove: (collection: string, ids: string[]) => withStore(collection, (store) => store.deleteDocuments(ids)),
    copy: (more: Partial<CopyOptions> = {}) => runCopy({
      from, db, to, privateSpaces: ['relic'], apply: true, models: { main: 'made-up-model', main_entities: 'made-up-model' }, log: (line) => lines.push(line), ...more,
    }),
  };
}

export const DIMENSIONS = DIMS;

/** Every row of a copied collection, by id. */
export async function copied(to: string, collection: string): Promise<Map<string, { text: string; metadata: string; vector: number[] }>> {
  const db = await lancedb.connect(to), table = await db.openTable(collection);
  const rows = await table.query().toArray();
  table.close(); db.close();
  return new Map(rows.map((row) => [String(row.id), { text: row.text, metadata: row.metadata, vector: Array.from(row.vector as Iterable<number>) }]));
}

export const digest = (file: string): string => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
