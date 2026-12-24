// GET /api/tenants/:id answers 404 for a private space, as if it did not exist (#3374).
import { expect, test } from 'bun:test';
import { ask } from '@tests/_support/private-space-kit.ts';

test('relic is a 404, cedar is a 200', async () => {
  expect((await ask('/api/tenants/relic')).status).toBe(404);
  expect((await ask('/api/tenants/cedar')).status).toBe(200);
});
