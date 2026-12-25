// oracle_search (MCP) and host.documents.search (plugins) are the same tool: a named space gets vectors there too.
import { expect, test } from 'bun:test';
import { control } from './_tenant-vector-fixture.ts';

const { db, sqlite } = await import('@/db/index.ts');
const { runWithTenant } = await import('@/middleware/tenant.ts');
const { ensureVectorStoreConnected } = await import('@/vector/factory.ts');
const { handleSearch } = await import('@/tools/search.ts');

async function run(tenant: string, input: Record<string, unknown>) {
  const ctx = { db, sqlite, repoRoot: process.cwd(), vectorStatus: 'connected', version: 'test', vectorStore: await ensureVectorStoreConnected() } as never;
  const response = await runWithTenant(tenant, () => handleSearch(ctx, { query: 'wombat', limit: 5, ...input } as never));
  return JSON.parse(response.content[0].text) as { results: Array<{ id: string; source?: string }>; metadata: { vectorAvailable?: boolean; warning?: string } };
}

test('hybrid in a tenant returns its vector-only hit and nothing of another space', async () => {
  const body = await run('library', {});
  const ids = body.results.map((r) => r.id);
  expect(ids).toContain('lib-meaning');
  expect(ids.filter((id) => id.startsWith('other'))).toEqual([]);
  expect(body.metadata.vectorAvailable).toBe(true);
});

test('a failing store still answers with the tenant keyword hits', async () => {
  control.fail = true;
  try {
    const body = await run('library', {});
    expect(body.metadata.warning).toContain('FTS5'); // the tool's own fallback line, as in the default space
    expect(body.results.map((r) => r.id)).toEqual(['lib-keyword']);
  } finally { control.fail = false; }
});
