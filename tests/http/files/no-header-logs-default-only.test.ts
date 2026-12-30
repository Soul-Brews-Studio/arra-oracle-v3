// #3313: GET /api/logs with no tenant header returned every tenant's search_log rows (their query text and result
// ids). No tenant header = the default tenant's log rows only.
import { afterEach, expect, test } from 'bun:test';
import { askFull, dbMod } from '@tests/_support/all-spaces-kit.ts';

const saved = process.env.ORACLE_TENANT_TOKENS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });

const log = dbMod.sqlite.prepare('INSERT INTO search_log (query, tenant_id, type, mode, results_count, created_at) VALUES (?, ?, ?, ?, ?, ?)');
log.run('cedar-secret-query', 'cedar', 'all', 'fts', 1, Date.now());
log.run('default-own-query', 'default', 'all', 'fts', 1, Date.now());

test('no tenant header: GET /api/v1/logs lists the default tenant\'s searches only', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token';
  const { status, text } = await askFull('/api/v1/logs?limit=50');
  expect(status).toBe(200);
  expect(text).toContain('default-own-query');
  expect(text).not.toContain('cedar-secret-query');
});
