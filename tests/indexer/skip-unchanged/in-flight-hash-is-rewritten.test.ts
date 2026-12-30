/** A row whose hash is '' (a write started and may not have finished: pointers or jobs can be missing) is written again. */
import { afterEach, expect, test } from 'bun:test';
import { doc, exec, idsOf, makeHarness, pause, restoreHarness, rows, runIndex, writeLearning, writeVault } from './support.ts';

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

test("a run that dies while writing pointers leaves the row at '' and the next run completes it", async () => {
  const h = makeHarness('in-flight-real');
  writeVault(h);
  await runIndex(h);
  const [alpha] = idsOf(h, '2026-12-01_alpha.md');
  writeLearning(h, '2026-12-01_alpha.md', '# Alpha\n\nAlpha is edited and the pointer write dies half way.\n');
  exec(h.dbPath, "CREATE TRIGGER pointers_die BEFORE INSERT ON oracle_pointer_index BEGIN SELECT RAISE(ABORT, 'disk full'); END");
  await expect(runIndex(h)).rejects.toThrow('disk full');
  expect((doc(h, alpha) as any).index_hash).toBe(''); // written, but its pointers are not: not clean
  exec(h.dbPath, 'DROP TRIGGER pointers_die');
  await pause();
  await runIndex(h);
  expect((doc(h, alpha) as any).index_hash).toMatch(/^sha256:/);
  expect(rows<{ doc_ids: string }>(h.dbPath, 'SELECT doc_ids FROM oracle_pointer_index').some((r) => r.doc_ids.includes(alpha))).toBe(true);
}, 60_000);
