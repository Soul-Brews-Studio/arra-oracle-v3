// setIndexingStatus records the space a run is for (#3388); no space reads as the default space.
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { indexingVisible, setIndexingStatus } from '@/indexer/status.ts';
import { tenantIndexerDb } from '@tests/http/indexer/start-kit.ts';

const config = { repoRoot: '/x', dbPath: ':memory:', chromaPath: '', sourcePaths: {} } as never;

test('the tenant lands on the row', () => {
  const sqlite: Database = tenantIndexerDb();
  setIndexingStatus(sqlite, config, true, 1, 5, undefined, 'clinic');
  expect((sqlite.prepare('SELECT tenant_id AS t FROM indexing_status WHERE id = 1').get() as { t: string }).t).toBe('clinic');
});

test('visible to its own space, the default space for NULL, and an all-spaces read', () => {
  expect(indexingVisible('clinic', 'clinic', false)).toBe(true);
  expect(indexingVisible('clinic', 'cedar', false)).toBe(false);
  expect(indexingVisible(null, 'default', false)).toBe(true);
  expect(indexingVisible(null, 'cedar', false)).toBe(false);
  expect(indexingVisible('clinic', 'cedar', true)).toBe(true);
});
