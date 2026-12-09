/** MCP oracle_search {model:"multi"} reaches the same fused path as the HTTP route (#3176): it used to resolve to the primary alone. */
import { expect, test } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setupMultiFixture } from './_multi-fixture.ts';

const fixture = setupMultiFixture();
const { createDatabase } = await import('@/db/index.ts');
const { handleSearch } = await import('@/tools/search.ts');
const { vectorSearch } = await import('@/tools/search/vector.ts');

test('oracle_search model=multi fuses every enabled collection by rank', async () => {
  const connection = createDatabase(join(mkdtempSync(join(tmpdir(), 'multi-mcp-')), 'oracle.db'));
  const ctx = { db: connection.db, sqlite: connection.sqlite, repoRoot: fixture.dir, vectorStore: {} as any, vectorStatus: 'connected', version: 'test' } as any;

  // the vector leg itself: fused by rank, the same order as the HTTP route
  const fused = await vectorSearch(ctx, 'anything', 'all', 10, 'multi');
  expect(fused.map((r) => r.id)).toEqual(['a', 'd', 'b', 'c', 'e']);
  expect(fused[0].models).toEqual(['gemma-ane', 'bge-m3']);

  const response = await handleSearch(ctx, { query: 'anything', mode: 'vector', model: 'multi', limit: 5 });
  const body = JSON.parse(response.content[0].text);

  const ids = body.results.map((r: any) => r.id);
  expect(new Set(ids)).toEqual(new Set(['a', 'b', 'c', 'd', 'e']));
  expect(body.results.find((r: any) => r.id === 'a').models).toEqual(['gemma-ane', 'bge-m3']);
  expect(body.metadata.models.map((m: any) => m.key)).toEqual(['gemma-ane', 'bge-m3', 'blank', 'down']);
  expect(body.metadata.models.find((m: any) => m.key === 'down').skipped).toBe('connection refused');
  expect(fixture.asked).not.toContain('off');
});
