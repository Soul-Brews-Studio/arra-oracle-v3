// #3388: the one caller trusted with a rowless id of the default space on a store that reads nothing back is the server itself; a plugin is not.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '@tests/plugins/sdk/_db.ts';
import { seedSpaces } from '@tests/plugins/sdk/_stamped-store.ts';
import { writeOwned } from '@/plugins/sdk/vector-ownership.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => env.close());

const write = (caller: 'plugin' | 'server', written: string[]) => writeOwned('c', {}, ['memory:x'], 'nothing was written', { plain: async () => { written.push(caller); } }, caller);

test('server: written; plugin: refused; a named space is refused under either name', async () => {
  const written: string[] = [];
  await write('server', written);
  await expect(write('plugin', written)).rejects.toThrow(/cannot say whose/);
  await expect(runWithTenant('maple', () => write('server', written))).rejects.toThrow(/cannot say whose/);
  expect(written).toEqual(['server']);
});

test('the server is still refused an id whose document row is another space\'s', async () => {
  await expect(writeOwned('c', {}, ['cedar-1__chunk_0'], 'nothing was written', { plain: async () => {} }, 'server')).rejects.toThrow(/another space/);
});
