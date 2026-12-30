// Setting a relic token must not turn Everything into a 403 for a caller without the master token (#3374).
import { afterEach, expect, test } from 'bun:test';
import { ask, EVERYTHING, setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('only relic=<token> set: * without the master token is a 200 and holds no relic row', async () => {
  undo = setEnv({ ORACLE_TENANT_TOKENS: 'relic=relic-secret', ORACLE_MCP_HTTP_TOKEN: 'the-master' });
  const { status, body } = await ask('/api/list?limit=100', EVERYTHING);
  expect(status).toBe(200);
  expect(body.results.some((row: { tenant: string }) => row.tenant === 'relic')).toBe(false);
});
