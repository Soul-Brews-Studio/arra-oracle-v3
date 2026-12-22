// #3388: a space with a tenants row and no token exists (library and m5 are such): a caller with no credential writes there.
import { expect, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master') });
server.addSpaceRow('row-co');

test('a write under a space that has only a row is 200', async () => {
  const res = await server.learn(asSpace('row-co'));
  expect(res.status, res.text).toBe(200);
  expect(server.rows('row-co')).toEqual([1, 1]);
});

test('a disabled space still exists: the gate does not answer for it', async () => {
  server.dbMod.sqlite.prepare("UPDATE tenants SET status = 'disabled' WHERE id = 'row-co'").run();
  const res = await server.learn(asSpace('row-co'));
  expect(res.json?.error ?? '').not.toContain('does not exist');
});
