/**
 * Cluster B (B3a, B3b): re-reading a vault whose files did not change writes nothing. Not the row (updated_at,
 * indexed_at, tier), not the FTS row (its rowid would move), not the links, the pointers or the jobs.
 */
import { afterEach, expect, test } from 'bun:test';
import { makeHarness, pause, restoreHarness, runIndex, state, writeCollections, writeVault } from './support.ts';

afterEach(restoreHarness);

test('a second run over unchanged files leaves every table exactly as the first run left it', async () => {
  const h = makeHarness('nothing');
  writeCollections(h, { m1: true });
  writeVault(h);
  await runIndex(h);
  const first = state(h);
  expect(first.docs.length).toBe(4); // alpha, beta, and the two sections of the third
  expect(first.docs.every((d: any) => /^sha256:[0-9a-f]{32}$/.test(d.index_hash))).toBe(true);
  expect(first.jobs.length).toBe(4);

  await pause();
  await runIndex(h);

  expect(state(h)).toEqual(first);
}, 60_000);
