/** Under "Everything" most reads go out as the default space: when that one is refused, the refusal is the default space's. */
import { expect, test } from 'bun:test';
import { ask, refuse, server, space, spaceRefusal } from './refusal-env';

test('a read that leaves as the default space names the default space', async () => {
  space.setTenant('*');
  server.answer = refuse('X-Oracle-Tenant: * (all spaces) is not accepted here');
  await ask('/api/v1/search?q=tea');
  expect(spaceRefusal()).toBeNull();
  server.answer = refuse('tenant token required');
  await ask('/api/v1/stats');
  expect(spaceRefusal()).toEqual({ space: '', reason: 'no-token', words: 'tenant token required', late: false });
});
