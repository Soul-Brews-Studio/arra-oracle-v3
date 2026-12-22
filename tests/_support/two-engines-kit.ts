// The two engines of the shared vector store, opened the same way (#3458): one table of cases runs against both. Made-up data.
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import * as lancedb from '@lancedb/lancedb';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import type { EmbeddingProvider, VectorDocument } from '@/vector/types.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

export const ENGINES = ['sqlite-vec', 'lancedb'] as const;
export type Engine = (typeof ENGINES)[number];
export const DIMS = 8;
export const COLLECTION = 'two';

/** A unit vector from the last word, so equal last words are neighbours. */
export function unitOf(text: string, size = DIMS): number[] {
  const word = text.trim().split(/\s+/).at(-1) ?? '';
  let seed = [...word].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 2147483647, 11);
  const raw = Array.from({ length: size }, () => ((seed = (seed * 48271) % 2147483647) / 2147483647) - 0.5);
  const length = Math.hypot(...raw);
  return raw.map((value) => value / length);
}

export const embedder: EmbeddingProvider = { name: 'two', dimensions: DIMS, async embed(texts: string[]) { return texts.map((text) => unitOf(text)); } };

export const doc = (id: string, tenant = 'cedar', text = `made-up ${id}`): VectorDocument => ({ id, document: text, metadata: { tenant_id: tenant } });

export const freshDir = (engine: Engine): string => tempDir(`two-${engine}-`);

/** Another call gives another connection to the same store. */
export const openStore = (engine: Engine, dir: string, collection = COLLECTION) => (engine === 'lancedb'
  ? new LanceDBAdapter(collection, dir, embedder)
  : new SqliteVecAdapter(collection, path.join(dir, 'vectors.db'), embedder));

/** The file whose SQLite write lock every writer of this store takes. */
export const lockFile = (engine: Engine, dir: string): string => path.join(dir, engine === 'lancedb' ? 'change.lock' : 'vectors.db');

/** Another process that holds that lock until it is killed. */
export async function holdLock(file: string) {
  const code = `const { Database } = await import('bun:sqlite'); const d = new Database(${JSON.stringify(file)}); d.exec('BEGIN IMMEDIATE'); console.log('held'); await Bun.sleep(60000);`;
  const holder = Bun.spawn([process.execPath, '-e', code], { stdout: 'pipe' });
  await holder.stdout.getReader().read();
  return holder;
}

/** Writes `text` where the metadata of `id` is kept, as an older build or another writer could have. */
export async function spoilMetadata(engine: Engine, dir: string, id: string, text: string): Promise<void> {
  if (engine === 'sqlite-vec') {
    const file = new Database(path.join(dir, 'vectors.db'));
    file.run(`UPDATE ${COLLECTION}_meta SET metadata = ? WHERE id = ?`, [text, id]);
    file.close();
    return;
  }
  const db = await lancedb.connect(dir), table = await db.openTable(COLLECTION);
  await table.update({ where: `id = '${id}'`, values: { metadata: text } });
  table.close();
  db.close();
}

export const filesWith = (dir: string, bytes: string): string[] => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && fs.readFileSync(path.join(entry.parentPath, entry.name)).includes(bytes))
  .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)));
