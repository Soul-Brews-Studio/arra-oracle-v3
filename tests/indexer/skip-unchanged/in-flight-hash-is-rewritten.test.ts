/** A row whose hash is '' (a write started and may not have finished: pointers or jobs can be missing) is written again. */
import { afterEach, expect, test } from 'bun:test';
import { doc, exec, idsOf, makeHarness, pause, restoreHarness, rows, runIndex, writeVault } from './support.ts';

afterEach(restoreHarness);

test("after a crash between the row and its pointers (hash '') the next run rewrites the row and its pointers", async () => {
  const h = makeHarness('in-flight');
  writeVault(h);
  await runIndex(h);
  const [alpha] = idsOf(h, '2026-12-01_alpha.md');
  const before = doc(h, alpha) as any;
  exec(h.dbPath, `UPDATE oracle_documents SET index_hash = '' WHERE id = '${alpha}'`);
  exec(h.dbPath, `DELETE FROM oracle_pointer_index WHERE doc_ids LIKE '%${alpha}%' AND doc_ids NOT LIKE '%,%'`); // pointers the crash never wrote
  const lost = rows(h.dbPath, 'SELECT count(*) n FROM oracle_pointer_index')[0] as { n: number };
  await pause();
  await runIndex(h);
  const after = doc(h, alpha) as any;
  expect(after.indexed_at).toBeGreaterThan(before.indexed_at);
  expect(after.index_hash).toMatch(/^sha256:/);
  expect((rows(h.dbPath, 'SELECT count(*) n FROM oracle_pointer_index')[0] as { n: number }).n).toBeGreaterThan(lost.n);
}, 60_000);
