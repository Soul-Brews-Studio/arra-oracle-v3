// #3388: an admin's write under a new space id works as before: the master token as Bearer, and the row is there afterwards.
import { expect, test } from 'bun:test';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';

const master = secret('master');
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: master });

test('the master token writes the first note of a new space, and the space exists afterwards', async () => {
  const res = await server.learn({ ...asSpace('fresh-co'), ...bearer(master) });
  expect(res.status, res.text).toBe(200);
  expect(server.rows('fresh-co')).toEqual([1, 1]);
});

test('once it exists, a caller with no credential writes there too', async () => {
  const res = await server.learn(asSpace('fresh-co'));
  expect(res.status, res.text).toBe(200);
  expect(server.rows('fresh-co')).toEqual([1, 2]);
});

test('POST /api/tenants with the master token makes a space, and a non-admin then writes into it', async () => {
  const made = await server.ask('POST', '/api/v1/tenants', bearer(master), { id: 'made-co' });
  expect(made.status, made.text).toBe(200);
  expect((await server.learn(asSpace('made-co'))).status).toBe(200);
  expect(server.rows('made-co')).toEqual([1, 1]);
});
