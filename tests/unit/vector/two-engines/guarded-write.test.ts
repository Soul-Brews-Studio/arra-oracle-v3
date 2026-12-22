// #3458, gates A1-A3 and A13 on both engines: the check runs inside the write, one writer at a time across processes.
import '@tests/_support/own-data-dir.ts';
import { describe, expect, test } from 'bun:test';
import type { StoredGuard } from '@/vector/adapter.ts';
import { doc, ENGINES, freshDir, holdLock, lockFile, openStore } from '@tests/_support/two-engines-kit.ts';

const stamps = async (store: ReturnType<typeof openStore>, ids: string[]) => {
  const read = await store.getMetadataByIds(ids);
  return Object.fromEntries(read.ids.map((id, i) => [id, (read.metadatas[i] as { tenant_id: string }).tenant_id]));
};
/** Throws when any of the ids it is shown is stored already. */
const onlyNew = (...ids: string[]): StoredGuard => (read) => { if (read(ids).ids.length > 0) throw new Error('taken'); };

for (const engine of ENGINES) describe(engine, () => {
  test('the guard reads what another connection stored, and its throw writes and removes nothing', async () => {
    const dir = freshDir(engine), one = openStore(engine, dir), two = openStore(engine, dir);
    let seen: unknown;
    await one.addDocumentsGuarded!([doc('memory:a')], (read) => { seen = read(['memory:a']); });
    expect(seen).toEqual({ ids: [], metadatas: [] });
    await expect(two.addDocumentsGuarded!([doc('memory:b', 'maple'), doc('memory:a', 'maple')], onlyNew('memory:a', 'memory:b'))).rejects.toThrow('taken');
    expect(await stamps(two, ['memory:a', 'memory:b'])).toEqual({ 'memory:a': 'cedar' });
    await expect(two.deleteDocumentsGuarded!(['memory:a'], onlyNew('memory:a'))).rejects.toThrow('taken');
    expect((await one.getStats()).count).toBe(1);
    await two.deleteDocumentsGuarded!(['memory:a'], () => {});
    expect((await one.getStats()).count).toBe(0);
    await one.close(); await two.close();
  });

  test('two connections that add one new id at the same moment: one wins', async () => {
    const dir = freshDir(engine), one = openStore(engine, dir), two = openStore(engine, dir);
    await one.addDocuments([doc('memory:seed')]);
    const race = await Promise.allSettled([
      one.addDocumentsGuarded!([doc('memory:new', 'cedar')], onlyNew('memory:new')),
      two.addDocumentsGuarded!([doc('memory:new', 'maple')], onlyNew('memory:new')),
    ]);
    expect(race.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await stamps(one, ['memory:new'])).toEqual({ 'memory:new': race[0]!.status === 'fulfilled' ? 'cedar' : 'maple' });
    await one.close(); await two.close();
  });

  test('nothing is written or removed while another process holds the write lock', async () => {
    const dir = freshDir(engine), store = openStore(engine, dir);
    await store.addDocuments([doc('a'), doc('keep')]);
    const holder = await holdLock(lockFile(engine, dir));
    const writes = [store.addDocuments([doc('b')]), store.deleteDocuments(['a'])].map((write) => write.then(() => 'done', () => 'refused'));
    await Bun.sleep(300);
    expect((await store.getMetadataByIds(['a', 'b'])).ids).toEqual(['a']);
    holder.kill('SIGKILL'); await holder.exited;
    await Promise.all(writes); // sqlite-vec refuses at once, lancedb waits: both are fine, neither wrote under the lock
    await store.addDocuments([doc('b')]); await store.deleteDocuments(['a']);
    expect((await store.getMetadataByIds(['a', 'b', 'keep'])).ids.sort()).toEqual(['b', 'keep']);
    await store.close();
  });

  test('two connections can make the same collection at once', async () => {
    const dir = freshDir(engine), stores = [openStore(engine, dir), openStore(engine, dir), openStore(engine, dir)];
    await Promise.all(stores.map((store) => store.ensureCollection()));
    await Promise.all(stores.map((store, i) => store.addDocuments([doc(`n${i}`)])));
    expect((await stores[0]!.getStats()).count).toBe(3);
    await Promise.all(stores.map((store) => store.close()));
  });
});
