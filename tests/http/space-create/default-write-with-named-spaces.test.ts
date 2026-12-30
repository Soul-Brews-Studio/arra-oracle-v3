// #3388: the default space is never "new": no header, and an explicit `default`, write as before on a server that has named spaces.
import { expect, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master'), ORACLE_TENANT_TOKENS: `token-co=${secret('space')}` });
server.addSpaceRow('row-co');

test('a write with no tenant header is 200', async () => {
  const res = await server.learn();
  expect(res.status, res.text).toBe(200);
});

test('a write as X-Oracle-Tenant: default is 200, in any case', async () => {
  for (const id of ['default', 'Default', 'DEFAULT']) {
    const res = await server.learn(asSpace(id));
    expect([id, res.status, res.text.slice(0, 200)]).toEqual([id, 200, expect.any(String)]);
  }
  expect(server.rows('default')[1]).toBe(4);
});
