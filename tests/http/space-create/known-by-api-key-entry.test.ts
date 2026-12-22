// #3388: a space with an ORACLE_TENANT_API_KEYS entry exists: its key holder writes (by X-API-Key alone, or with the header), no admin needed.
import { expect, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const spaceKey = secret('key');
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master'), ORACLE_TENANT_API_KEYS: `key-co=${spaceKey}` });

test('a write with the space API key is 200 though the space has no row yet', async () => {
  const res = await server.learn({ 'x-api-key': spaceKey });
  expect(res.status, res.text).toBe(200);
  expect(server.rows('key-co')).toEqual([1, 1]);
});

test('the key with its own space named in the header is 200 too', async () => {
  const res = await server.learn({ ...asSpace('key-co'), 'x-api-key': spaceKey });
  expect(res.status, res.text).toBe(200);
});

test('the key does not open a space of another name', async () => {
  const res = await server.learn({ ...asSpace('ghost-co'), 'x-api-key': spaceKey });
  expect(res.status).toBeGreaterThanOrEqual(400);
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
