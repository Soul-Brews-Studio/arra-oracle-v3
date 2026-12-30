// #3313: GET /api/read?id= (handleRead, shared with MCP oracle_read) looked an id up with no tenant clause when the
// request had no tenant header, so it returned another tenant's note. No tenant header = the default tenant only.
import { afterEach, expect, test } from 'bun:test';
import { askFull } from '@tests/_support/all-spaces-kit.ts';

const saved = process.env.ORACLE_TENANT_TOKENS;
afterEach(() => { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; });

test('no tenant header: GET /api/v1/read?id=<another tenant\'s id> is not found; the default tenant\'s id reads', async () => {
  process.env.ORACLE_TENANT_TOKENS = 'cedar=cedar-token';
  const foreign = await askFull('/api/v1/read?id=cedar-0');
  expect(foreign.status).toBe(404);
  expect(foreign.text).not.toContain('note cedar-0');
  const own = await askFull('/api/v1/read?id=self-0');
  expect(own.status).toBe(200);
  expect(own.text).toContain('note self-0');
});
