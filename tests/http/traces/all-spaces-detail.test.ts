// GET /api/traces/<id> under * opens a trace from any space and names it (#3369); /chain stays one space.
import { expect, test } from 'bun:test';
import { ask, EVERYTHING } from '@tests/_support/traces-kit.ts';

test('a trace of each space opens under * with its tenant', async () => {
  for (const tenant of ['blue-river', 'cedar']) {
    const { status, body } = await ask(`/api/traces/${tenant}-root`, EVERYTHING);
    expect(status).toBe(200);
    expect(body.tenant).toBe(tenant);
    expect(body.traceId).toBe(`${tenant}-root`);
  }
});

test('under * a missing trace is a 404, and /chain is still refused as not all-spaces', async () => {
  expect((await ask('/api/traces/nope', EVERYTHING)).status).toBe(404);
  expect((await ask('/api/traces/cedar-root/chain', EVERYTHING)).status).toBe(400);
});
