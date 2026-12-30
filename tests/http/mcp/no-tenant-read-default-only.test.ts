// #3313: an MCP read with no tenant (a stdio client, or an HTTP call without X-Oracle-Tenant) reads the default
// tenant only: oracle_list and oracle_search never return another tenant's notes.
import { expect, test } from 'bun:test';
import { COUNTS, TERM, dbMod } from '@tests/_support/all-spaces-kit.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

const ctx = { db: dbMod.db, sqlite: dbMod.sqlite, repoRoot: process.cwd(), vectorStatus: 'connected', version: 'test' } as never;
const textOf = (response: { content: Array<{ text: string }> }) => JSON.parse(response.content[0].text);

test('oracle_list with no tenant lists the default tenant\'s notes only', async () => {
  const { handleList } = await import('@/tools/list.ts');
  const body = textOf(await runWithTenant(undefined, () => handleList(ctx, { limit: 100 })));
  expect(body.total).toBe(COUNTS.default);
  expect(body.documents.every((doc: { id: string }) => doc.id.startsWith('self-'))).toBe(true);
});

test('oracle_search with no tenant finds the default tenant\'s notes only', async () => {
  const { handleSearch } = await import('@/tools/search.ts');
  const body = textOf(await runWithTenant(undefined, () => handleSearch(ctx, { query: TERM, mode: 'fts', limit: 50 })));
  expect(body.results.length).toBeGreaterThan(0);
  expect(body.results.every((hit: { id: string }) => hit.id.startsWith('self-'))).toBe(true);
});
