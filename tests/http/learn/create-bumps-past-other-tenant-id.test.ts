// #3328: the auto-id probe in POST /api/learn was tenant-scoped, but the id is one primary key across tenants. Another
// tenant holding the generated id made the request fail 409 'Learning id unavailable' instead of bumping to `-2`.
import { expect, test } from 'bun:test';
import { dbMod, postLearn } from './_tenant-kit.ts';
import { slugFor } from '@/routes/learn/content.ts';

test('another tenant holds the generated id: the new learning bumps to -2, not 409', async () => {
  const pattern = 'tenant collision probe';
  const date = new Date().toISOString().slice(0, 10);
  const slug = slugFor(pattern);
  const now = Date.now();
  dbMod.db.insert(dbMod.oracleDocuments).values({
    id: `learning_${date}_${slug}`, tenantId: 'acme', type: 'learning', sourceFile: `ψ/memory/learnings/acme-${slug}.md`,
    concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now,
  }).run();
  const res = await postLearn({ pattern }, { 'X-Oracle-Tenant': 'beta' });
  expect(res.status).toBe(200);
  expect(res.body.id).toBe(`learning_${date}_${slug}-2`);
});
