/** The prior text is whatever row has the id: any created_by, superseded rows included (storage overwrites that row). */
import { afterEach, expect, test } from 'bun:test';
import { changedDocumentIds } from '@/indexer/changed-docs.ts';
import { storeDocuments } from '@/indexer/storage.ts';
import { chunk, makeHarness, openDb, restoreHarness } from './support/harness.ts';

afterEach(restoreHarness);

test('same text over a learn-made row and over a superseded row is unchanged; different text is changed', async () => {
  const h = makeHarness('owner');
  const { db, sqlite } = openDb(h);
  await storeDocuments(sqlite, db, null, null, [chunk('by-learn', 'text one'), chunk('replaced', 'text two')], { tenantId: 'default', createdBy: 'oracle_learn' });
  sqlite.exec("UPDATE oracle_documents SET superseded_by = 'other', superseded_at = 1, superseded_reason = 'test' WHERE id = 'replaced'");

  const changed = await changedDocumentIds(sqlite, [chunk('by-learn', 'text one'), chunk('replaced', 'text two'), chunk('by-learn-2', 'new')]);
  expect([...changed]).toEqual(['by-learn-2']);

  const edited = await changedDocumentIds(sqlite, [chunk('by-learn', 'text one, edited'), chunk('replaced', 'text two, edited')]);
  expect([...edited].sort()).toEqual(['by-learn', 'replaced']);
  sqlite.close();
});
