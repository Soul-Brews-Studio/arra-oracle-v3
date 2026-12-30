// Writes are never all-spaces (#3299): any write that carries X-Oracle-Tenant: * is a 400, before it reaches a route,
// so nothing is written to the default tenant under a label that says "every space".
import { expect, test } from 'bun:test';
import { ask, EVERYTHING } from '@tests/_support/all-spaces-kit.ts';

for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
  test(`${method} with the all-spaces marker is 400`, async () => {
    const { status, body } = await ask('/api/learn', { ...EVERYTHING, 'content-type': 'application/json' }, method);
    expect(status).toBe(400);
    expect(body.error).toContain('Writes are never all-spaces');
  });
}
