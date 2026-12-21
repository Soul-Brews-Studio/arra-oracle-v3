// A private space is never listed: GET /api/tenants (Studio picker, Vaults, home stats) leaves it out, count included (#3374).
import { expect, test } from 'bun:test';
import { ask } from '@tests/_support/private-space-kit.ts';

test('GET /api/tenants has no relic and count matches', async () => {
  const { status, body } = await ask('/api/tenants');
  expect(status).toBe(200);
  const ids = body.tenants.map((row: { id: string }) => row.id);
  expect(ids).toContain('cedar');
  expect(ids).not.toContain('relic');
  expect(body.count).toBe(ids.length);
});
