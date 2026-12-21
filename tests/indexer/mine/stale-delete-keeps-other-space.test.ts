// mine's stale-row delete is scoped to the caller's space: it never removes another space's row (#3383).
import { afterEach, expect, test } from 'bun:test';
import { cleanup, counts, mineFolder, seedStale, setup } from './mine-space-kit.ts';

afterEach(cleanup);

test('mining in the default space leaves a cedar row on the same source_file alone', async () => {
  const { notes, dbPath } = setup();
  await mineFolder({ dir: notes, dbPath });
  const base = (await import('node:path')).basename(notes);
  seedStale(dbPath, 'cedar', 'cedar-row-1', `mine/${base}/a.md`);

  await mineFolder({ dir: notes, dbPath });

  expect(counts(dbPath, 'cedar-row-1')).toEqual({ doc: 1, fts: 1 });
});
