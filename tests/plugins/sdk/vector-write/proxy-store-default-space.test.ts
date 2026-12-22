/** #3388: a store that reads nothing back by id. A default-space plugin still adds and updates its vectors there, proven by
 *  the store's whole export, on a single-user server and once a named space exists (where another space's id is refused). */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces } from '../_stamped-store.ts';
import { proxyRemote } from './_proxy-remote.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let remote: ReturnType<typeof proxyRemote>;
beforeAll(async () => { env = await openSdkTestDb(); remote = proxyRemote(); });
afterAll(() => { remote.stop(); env.close(); });
const add = (tenant: string | undefined, id: string, text: string) => remote.add(tenant, id, 'a', text);

test('single-user server: add and update; the store is still read whole first, so a stamp that names another space would refuse', async () => {
  await add(undefined, 'memory:a', 'one');
  await add(undefined, 'memory:a', 'two');
  expect(remote.held.get('memory:a')).toMatchObject({ document: 'two', metadata: { tenant_id: 'default' } });
  expect(remote.state.exports).toBe(2);
});

test('once a named space exists: its own ids still, proven by the export; another space\'s id is refused', async () => {
  seedSpaces(env.dbMod);
  remote.held.set('memory:c1', { id: 'memory:c1', document: 'cedar text', metadata: { tenant_id: 'cedar' } });
  await add(undefined, 'memory:a', 'three');
  await add('default', 'memory:b', 'new');
  await expect(add(undefined, 'memory:c1', 'mine now')).rejects.toThrow(/another space/);
  await expect(add('maple', 'memory:a', 'mine now')).rejects.toThrow(/another space/);
  expect([remote.held.get('memory:a')?.document, remote.held.get('memory:b')?.document, remote.held.get('memory:c1')?.document]).toEqual(['three', 'new', 'cedar text']);
  expect(remote.state.exports).toBeGreaterThan(0);
});
