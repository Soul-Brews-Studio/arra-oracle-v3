// oracle_search trace: true inside an MCP call for tenant t1 writes the trace with tenant_id t1.
import { afterAll, expect, test } from 'bun:test';
import { answer, cleanup, ctx, dbMod, FOUND, handleSearch, tenantMod, traceRows } from './_trace-kit.ts';

afterAll(cleanup);

const now = Date.now();
dbMod.db.insert(dbMod.oracleDocuments).values({ id: 't1-doc', tenantId: 't1', type: 'learning', sourceFile: 'ψ/t1.md', concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now }).run();
dbMod.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run('t1-doc', `${FOUND} in t1`, '');

test('the trace lands in the caller\'s space', async () => {
  const body = answer(await tenantMod.runWithTenant('t1', () => handleSearch(ctx, { query: FOUND, mode: 'fts', trace: true })));
  expect(body.results.map((r: { id: string }) => r.id)).toEqual(['t1-doc']);
  expect(body.traceId).toBeString();
  expect(traceRows().find((r) => r.traceId === body.traceId)?.tenantId).toBe('t1');
});
