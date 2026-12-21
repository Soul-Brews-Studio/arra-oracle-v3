// Guard for #3383: a stale mine row in the caller's own space is still deleted.
import { afterEach, expect, test } from 'bun:test';
import { cleanup, counts, mineFolder, runWithTenant, seedStale, setup } from './mine-space-kit.ts';

afterEach(cleanup);

test('mining as cedar deletes cedar\'s stale row on that source_file', async () => {
  const { notes, dbPath } = setup();
  await runWithTenant('cedar', () => mineFolder({ dir: notes, dbPath }));
  const base = (await import('node:path')).basename(notes);
  seedStale(dbPath, 'cedar', 'cedar-stale', `mine/${base}/a.md`);

  await runWithTenant('cedar', () => mineFolder({ dir: notes, dbPath }));

  expect(counts(dbPath, 'cedar-stale')).toEqual({ doc: 0, fts: 0 });
});
