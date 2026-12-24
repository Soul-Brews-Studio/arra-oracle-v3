// #3313: GET /api/doc/:id with no tenant (no X-Oracle-Tenant header, an empty one, or one of spaces) read any tenant's
// note by id, so leaving the header off got past that tenant's token. No tenant header = the default tenant only.
import { afterEach, expect, test } from 'bun:test';
import { askFull } from '@tests/_support/all-spaces-kit.ts';

const saved = process.env.ORACLE_TENANT_TOKENS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });

test('no tenant header: GET /api/v1/doc/<another tenant\'s id> is 404, the default tenant\'s id is 200', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token,blue-river=blue-token';
  for (const headers of [{}, { 'X-Oracle-Tenant': '' }, { 'X-Oracle-Tenant': '   ' }]) {
    expect((await askFull('/api/v1/doc/cedar-0', headers)).status).toBe(404);
    expect((await askFull('/api/v1/doc/self-0', headers)).status).toBe(200);
  }
});
