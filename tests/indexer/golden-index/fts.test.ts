import { expect, test } from 'bun:test';
import golden from '@tests/indexer/golden-index/fts.golden.json';
import { indexFixture } from '@tests/indexer/golden-index/vault.ts';

test('indexing the fixture vault writes the same FTS text as the recorded golden', async () => {
  const { fts } = await indexFixture(false);
  expect(fts.length).toBeGreaterThan(20);
  expect(fts).toEqual(golden);
}, 60_000);
