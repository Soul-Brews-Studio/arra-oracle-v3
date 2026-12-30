// GET /api/traces/<id> under * is a 404 for a private space's trace (#3374).
import { afterEach, expect, test } from 'bun:test';
import { ask, EVERYTHING, setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('relic-trace under * is 404, cedar-trace opens', async () => {
  undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: 'the-master' });
  const master = { ...EVERYTHING, authorization: 'Bearer the-master' };
  expect((await ask('/api/traces/relic-trace', master)).status).toBe(404);
  expect((await ask('/api/traces/cedar-trace', master)).status).toBe(200);
});
