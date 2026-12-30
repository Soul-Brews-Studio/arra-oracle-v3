// #3383: only a missing collection counts as empty. An IO 'Not found' inside a broken store is a refusal, not 0 ids.
import { afterEach, expect, test } from 'bun:test';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { world } from './purge-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

test('LanceError(IO): Not found refuses and changes nothing', async () => {
  const w = world();
  (w.stores.c as any).getAllMetadata = async () => { throw new Error('LanceError(IO): Not found: /x/data/abc.lance'); };
  (w.stores.c as any).getAllEmbeddings = (w.stores.c as any).getAllMetadata;
  (w.stores.c as any).queryById = (w.stores.c as any).getAllMetadata;
  (w.stores.c as any).getStats = (w.stores.c as any).getAllMetadata;
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true });
  expect(report.refused).toBeDefined();
  expect((w.db.query('SELECT count(*) AS n FROM vector_index_manifest').get() as { n: number }).n).toBe(3);
});
