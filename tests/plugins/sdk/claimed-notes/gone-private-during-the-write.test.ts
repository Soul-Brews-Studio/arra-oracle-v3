// A store with no transaction takes time to write. A note that is made private, moved or deleted meanwhile: its vector is deleted again and the job fails (#3436).
import { expect, spyOn, test } from 'bun:test';
import { setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { realStore, unitEmbedder } from '../vector-write/_real-store.ts';
import { newHost, useNotes, workBatch } from './_kit.ts';

const kit = useNotes();
const toPrivate = () => { process.env.ORACLE_PRIVATE_SPACES = 'relic'; kit.run("UPDATE oracle_documents SET tenant_id = 'relic' WHERE id = 'c1'"); };
const CHANGES: Array<[string, () => void, string]> = [
  ['moved into a private space', toPrivate, 'in a private space'],
  ['its space became private', () => { process.env.ORACLE_PRIVATE_SPACES = 'cedar'; }, 'in a private space'],
  ['moved to another space', () => kit.run("UPDATE oracle_documents SET tenant_id = 'maple' WHERE id = 'c1'"), 'not in the space it was in'],
  ['deleted', () => kit.run("DELETE FROM oracle_documents WHERE id = 'c1'"), 'the note went'],
];

/** A plain store: `during` runs once, after the rows of c1 landed and before the write is done. */
function slowStore(during: () => void, options: { deleteFails?: boolean; writeFails?: boolean } = {}) {
  const held = new Set<string>();
  let once = true;
  const store = {
    query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }),
    getMetadataByIds: async () => ({ ids: [], metadatas: [] }),
    addDocuments: async (docs: Array<{ id: string }>) => {
      for (const { id } of docs) held.add(id);
      await Bun.sleep(1);
      if (once && held.has('c1')) { once = false; during(); if (options.writeFails) throw new Error('timed out'); }
    },
    deleteDocuments: async (ids: string[]) => { if (options.deleteFails) throw new Error('disk full'); for (const id of ids) held.delete(id); },
  };
  setHostVectorBackend({ models: () => ({ m: { collection: 'c', model: 'm' } }), store: async () => store as never, embedder: () => unitEmbedder });
  return held;
}
const seed = () => {
  for (const space of ['maple', 'relic']) kit.note(`${space}-1`, space);
  kit.note('c1', 'cedar'); kit.note('c2', 'cedar'); kit.job('j1', 'c1'); kit.job('j2', 'c2');
};

test.each(CHANGES)('%s: no vector of it is left, its job is not done, an open note of the batch has its vector', async (what, change) => {
  seed();
  const held = slowStore(change);
  await workBatch(newHost());
  const open = what !== 'its space became private'; // c2 is in that space too
  expect([...held]).toEqual(open ? ['c2'] : []);
  expect(kit.row('j2').status).toBe(open ? 'done' : 'error');
  expect((kit.env.dbMod.sqlite.query("SELECT status FROM indexing_jobs WHERE id = 'j1'").get() as { status: string } | null)?.status).not.toBe('done');
});

test.each(CHANGES)('%s, and the write says it failed: the vector may have landed, so it is deleted too', async (_what, change, message) => {
  seed();
  const held = slowStore(change, { writeFails: true }), host = newHost();
  await host.indexing!.claim('m', 5);
  await expect((await host.vector!.connect('m')).addDocuments([{ id: 'c1', document: 'x', metadata: {} }])).rejects.toThrow(message);
  expect([...held]).toEqual([]);
});

test('the vector cannot be deleted: a loud error with no id or text, and the job is not done', async () => {
  seed();
  slowStore(toPrivate, { deleteFails: true });
  const errors = spyOn(console, 'error').mockImplementation(() => {});
  const host = newHost();
  await host.indexing!.claim('m', 5);
  const said = await (await host.vector!.connect('m')).addDocuments([{ id: 'c1', document: 'words', metadata: {} }]).then(() => 'fine', (e: Error) => e.message);
  const logged = errors.mock.calls.flat().join(' ');
  errors.mockRestore();
  expect(said).toContain('could not be deleted');
  expect(logged).toContain('could NOT be deleted');
  expect(said + logged).not.toMatch(/c1|cedar|relic|words/);
});

test('with no claim too: a plugin\'s write of its own space\'s note that is made private meanwhile', async () => {
  kit.note('relic-1', 'relic'); kit.note('c1', 'default');
  const held = slowStore(toPrivate);
  await expect((await newHost().vector!.connect('m')).addDocuments([{ id: 'c1', document: 'x', metadata: {} }])).rejects.toThrow('in a private space');
  expect([...held]).toEqual([]);
});

test('one call with two notes of the space: only the one that moved loses its vector', async () => {
  seed();
  const held = slowStore(toPrivate), host = newHost();
  await host.indexing!.claim('m', 5);
  await expect((await host.vector!.connect('m')).addDocuments(['c1', 'c2'].map((id) => ({ id, document: 'x', metadata: {} })))).rejects.toThrow('in a private space');
  expect([...held]).toEqual(['c2']);
});

test('with no claim, made private while the store is asked what it holds: nothing is written at all', async () => {
  kit.note('relic-1', 'relic'); kit.note('c1', 'default');
  const written: unknown[] = [];
  const store = { query: async () => ({}), getMetadataByIds: async () => { toPrivate(); return { ids: [], metadatas: [] }; }, addDocuments: async (docs: unknown[]) => { written.push(...docs); }, deleteDocuments: async () => {} };
  setHostVectorBackend({ models: () => ({ m: { collection: 'c', model: 'm' } }), store: async () => store as never, embedder: () => unitEmbedder });
  await expect((await newHost().vector!.connect('m')).addDocuments([{ id: 'c1', document: 'x', metadata: {} }])).rejects.toThrow('another space');
  expect(written).toEqual([]);
});

test('the real LanceDB: made private while it writes, the vector is gone afterwards', async () => {
  const store = await realStore('lancedb');
  await store.connect(); await store.ensureCollection();
  seed();
  const host = newHost(), add = store.addDocuments.bind(store);
  await host.indexing!.claim('m', 5);
  let landed: string[] = [];
  store.addDocuments = async (docs) => { await add(docs); landed = (await store.getMetadataByIds!(['c1'])).ids; toPrivate(); };
  await expect((await host.vector!.connect('m')).addDocuments([{ id: 'c1', document: 'x', metadata: {} }])).rejects.toThrow('in a private space');
  expect(landed).toEqual(['c1']);
  expect((await store.getMetadataByIds!(['c1'])).ids).toEqual([]);
  await store.close();
});
