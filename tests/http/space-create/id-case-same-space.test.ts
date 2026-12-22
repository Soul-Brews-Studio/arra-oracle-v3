// #3388: one spelling per space. `Cedar` when `cedar` exists is the same space, so the write is let through; an id
// nobody created is refused in any case, and no spelling of it is stored.
import { expect, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master') });
server.addSpaceRow('cedar');

test('Cedar, CEDAR and cedar write the one space cedar', async () => {
  for (const id of ['Cedar', 'CEDAR', 'cedar']) expect([id, (await server.learn(asSpace(id))).status]).toEqual([id, 200]);
  expect(server.rows('cedar')).toEqual([1, 3]);
});

test('a space stored under another case by an earlier build is known too', async () => {
  server.addSpaceRow('Maple');
  expect((await server.learn(asSpace('maple'))).status).toBe(200);
});

test('an unknown id is refused in every case', async () => {
  for (const id of ['ghost-co', 'Ghost-Co', 'GHOST-CO']) expect([id, (await server.learn(asSpace(id))).status]).toEqual([id, 403]);
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
