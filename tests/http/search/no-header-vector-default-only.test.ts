// #3313: the vector leg of a search with no tenant (no X-Oracle-Tenant header, or an MCP client with none) dropped no
// hit by tenant, so a vector store that holds another tenant's note answered with it. No tenant = the default tenant.
import { afterEach, expect, test } from 'bun:test';
import { GEMMA, setupMultiFixture } from './_multi-fixture.ts';

setupMultiFixture(); // the primary collection answers a, b, c
const { sqlite, db } = await import('@/db/index.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES ('cedar', 'cedar', 'active', 1, 1)").run();
const TENANT: Record<string, string> = { a: 'default', b: 'cedar', c: 'default' };
for (const [id] of GEMMA) {
  sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at)
    VALUES (?, ?, 'learning', ?, '[]', 1, 1, 1)`).run(id, TENANT[id], `ψ/${id}.md`);
  sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `wombat ${id}`, '');
}
const { default: routes } = await import('@/routes/search/routes.gen.ts');
const saved = process.env.ORACLE_TENANT_TOKENS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });

const idsOf = (results: Array<{ id: string }>) => results.map((hit) => hit.id).sort();

test('GET /api/search mode=vector with no tenant header: the default tenant\'s hits only', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token';
  const res = await routes.handle(new Request('http://local/api/search?q=wombat&mode=vector&limit=10'));
  const body = await res.json() as { results: Array<{ id: string }> };
  expect(res.status).toBe(200);
  expect(idsOf(body.results)).toEqual(['a', 'c']);
});

test('oracle_search mode=vector with no tenant: the default tenant\'s hits only', async () => {
  const { ensureVectorStoreConnected } = await import('@/vector/factory.ts');
  const ctx = { db, sqlite, repoRoot: process.cwd(), vectorStatus: 'connected', version: 'test', vectorStore: await ensureVectorStoreConnected() } as never;
  const { handleSearch } = await import('@/tools/search.ts');
  const response = await runWithTenant(undefined, () => handleSearch(ctx, { query: 'wombat', mode: 'vector', limit: 10 }));
  const body = JSON.parse(response.content[0].text) as { results: Array<{ id: string }> };
  expect(idsOf(body.results)).toEqual(['a', 'c']);
});
