/** #3388: two model keys (two collections) on one proxy endpoint are one store. Two spaces that write the same new id at the
 *  same moment, one through each model, get one winner and one refusal. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces } from '../_stamped-store.ts';
import { proxyRemote } from './_proxy-remote.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let remote: ReturnType<typeof proxyRemote>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); remote = proxyRemote(); });
afterAll(() => { remote.stop(); env.close(); });

test('cedar through model a and maple through model b race on one new id: exactly one write lands', async () => {
  remote.state.slowMs = 15;
  const [cedar, maple] = await Promise.allSettled([remote.add('cedar', 'memory:new', 'a'), remote.add('maple', 'memory:new', 'b')]);
  remote.state.slowMs = 0;
  expect([cedar.status, maple.status]).toEqual(['fulfilled', 'rejected']);
  expect((maple as PromiseRejectedResult).reason.message).toMatch(/another space/);
  expect([remote.held.get('memory:new')?.document, remote.stamp('memory:new')]).toEqual(['cedar text', 'cedar']);
});
