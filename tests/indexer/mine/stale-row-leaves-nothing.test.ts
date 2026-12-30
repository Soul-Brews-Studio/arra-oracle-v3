// #3456: a stale mine row goes with every row other tables keep for it, and its marked copy goes live again.
import { afterEach, expect, test } from 'bun:test';
import path from 'node:path';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { open, seedNote, seedSideRows, tablesHolding } from '@tests/unit/indexer/remove-documents/_kit.ts';
import { cleanup, mineFolder, seedStale, setup } from './mine-space-kit.ts';

afterEach(cleanup);

test('mining a folder again removes the stale row completely', async () => {
  const { notes, dbPath } = setup();
  await mineFolder({ dir: notes, dbPath });
  seedStale(dbPath, 'default', 'stale', `mine/${path.basename(notes)}/a.md`);
  let conn = open(dbPath);
  seedSideRows(conn.sqlite, 'stale', 'default');
  seedNote(conn.sqlite, 'copy');
  conn.sqlite.query("UPDATE oracle_documents SET superseded_by = 'stale', superseded_reason = ? WHERE id = 'copy'").run(DUP_REASON);
  conn.storage.close();

  await mineFolder({ dir: notes, dbPath });

  conn = open(dbPath);
  expect(tablesHolding(conn.sqlite, 'stale')).toEqual([]);
  expect(conn.sqlite.query("SELECT superseded_by FROM oracle_documents WHERE id = 'copy'").get()).toEqual({ superseded_by: null });
  conn.storage.close();
});
