// GET /api/doc/<id> under * is a 404 for a private space's note (#3374).
import { afterEach, expect, test } from 'bun:test';
import { ask, EVERYTHING, setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('a relic doc id under * is 404, a cedar id opens', async () => {
  undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: 'the-master' });
  const master = { ...EVERYTHING, authorization: 'Bearer the-master' };
  expect((await ask('/api/doc/relic-note', master)).status).toBe(404);
  expect((await ask('/api/doc/cedar-0', master)).status).toBe(200);
});
