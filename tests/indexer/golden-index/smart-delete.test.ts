import { expect, test } from 'bun:test';
import golden from '@tests/indexer/golden-index/after-delete.golden.json';
import { GONE, indexFixture } from '@tests/indexer/golden-index/vault.ts';

test('a second run after a source file is deleted leaves the same rows and FTS as the recorded golden', async () => {
  const snapshot = await indexFixture(true);
  expect(snapshot.rows.some((r) => r.source_file === GONE)).toBe(false);
  expect(snapshot).toEqual(golden);
}, 60_000);
