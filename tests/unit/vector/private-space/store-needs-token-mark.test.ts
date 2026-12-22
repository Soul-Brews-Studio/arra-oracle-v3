// The private store opens and answers only where the space's own token was shown (#3436).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { runWithTenant } from '@/middleware/tenant.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { privateStoreFor } from '@/vector/private-store.ts';
import { asRelic, errorOf, fakeEmbedder, relicOn, seedStore } from '@tests/_support/private-store-kit.ts';

const local = fakeEmbedder();
const { dir, undo } = relicOn(local.url);
const REFUSED = 'the space was not opened with its token';
beforeAll(() => seedStore(dir, [{ id: 'n1', text: 'made-up amber' }]));
afterAll(async () => { await closeLanceStores(); undo(); await local.stop(); });

test('with the mark it answers', async () => {
  expect(await asRelic(async () => (await privateStoreFor('relic')).count())).toBe(1);
  expect((await asRelic(async () => (await privateStoreFor('relic')).search('find amber', 5))).map((hit) => hit.id)).toEqual(['n1']);
});

test('no context, the space id alone, or another space: refused before the disk is read', async () => {
  const reads: string[] = [], real = fs.lstatSync;
  fs.lstatSync = ((file: string, options: never) => { reads.push(String(file)); return real(file, options); }) as never;
  try {
    for (const work of [
      () => privateStoreFor('relic'),
      () => runWithTenant('relic', () => privateStoreFor('relic')),
      () => asRelic(() => privateStoreFor('cedar')),
      () => asRelic(() => runWithTenant('cedar', () => privateStoreFor('relic'))),
      () => asRelic(() => runWithTenant(undefined, () => privateStoreFor('relic'))),
    ]) {
      const error = await errorOf(work);
      expect(error).toMatchObject({ code: 'vector_store_unavailable', message: REFUSED });
    }
  } finally { fs.lstatSync = real; }
  expect(reads).toEqual([]);
});

test('a store handed to work without the mark does not answer, and its text is not embedded', async () => {
  const store = await asRelic(() => privateStoreFor('relic'));
  const asked = local.asked.length;
  for (const run of [<T>(work: () => T) => work(), <T>(work: () => T) => runWithTenant('relic', work), <T>(work: () => T) => asRelic(() => runWithTenant('cedar', work))]) {
    expect((await errorOf(() => run(() => store.count()))).message).toBe(REFUSED);
    expect((await errorOf(() => run(() => store.ids()))).message).toBe(REFUSED);
    expect((await errorOf(() => run(() => store.search('amber', 5)))).message).toBe(REFUSED);
  }
  expect(local.asked.length).toBe(asked);
});

test('it gives out three reads and nothing else', async () => {
  expect(Object.keys(await asRelic(() => privateStoreFor('relic'))).sort()).toEqual(['count', 'ids', 'search']);
});
