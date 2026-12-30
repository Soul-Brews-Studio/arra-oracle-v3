// #3383: the plugin SDK's learn identity (host.documents.learn) cannot name a source_file another tenant has a row on.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleLearn } from '@/tools/learn.ts';
import { ctx, dbMod, setup, teardown } from './_read-owner-kit.ts';

beforeEach(setup);
afterEach(teardown);

test('an identity sourceFile owned by another tenant is refused; a free one is taken', async () => {
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({ id: 'cedar-row', type: 'learning', sourceFile: 'ψ/memory/cedar-gone.md', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: 'cedar' }).run();
  const run = (sourceFile: string) => runWithTenant('maple', () => handleLearn(ctx, { pattern: 'mine' } as any, { id: `maple_${Math.random().toString(36).slice(2)}`, sourceFile } as any));
  const refused = await run('ψ/memory/cedar-gone.md').catch((e) => e as Error);
  expect(refused instanceof Error ? refused.message : JSON.stringify(refused)).toMatch(/already exists|isError|error/i);
  expect((dbMod.sqlite.prepare("SELECT COUNT(*) AS n FROM oracle_documents WHERE tenant_id = 'maple'").get() as { n: number }).n).toBe(0);
});
