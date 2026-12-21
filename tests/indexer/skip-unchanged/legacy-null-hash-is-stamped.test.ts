/** Rows from before migration 0056 have a NULL hash: when their stored text and columns equal the file, only the hash is stamped. */
import { afterEach, expect, test } from 'bun:test';
import { exec, idsOf, doc, makeHarness, pause, restoreHarness, runIndex, state, writeLearning, writeVault } from './support.ts';

afterEach(restoreHarness);

test('NULL hashes become hashes; nothing else about the rows, FTS, pointers or jobs moves', async () => {
  const h = makeHarness('legacy-stamp');
  writeVault(h);
  await runIndex(h);
  const first = state(h);
  exec(h.dbPath, 'UPDATE oracle_documents SET index_hash = NULL');
  await pause();
  await runIndex(h);
  expect(state(h)).toEqual(first); // the stamped hashes are the ones the first run wrote; every other column is untouched
}, 60_000);

test('a legacy row whose file text changed is written, not stamped', async () => {
  const h = makeHarness('legacy-write');
  writeVault(h);
  await runIndex(h);
  const [alpha] = idsOf(h, '2026-12-01_alpha.md');
  const before = doc(h, alpha) as any;
  exec(h.dbPath, 'UPDATE oracle_documents SET index_hash = NULL');
  await pause();
  writeLearning(h, '2026-12-01_alpha.md', '# Alpha\n\nAlpha changed while its row was still legacy.\n');
  await runIndex(h);
  const after = doc(h, alpha) as any;
  expect(after.indexed_at).toBeGreaterThan(before.indexed_at);
  expect(after.index_hash).toMatch(/^sha256:/);
}, 60_000);
