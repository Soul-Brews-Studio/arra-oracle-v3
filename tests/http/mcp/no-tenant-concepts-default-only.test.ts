// #3313: MCP oracle_concepts with no tenant counted every tenant's concepts. No tenant = the default tenant only.
import { expect, test } from 'bun:test';
import { dbMod } from '@tests/_support/all-spaces-kit.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleConcepts } from '@/tools/concepts.ts';

dbMod.sqlite.prepare(`UPDATE oracle_documents SET concepts = '["cedar-only-concept"]' WHERE id = 'cedar-0'`).run();
dbMod.sqlite.prepare(`UPDATE oracle_documents SET concepts = '["default-own-concept"]' WHERE id = 'self-0'`).run();
const ctx = { db: dbMod.db, sqlite: dbMod.sqlite, repoRoot: process.cwd(), vectorStatus: 'connected', version: 'test' } as never;

test('oracle_concepts with no tenant lists the default tenant\'s concepts only', async () => {
  const response = await runWithTenant(undefined, () => handleConcepts(ctx, { limit: 50 }));
  const text = response.content[0].text;
  expect(text).toContain('default-own-concept');
  expect(text).not.toContain('cedar-only-concept');
});
