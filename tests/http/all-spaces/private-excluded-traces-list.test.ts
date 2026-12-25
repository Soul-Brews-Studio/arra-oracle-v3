// GET /api/traces under * lists no trace of a private space (#3374).
import { afterEach, expect, test } from 'bun:test';
import { ask, EVERYTHING, setEnv } from '@tests/_support/private-space-kit.ts';

let undo = () => {};
afterEach(() => undo());

test('the all-spaces trace list leaves relic out, total included', async () => {
  undo = setEnv({ ORACLE_MCP_HTTP_TOKEN: 'the-master' });
  const { status, body } = await ask('/api/traces', { ...EVERYTHING, authorization: 'Bearer the-master' });
  expect(status).toBe(200);
  const ids = body.traces.map((trace: { traceId: string }) => trace.traceId);
  expect(ids).toContain('cedar-trace');
  expect(ids).not.toContain('relic-trace');
  expect(body.total).toBe(ids.length);
});
