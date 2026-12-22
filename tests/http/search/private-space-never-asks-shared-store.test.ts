// A private space's question is never embedded for, or searched in, the shared vector store (#3436): the store is not
// asked at all, in hybrid and in vector mode, over HTTP and through the MCP search leg. The answer is keyword only and
// says why. A space that is not private still searches by meaning.
import { expect, test } from 'bun:test';
import { control, search } from './_tenant-vector-fixture.ts';
import { sqlite } from '@/db/index.ts';

process.env.ORACLE_PRIVATE_SPACES = 'vault-a';
sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES ('vault-a','vault-a','active',1,1)").run();
sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('vault-a-kite','vault-a','learning','vault-a/k.md','[]',1,1,1)").run();
sqlite.prepare("INSERT INTO oracle_fts (id, content, concepts) VALUES ('vault-a-kite','the indigo kite likes the north wind','')").run();

for (const mode of ['hybrid', 'vector']) {
  test(`${mode} in a private space: keyword answer, the reason is said, the shared store is never asked`, async () => {
    control.asked.length = 0;
    const { status, body } = await search('vault-a', `q=kite&mode=${mode}&limit=10`);
    expect(status).toBe(200);
    expect(control.asked).toEqual([]);
    expect(body.vectorAvailable).toBe(false);
    expect(body.warning).toContain('a private space is not searched in the shared vector store');
    expect(body.results.map((r) => r.id)).toEqual(['vault-a-kite']);
  });
}

test('the MCP search leg returns nothing by meaning for a private space and never asks the store', async () => {
  const { vectorSearch } = await import('@/tools/search/vector.ts');
  const { runWithTenant } = await import('@/middleware/tenant.ts');
  const { legacyFilters } = await import('@/search/filters.ts');
  control.asked.length = 0;
  const store = { query: async () => { control.asked.push(-1); return { ids: [], distances: [], documents: [], metadatas: [] }; } };
  const ctx = { sqlite, vectorStore: store } as any;
  for (const model of [undefined, 'bge-m3']) {
    expect(await runWithTenant('vault-a', () => vectorSearch(ctx, 'kite', legacyFilters('all'), 5, model as any))).toEqual([]);
  }
  expect(control.asked).toEqual([]);
});

test('a space that is not private is still searched by meaning', async () => {
  control.asked.length = 0;
  const { body } = await search('library', 'q=wombat&limit=5');
  expect(body.vectorAvailable).toBe(true);
  expect(control.asked.length).toBeGreaterThan(0);
});
