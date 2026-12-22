// #3383: a file indexed by two spaces is readable by each owner under a spelling that only differs by `./` or
// doubled slashes; a real alias (case variant) still fails closed.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { runWithTenant } from '@/middleware/tenant.ts';
import { handleRead } from '@/tools/read.ts';
import { ctx, dbMod, plant, setup, teardown } from './_read-owner-kit.ts';

beforeEach(async () => {
  await setup();
  plant('ψ/memory/both.md', 'BOTH', 'maple', 'b-maple');
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({ id: 'b-cedar', type: 'learning', sourceFile: 'ψ/memory/both.md', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, tenantId: 'cedar' }).run();
});
afterEach(teardown);

test('the owner reads a shared file through ./ and // spellings', async () => {
  for (const f of ['ψ/memory/both.md', './ψ/memory/both.md', 'ψ//memory/both.md']) {
    const res = await runWithTenant('maple', () => handleRead(ctx, { file: f }));
    expect(res.content[0].text, f).toContain('BOTH');
  }
});

test('a case-variant alias of a shared file fails closed', async () => {
  const res = await runWithTenant('maple', () => handleRead(ctx, { file: 'ψ/memory/BOTH.md' }));
  expect(res.isError).toBe(true);
  expect(res.content[0].text).not.toContain('"content"');
});
