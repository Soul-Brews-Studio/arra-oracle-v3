// `arra-cli import` can put a note in another space: the list has it for the space it left, so its vector goes (#3436).
import { afterAll, expect, test } from 'bun:test';
import { ask, dbMod, local, stored, todo } from '@tests/_support/private-live-kit.ts';
import { reindex } from '@tests/_support/private-live-notes.ts';
import { importVaultDocuments } from '@/cli/commands/import.ts';

afterAll(local.stop);

test('the old space loses the vector, the new one gets it', async () => {
  await reindex('relic', { moving: 'made-up heath' });
  await ask('relic', 'GET', '/api/tiers');
  const row = { id: 'moving', tenantId: 'cedar', type: 'learning', sourceFile: 'ψ/memory/moving.md', concepts: '[]', createdAt: 1, updatedAt: 2, indexedAt: 2 };
  importVaultDocuments(dbMod, [row]);
  expect(todo().map((line) => line.space).sort()).toEqual(['cedar', 'relic']);
  await ask('relic', 'GET', '/api/tiers');
  await ask('cedar', 'GET', '/api/tiers');
  expect([await stored('relic'), (await stored('cedar')).map((line) => line.id)]).toEqual([[], ['moving']]);
});
