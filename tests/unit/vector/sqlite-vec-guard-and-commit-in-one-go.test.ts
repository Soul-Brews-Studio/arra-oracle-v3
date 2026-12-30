// The notes are in another file than the vectors, so one transaction cannot hold both. What holds a note still in this process: the guard,
// the write and the commit run with nothing in between. Whatever waits for its turn when the guard runs, sees the vector already stored.
import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

test('work queued by the guard itself runs after the commit', async () => {
  const file = join(tempDir('sqlite-vec-one-go-'), 'vectors.db');
  const store = new SqliteVecAdapter('one_go', file, { name: 'u', dimensions: 3, async embed(t) { return t.map(() => [1, 0, 0]); } });
  await store.ensureCollection();
  const other = new Database(file, { readonly: true });
  const stored = () => (other.query('SELECT COUNT(*) AS n FROM one_go_meta').get() as { n: number }).n;
  const seen: Record<string, number> = {};
  await store.addDocumentsGuarded([{ id: 'n1', document: 'words', metadata: {} }], () => {
    seen.guard = stored();
    queueMicrotask(() => { seen.next = stored(); });
  });
  expect(seen).toEqual({ guard: 0, next: 1 });
  other.close(); await store.close();
});
