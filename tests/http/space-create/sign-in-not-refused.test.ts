// #3388: sign-in and sign-out store nothing, so a browser that still holds the id of a space this server does not know
// reaches them as before (the route answers, not the gate). The other /api/auth writes stay behind the gate.
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master') });
const ghost = asSpace('ghost-co');
/** A sign-in form as the page posts it; the word typed is made here. */
const signIn = () => ({ password: randomUUID() });

test('POST /api/v1/auth/login under an unknown space is answered by the route', async () => {
  const res = await server.ask('POST', '/api/v1/auth/login', ghost, signIn());
  expect(res.status, res.text).toBe(400);
  expect(res.json).toEqual({ success: false, error: 'No password configured' });
});

test('POST /api/v1/auth/logout under an unknown space signs out', async () => {
  const res = await server.ask('POST', '/api/v1/auth/logout', ghost, {});
  expect(res.status, res.text).toBe(200);
  expect(res.json).toEqual({ success: true });
});

test('another /api/auth write is still 403', async () => {
  const res = await server.ask('POST', '/api/v1/auth/passkey/register/options', ghost, {});
  expect(res.status, res.text).toBe(403);
  expect(res.json.error).toContain('space "ghost-co" does not exist on this server');
});

test('no space was made', () => {
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
