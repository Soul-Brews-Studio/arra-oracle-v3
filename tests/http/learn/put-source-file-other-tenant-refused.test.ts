// #3383: PUT /api/learn/:id with a sourceFile another tenant owns is 400 and changes nothing; an own or free file still works.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { dbMod, postLearn, repoRoot } from './_tenant-kit.ts';
const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const handler = createTenantFetch((request) => learnRoutes.handle(request));
const now = Date.UTC(2026, 11, 22);
for (const id of ['cedar', 'maple']) dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, id, 'active', now, now);
fs.mkdirSync(path.join(repoRoot, 'ψ/memory'), { recursive: true });
fs.writeFileSync(path.join(repoRoot, 'ψ/memory/cedar.md'), 'CEDAR-SECRET');
dbMod.db.insert(dbMod.oracleDocuments).values({
  id: 'cedar-doc', tenantId: 'cedar', type: 'learning', sourceFile: 'ψ/memory/cedar.md', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, createdBy: 'indexer',
}).run();
const put = async (id: string, body: unknown, tenant = 'maple') => {
  const res = await handler(new Request(`http://local/api/learn/${id}`, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-oracle-tenant': tenant }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() as any };
};
const fileOf = (id: string) => (dbMod.sqlite.prepare('SELECT source_file FROM oracle_documents WHERE id = ?').get(id) as { source_file: string }).source_file;

test('retargeting a row onto another tenant\'s file (any spelling) is 400 and the row keeps its file', async () => {
  const made = await postLearn({ pattern: 'mine' }, { 'x-oracle-tenant': 'maple' });
  const id = made.body.id as string;
  const before = fileOf(id);
  for (const sourceFile of ['ψ/memory/cedar.md', 'ψ/memory/./cedar.md', 'ψ/memory//cedar.md', 'ψ/MEMORY/CEDAR.md', 'ψ/tenants/cedar/x.md']) {
    const r = await put(id, { sourceFile });
    expect(r.status, `${sourceFile} ${JSON.stringify(r.body)}`).toBe(400);
    expect(r.body.error).toContain('another space');
    expect(fileOf(id)).toBe(before);
  }
});

test('a free sourceFile is still accepted', async () => {
  const made = await postLearn({ pattern: 'mine too' }, { 'x-oracle-tenant': 'maple' });
  const r = await put(made.body.id, { sourceFile: 'ψ/memory/learnings/free-file.md' });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
});
