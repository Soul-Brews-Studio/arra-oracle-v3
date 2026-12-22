/** #3388: stored metadata text that is not JSON reads back as null on the by-id read: "cannot say", never a parse error. */
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import { parsedOrNull } from '@/vector/adapters/sqlite-vec-guarded.ts';
import type { EmbeddingProvider } from '@/vector/types.ts';

const embedder: EmbeddingProvider = { name: 'u', dimensions: 3, async embed(t: string[]) { return t.map(() => [1, 0, 0]); } };

test('JSON text is parsed; anything else is null', () => {
  expect(parsedOrNull('{"tenant_id":"cedar"}')).toEqual({ tenant_id: 'cedar' });
  expect(parsedOrNull('null')).toBeNull();
  expect(parsedOrNull('{not json')).toBeNull();
  expect(parsedOrNull('')).toBeNull();
});

test('a real store with one broken metadata row still answers the by-id read, and the row can be written again', async () => {
  const file = join(tempDir('sqlite-vec-notjson-'), 'vectors.db');
  const store = new SqliteVecAdapter('notjson_unit', file, embedder);
  await store.addDocuments([{ id: 'memory:a', document: 'a', metadata: { tenant_id: 'cedar' } }, { id: 'memory:b', document: 'b', metadata: {} }]);
  const raw = new Database(file);
  const tables = raw.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>;
  const meta = tables.map((t) => t.name).find((name) => (raw.query(`SELECT name FROM pragma_table_info('${name}')`).all() as Array<{ name: string }>).some((c) => c.name === 'metadata'));
  expect(meta).toBeTruthy();
  raw.query(`UPDATE "${meta}" SET metadata = '{broken' WHERE id = 'memory:b'`).run();
  raw.close();
  const out = await store.getMetadataByIds(['memory:a', 'memory:b']);
  expect(Object.fromEntries(out.ids.map((id, i) => [id, out.metadatas[i]]))).toEqual({ 'memory:a': { tenant_id: 'cedar' }, 'memory:b': null });
  await store.addDocuments([{ id: 'memory:b', document: 'b again', metadata: { tenant_id: 'cedar' } }]);
  expect((await store.getMetadataByIds(['memory:b'])).metadatas).toEqual([{ tenant_id: 'cedar' }]);
  await store.close();
});
