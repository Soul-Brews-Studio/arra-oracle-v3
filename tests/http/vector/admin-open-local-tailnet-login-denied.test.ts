// Open local mode is for the machine itself. A tailnet login arriving through `tailscale serve` is 403 and named, never a silent pass.
import { expect, test } from 'bun:test';
import { asLogin, write } from './admin-kit.ts';

test('open local mode: a tailnet login is 403 naming the login', async () => {
  const res = await write({}, asLogin('guest@acme.test'));
  expect(res.status).toBe(403);
  expect(res.body.error).toContain('guest@acme.test');
});
