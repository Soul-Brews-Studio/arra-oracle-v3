// Under X-Oracle-Tenant: * only the trace list and one trace by id answer; linked-chain and every write refuse (#3369).
import { expect, test } from 'bun:test';
import { ask, EVERYTHING } from '@tests/_support/traces-kit.ts';

test('GET /api/traces/<id>/linked-chain under * is 400', async () => {
  expect((await ask('/api/traces/cedar-root/linked-chain', EVERYTHING)).status).toBe(400);
});

test('writes under * are 400: create, distill, link, unlink', async () => {
  const writes: Array<[string, string, unknown]> = [
    ['/api/traces', 'POST', { query: 'q' }],
    ['/api/traces/cedar-root/distill', 'POST', { awakening: 'a' }],
    ['/api/traces/cedar-root/link', 'POST', { nextId: 'cedar-child' }],
    ['/api/traces/cedar-root/link?direction=next', 'DELETE', undefined],
  ];
  for (const [route, method, body] of writes) {
    const { status, body: answer } = await ask(route, EVERYTHING, method, body);
    expect(status).toBe(400);
    expect(answer.error).toContain('Writes are never all-spaces');
  }
});
