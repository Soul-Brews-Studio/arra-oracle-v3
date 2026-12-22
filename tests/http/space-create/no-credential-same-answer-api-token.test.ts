// #3388: on a server with ARRA_API_TOKEN a caller with no credential gets the token check's 401 on /api for every space
// id. Someone who holds the API token but is no admin (the master token is another one) is known to the server: for an
// unknown space that caller gets the 403 that says an admin creates it.
import { expect, test } from 'bun:test';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';

const apiToken = secret('api');
const server = await mount({ ARRA_API_TOKEN: apiToken, ORACLE_MCP_HTTP_TOKEN: secret('master') });
server.addSpaceRow('hush');

test('no credential: the same 401 for a space that exists and one that does not', async () => {
  const known = await server.learn(asSpace('hush'));
  const unknown = await server.learn(asSpace('nope'));
  expect(known.status, known.text).toBe(401);
  expect(known.json.error).toBe('api_auth_required');
  expect([unknown.status, unknown.text]).toEqual([known.status, known.text]);
  expect(server.rows('nope')).toEqual([0, 0]);
});

test('the API token, not an admin: writes under the known space, 403 under the unknown one', async () => {
  expect((await server.learn({ ...asSpace('hush'), ...bearer(apiToken) })).status).toBe(200);
  const res = await server.learn({ ...asSpace('nope'), ...bearer(apiToken) });
  expect(res.status, res.text).toBe(403);
  expect(res.json.error).toContain('space "nope" does not exist on this server; an admin creates it');
  expect(server.rows('nope')).toEqual([0, 0]);
});
