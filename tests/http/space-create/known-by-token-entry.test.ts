// #3388: a space with an ORACLE_TENANT_TOKENS entry exists (a plugin's own space is one): its token holder writes, no admin needed.
import { expect, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const spaceToken = secret('space');
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master'), ORACLE_TENANT_TOKENS: `token-co=${spaceToken}` });

test('a write with the space token is 200 though the space has no row yet', async () => {
  expect(server.rows('token-co')).toEqual([0, 0]);
  const res = await server.learn(asSpace('token-co', spaceToken));
  expect(res.status, res.text).toBe(200);
  expect(server.rows('token-co')).toEqual([1, 1]);
});

test('another space on the same server is still unknown', async () => {
  expect((await server.learn(asSpace('ghost-co'))).status).toBe(403);
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
