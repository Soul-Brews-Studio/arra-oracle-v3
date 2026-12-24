/** #3388: the whole-export proof needs the store's real row count. A missing, zero, text or low count proves nothing, so the
 *  write is refused; with the true count the answer is the right one (the other space's id is refused as another space's). */
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces } from '../_stamped-store.ts';
import { proxyRemote } from './_proxy-remote.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let remote: ReturnType<typeof proxyRemote>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); remote = proxyRemote(); });
beforeEach(() => { remote.held.clear(); remote.seed('memory:x', 'cedar'); remote.seed('memory:c1', 'cedar'); });
afterAll(() => { remote.stop(); env.close(); });

for (const [name, stats] of [['no count', {}], ['a count of 0 with rows stored', { count: 0 }], ['a count as text', { count: '2' }], ['a count one short', { count: 1 }], ['a fraction', { count: 1.5 }]] as const) {
  test(`${name}: no proof, maple's write over cedar's id is refused and nothing changes`, async () => {
    remote.state.stats = stats;
    try { await expect(remote.add('maple', 'memory:c1')).rejects.toThrow(/cannot say whose/); } finally { remote.state.stats = null; }
    expect([remote.held.get('memory:c1')?.document, remote.stamp('memory:c1')]).toEqual(['seed memory:c1', 'cedar']);
  });
}

test('the true count: cedar\'s id is refused as another space\'s, and maple writes a new id of its own', async () => {
  remote.state.stats = { count: 2 };
  try { await expect(remote.add('maple', 'memory:c1')).rejects.toThrow(/another space/); } finally { remote.state.stats = null; }
  await remote.add('maple', 'memory:m1');
  expect([remote.stamp('memory:c1'), remote.stamp('memory:m1')]).toEqual(['cedar', 'maple']);
});
