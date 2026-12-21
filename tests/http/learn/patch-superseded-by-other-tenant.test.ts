// #3383: PUT /api/learn/:id (the update route) with supersededBy naming another tenant's document linked across tenants.
import { expect, test } from 'bun:test';
import { dbMod, repoRoot } from './_tenant-kit.ts';
void repoRoot;
const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { createTenantFetch } = await import('@/middleware/tenant.ts');
const handler = createTenantFetch((request) => learnRoutes.handle(request));
const now = Date.UTC(2026, 11, 22);
dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('acme', 'acme', 'active', now, now);
const put = (id: string, tenantId: string) => dbMod.db.insert(dbMod.oracleDocuments).values({
  id, tenantId, type: 'learning', sourceFile: `ψ/memory/learnings/${id}.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, createdBy: 't',
}).run();
put('mine-old', 'default'); put('mine-new', 'default'); put('acme-doc', 'acme');
const patch = async (body: unknown) => {
  const res = await handler(new Request('http://local/api/learn/mine-old', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.clone().json().catch(async () => ({ raw: await res.text() })) as any };
};
const linked = () => (dbMod.sqlite.prepare('SELECT superseded_by FROM oracle_documents WHERE id = ?').get('mine-old') as { superseded_by: string | null }).superseded_by;

test('supersededBy naming another tenant\'s document is 400 and writes nothing', async () => {
  const r = await patch({ supersededBy: 'acme-doc' });
  expect(r.status, JSON.stringify(r.body)).toBe(400);
  expect(linked()).toBeNull();
});

test('supersededBy naming a document in the same tenant still links; null clears', async () => {
  expect((await patch({ supersededBy: 'mine-new' })).status).toBe(200);
  expect(linked()).toBe('mine-new');
  expect((await patch({ supersededBy: null })).status).toBe(200);
  expect(linked()).toBeNull();
});
