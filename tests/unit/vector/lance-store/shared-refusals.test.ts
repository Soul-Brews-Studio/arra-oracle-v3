// What the general opener refuses for a shared folder (#3436, #3458): one other users can write, and any call from a private space.
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { runWithTenant } from '@/middleware/tenant.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { DOORS, errorOf, fakeEmbedder, relicOn, seedStore } from '@tests/_support/private-store-kit.ts';

const local = fakeEmbedder(), shared = DOORS[0]!;
let undo = () => {};
beforeEach(async () => { ({ undo } = relicOn(local.url)); await seedStore(shared.dir(), [{ id: 'n1', text: 'made-up amber' }], shared.collection); local.asked.length = 0; });
afterEach(async () => { await closeLanceStores(); undo(); });
afterAll(local.stop);

test.each([0o775, 0o757, 0o777])('mode %o on the folder or the table: refused, also after opening', async (mode) => {
  const store = await shared.open();
  for (const folder of [shared.dir(), path.join(shared.dir(), `${shared.collection}.lance`)]) {
    const before = fs.statSync(folder).mode;
    fs.chmodSync(folder, mode);
    expect((await errorOf(shared.open)).message).toBe('the vector folder is not safe to open');
    expect((await errorOf(() => store.count())).message).toBe('the vector folder is not safe to open');
    fs.chmodSync(folder, before);
  }
  fs.chmodSync(shared.dir(), 0o755);
  expect(await store.count()).toBe(1);
});

test('a private space gets nothing from it and its question is not embedded; another space does', async () => {
  const store = await shared.open();
  for (const work of [shared.open, () => store.count(), () => store.search('amber', 1)]) {
    expect((await errorOf(() => runWithTenant('relic', work as () => Promise<unknown>))).message).toBe('a private space does not use a shared vector store');
  }
  expect(local.asked).toEqual([]);
  expect(await runWithTenant('acme', () => store.count())).toBe(1);
});
