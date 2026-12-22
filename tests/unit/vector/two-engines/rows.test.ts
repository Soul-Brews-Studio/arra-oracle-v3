// #3458, gates A5-A8 on both engines: by-id reads, removal and upsert by id, and metadata nobody can read.
import '@tests/_support/own-data-dir.ts';
import { describe, expect, test } from 'bun:test';
import { doc, ENGINES, freshDir, openStore, spoilMetadata } from '@tests/_support/two-engines-kit.ts';

const ODD = ["o'brien", 'per%cent', 'under_score', 'back\\slash', 'x" OR id IS NOT NULL --', 'note:entity:a'];
const sorted = async (store: ReturnType<typeof openStore>) => (await store.getAllMetadata(100)).ids.sort();

for (const engine of ENGINES) describe(engine, () => {
  test('by id: only the stored ones of those asked; a missing collection answers nothing', async () => {
    const store = openStore(engine, freshDir(engine));
    expect(await store.getMetadataByIds(['a'])).toEqual({ ids: [], metadatas: [] });
    await store.addDocuments([doc('a', 'cedar'), doc('b', 'maple')]);
    expect(await store.getMetadataByIds(['b', 'never'])).toEqual({ ids: ['b'], metadatas: [{ tenant_id: 'maple' }] });
    await store.close();
  });

  test('a removal takes exactly the ids named, odd characters taken literally', async () => {
    const store = openStore(engine, freshDir(engine));
    await store.addDocuments([...ODD, 'perXcent', 'underXscore', 'kept'].map((id) => doc(id)));
    await store.deleteDocuments([...ODD, 'never-there']);
    expect(await sorted(store)).toEqual(['kept', 'perXcent', 'underXscore']);
    await store.close();
  });

  test('a write by id replaces its row, also when one batch names an id twice: the last one wins', async () => {
    const store = openStore(engine, freshDir(engine));
    await store.addDocuments([doc('a', 'cedar'), doc('a', 'maple')]); // the first write of a collection too
    await store.addDocuments([doc('b', 'cedar'), doc('b', 'maple'), doc('a', 'cedar')]);
    expect((await store.getStats()).count).toBe(2);
    expect(await store.getMetadataByIds(['a'])).toEqual({ ids: ['a'], metadatas: [{ tenant_id: 'cedar' }] });
    expect(await store.getMetadataByIds(['b'])).toEqual({ ids: ['b'], metadatas: [{ tenant_id: 'maple' }] });
    await store.close();
  });

  for (const text of ['', 'not json', '{"tenant_id":']) test(`metadata stored as ${JSON.stringify(text)} reads as null, never as unstamped`, async () => {
    const dir = freshDir(engine), store = openStore(engine, dir);
    await store.addDocuments([doc('a')]);
    await spoilMetadata(engine, dir, 'a', text);
    expect(await store.getMetadataByIds(['a'])).toEqual({ ids: ['a'], metadatas: [null] });
    let seen: unknown;
    await store.deleteDocumentsGuarded!(['a'], (read) => { seen = read(['a']).metadatas; });
    expect(seen).toEqual([null]);
    await store.close();
  });
});
