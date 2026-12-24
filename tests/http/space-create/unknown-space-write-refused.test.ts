// #3388: creating a space is an admin act. POST /api/learn from a caller who is not an admin, under a space id this
// server does not know, is 403 with a JSON message a hosted Studio can read, and it leaves no tenants row and no note.
import { expect, test } from 'bun:test';
import { HOSTED, asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master') });

test('a non-admin write under an unknown space is 403 and creates nothing', async () => {
  const res = await server.learn({ ...asSpace('ghost-co'), origin: HOSTED });
  expect(res.status, res.text).toBe(403);
  expect(res.json).toEqual({ success: false, error: expect.stringContaining('space "ghost-co" does not exist on this server; an admin creates it') });
  expect(res.headers.get('content-type')).toContain('application/json');
  expect(res.headers.get('access-control-allow-origin')).toBe(HOSTED);
  expect(res.headers.get('access-control-allow-credentials')).toBe('true');
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});

test('an origin that is not on the allow-list gets the 403 without CORS headers', async () => {
  const res = await server.learn({ ...asSpace('ghost-co'), origin: 'https://evil.example' });
  expect(res.status).toBe(403);
  expect(res.headers.get('access-control-allow-origin')).toBeNull();
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});

test('a wrong Bearer is not an admin either', async () => {
  const res = await server.learn({ ...asSpace('ghost-co'), authorization: `Bearer ${secret('wrong')}` });
  expect(res.status).toBe(403);
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
