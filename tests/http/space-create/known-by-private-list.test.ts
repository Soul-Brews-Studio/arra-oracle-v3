// #3388: a private space (ORACLE_PRIVATE_SPACES, with its own token entry) exists: its token holder writes, no admin needed.
import { expect, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const spaceToken = secret('private');
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master'), ORACLE_PRIVATE_SPACES: 'vault-co', ORACLE_TENANT_TOKENS: `vault-co=${spaceToken}` });

test('a write with the private space token is 200', async () => {
  const res = await server.learn(asSpace('vault-co', spaceToken));
  expect(res.status, res.text).toBe(200);
  expect(server.rows('vault-co')).toEqual([1, 1]);
});

test('without its token the private space stays closed, as before', async () => {
  const res = await server.learn(asSpace('vault-co'));
  expect(res.status).toBe(400);
  expect(server.rows('vault-co')).toEqual([1, 1]);
});
