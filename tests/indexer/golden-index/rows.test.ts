import { expect, test } from 'bun:test';
import golden from '@tests/indexer/golden-index/rows.golden.json';
import { indexFixture } from '@tests/indexer/golden-index/vault.ts';

test('indexing the fixture vault writes the same oracle_documents rows as the recorded golden', async () => {
  const { rows } = await indexFixture(false);
  expect(rows.length).toBeGreaterThan(20);
  expect(rows).toEqual(golden);
}, 60_000);
