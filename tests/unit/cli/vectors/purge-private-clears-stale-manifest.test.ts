// #3383: after a SUCCESSFUL listing, purge-private --apply drops the manifest rows of every private id, including one
// whose vector is already gone (otherwise index-model --force keeps refusing and purge can never clear it).
import { afterEach, expect, test } from 'bun:test';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { world } from './purge-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

test('a private id absent from the store loses its stale manifest row; the default row stays', async () => {
  const w = world();
  (w.stores.c as any).deleteDocuments(['r2']); // r2's vector is already gone, its manifest row is not
  (w.stores.c as any).deleted.length = 0;
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true });
  expect(report.refused).toBeUndefined();
  const left = (w.db.query('SELECT chunk_id FROM vector_index_manifest ORDER BY chunk_id').all() as Array<{ chunk_id: string }>).map((r) => r.chunk_id);
  expect(left).toEqual(['d1']);
});
