// #3458, gates A9-A11 on both engines: the store-side filter, the counts, and the whole read.
import '@tests/_support/own-data-dir.ts';
import { describe, expect, test } from 'bun:test';
import { doc, ENGINES, freshDir, openStore, unitOf } from '@tests/_support/two-engines-kit.ts';

const NOTES = Array.from({ length: 30 }, (_, i) => doc(`n${i}`, i % 3 === 0 ? 'maple' : 'cedar', `made-up note w${i}`));

for (const engine of ENGINES) describe(engine, () => {
  test('`where` keeps only rows with that value, nearest first', async () => {
    const store = openStore(engine, freshDir(engine));
    await store.addDocuments(NOTES);
    const found = await store.query('asked w3', 30, { tenant_id: 'maple' });
    expect(found.ids[0]).toBe('n3');
    expect(found.ids.length).toBe(10);
    expect(new Set(found.metadatas.map((m) => m.tenant_id))).toEqual(new Set(['maple']));
    expect((await store.query('asked w3', 30, { tenant_id: 'nobody' })).ids).toEqual([]);
    expect((await store.queryByVector!(unitOf('w4'), 3)).ids[0]).toBe('n4');
    expect((await store.queryById('n4', 3)).ids).not.toContain('n4');
    await expect(store.queryById('never', 3)).rejects.toThrow('No embedding found');
    await store.close();
  });

  test('counts are the rows; a collection that does not exist counts 0', async () => {
    const dir = freshDir(engine), store = openStore(engine, dir);
    await store.addDocuments(NOTES);
    const fresh = openStore(engine, dir), absent = openStore(engine, dir, 'absent');
    await fresh.connect(); await absent.connect();
    expect([await fresh.getStats(), await fresh.getStatsStrict!()]).toEqual([{ count: 30 }, { count: 30 }]);
    expect((await fresh.getCollectionInfo()).count).toBe(30);
    expect([await absent.getStats(), await absent.getStatsStrict!()]).toEqual([{ count: 0 }, { count: 0 }]);
    await store.close(); await fresh.close(); await absent.close();
  });

  test('the whole read of a filled collection is never empty, also before anything else opened it', async () => {
    const dir = freshDir(engine), store = openStore(engine, dir);
    await store.addDocuments(NOTES);
    const one = openStore(engine, dir), two = openStore(engine, dir);
    await one.connect(); await two.connect();
    expect((await one.getAllMetadata(100)).ids.length).toBe(30);
    expect((await two.getAllEmbeddings(100)).ids.length).toBe(30);
    await store.close(); await one.close(); await two.close();
  });
});
