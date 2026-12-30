// #3383: POST /api/learn naming a sourceFile another tenant has a row on is 400, even when the file is not on disk.
import { expect, test } from 'bun:test';
import { dbMod, postLearn } from './_tenant-kit.ts';
const now = Date.UTC(2026, 11, 22);
for (const id of ['cedar', 'maple']) dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, id, 'active', now, now);
dbMod.db.insert(dbMod.oracleDocuments).values({
  id: 'cedar-row', tenantId: 'cedar', type: 'learning', sourceFile: 'ψ/memory/cedar-gone.md', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, createdBy: 'indexer',
}).run();

test('a create onto another tenant\'s source_file is 400 and adds no row', async () => {
  const r = await postLearn({ pattern: 'mine', sourceFile: 'ψ/memory/cedar-gone.md' }, { 'x-oracle-tenant': 'maple' });
  expect(r.status, JSON.stringify(r.body)).toBe(400);
  expect(r.body.error).toContain('another space');
  expect((dbMod.sqlite.prepare("SELECT COUNT(*) AS n FROM oracle_documents WHERE tenant_id = 'maple'").get() as { n: number }).n).toBe(0);
});

test('a create onto a free sourceFile still works', async () => {
  const r = await postLearn({ pattern: 'mine', sourceFile: 'ψ/memory/learnings/free-create.md' }, { 'x-oracle-tenant': 'maple' });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
});
