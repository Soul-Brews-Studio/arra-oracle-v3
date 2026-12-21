// #3383: --apply drops a manifest row only for an id that was really deleted from that model's store.
import { afterEach, expect, test } from 'bun:test';
import { runPurgePrivate } from '@/cli/commands/vectors-purge-private.ts';
import { world } from './purge-kit.ts';

const prev = process.env.ORACLE_PRIVATE_SPACES;
afterEach(() => { if (prev === undefined) delete process.env.ORACLE_PRIVATE_SPACES; else process.env.ORACLE_PRIVATE_SPACES = prev; });

test('a private id absent from the store keeps its manifest row; a deleted one loses it', async () => {
  const w = world();
  // r2 was never in this store: only r1 is deleted.
  (w.stores.c as any).deleteDocuments(['r2']);
  (w.stores.c as any).deleted.length = 0;
  const report = await runPurgePrivate({ sqlite: w.db, models: w.models, createStore: w.createStore, apply: true });
  expect(report.refused).toBeUndefined();
  expect(report.models[0].manifest).toBe(1);
  const left = (w.db.query('SELECT chunk_id FROM vector_index_manifest ORDER BY chunk_id').all() as Array<{ chunk_id: string }>).map((r) => r.chunk_id);
  expect(left).toEqual(['d1', 'r2']);
});
