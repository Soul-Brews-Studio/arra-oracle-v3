/** The tier is a pure function of policy: an unchanged chunk whose tier differs gets that one column updated, nothing else. */
import { afterEach, expect, test } from 'bun:test';
import { doc, exec, idsOf, makeHarness, pause, restoreHarness, runIndex, writeVault } from './support.ts';

afterEach(restoreHarness);

test('a stale tier is corrected without rewriting the row (indexed_at, hash, FTS untouched)', async () => {
  const h = makeHarness('tier-only');
  writeVault(h);
  await runIndex(h);
  const [alpha] = idsOf(h, '2026-12-01_alpha.md');
  const before = doc(h, alpha) as any;
  exec(h.dbPath, `UPDATE oracle_documents SET tier = 'dream' WHERE id = '${alpha}'`);
  await pause();
  await runIndex(h);
  expect(doc(h, alpha)).toEqual(before); // tier is back to what policy says; every other column, indexed_at included, is as before
}, 60_000);
