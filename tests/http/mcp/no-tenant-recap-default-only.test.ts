// #3313: MCP oracle_recap with no tenant ranked and printed every tenant's notes. No tenant = the default tenant only.
import { expect, test } from 'bun:test';
import { dbMod } from '@tests/_support/all-spaces-kit.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRecap } from '@/tools/recap.ts';

const ctx = { db: dbMod.db, sqlite: dbMod.sqlite, repoRoot: process.cwd(), vectorStatus: 'connected', version: 'test' } as never;

test('oracle_recap with no tenant recaps the default tenant\'s notes only', async () => {
  const response = await runWithTenant(undefined, () => handleRecap(ctx, { limit: 20, maxTokens: 1200 }));
  const text = response.content[0].text;
  expect(text).toContain('self-');
  expect(text).not.toContain('cedar-');
  expect(text).not.toContain('blue-');
});
