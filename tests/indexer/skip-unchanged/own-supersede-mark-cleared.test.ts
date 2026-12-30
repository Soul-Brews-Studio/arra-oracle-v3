/** The indexer undoes only its own supersede mark: a chunk that is current again (file restored) comes back active. */
import { afterEach, expect, test } from 'bun:test';
import { REINDEX_REASON } from '@/indexer/reasons.ts';
import { doc, exec, idsOf, makeHarness, pause, restoreHarness, runIndex, writeVault } from './support.ts';

afterEach(restoreHarness);

test('a row the indexer superseded itself is written again and active, even though its text equals the file', async () => {
  const h = makeHarness('own-mark');
  writeVault(h);
  await runIndex(h);
  const [alpha] = idsOf(h, '2026-12-01_alpha.md');
  exec(h.dbPath, `UPDATE oracle_documents SET superseded_by = 'x', superseded_at = 9, superseded_reason = '${REINDEX_REASON}' WHERE id = '${alpha}'`);
  await pause();
  await runIndex(h);
  const row = doc(h, alpha) as any;
  expect([row.superseded_by, row.superseded_at, row.superseded_reason]).toEqual([null, null, null]);
  expect(row.index_hash).toMatch(/^sha256:/);
}, 60_000);
