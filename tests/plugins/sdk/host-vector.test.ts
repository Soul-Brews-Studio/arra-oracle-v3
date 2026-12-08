/** host.vector (#3153): core's collections, search, embed and a connected store; writes need host.write: ["vector"]. */
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { openSdkTestDb } from './_db.ts';
import { createHostVector, setHostVectorBackend, type HostVectorBackend } from '@/plugins/sdk/vector.ts';

const calls: unknown[][] = [];
const hits = { ids: ['m1'], documents: ['text'], metadatas: [{ type: 'memory' }], distances: [0.1] };
const backend: HostVectorBackend = {
  models: () => ({
    'bge-m3': { collection: 'oracle_bge', model: 'bge-m3', adapter: 'lancedb', endpoint: 'http://secret:1', qdrantApiKey: 'k', cfApiToken: 't' },
    nomic: { collection: 'oracle_nomic', model: 'nomic-embed' },
  }),
  store: async (key) => ({
    query: async (...args) => { calls.push(['query', key, ...args]); return hits; },
    addDocuments: async (docs) => { calls.push(['add', key, docs]); },
    deleteDocuments: async (ids) => { calls.push(['delete', key, ids]); },
  }),
  embedder: (key) => ({ embed: async (texts, type) => { calls.push(['embed', key, texts, type]); return texts.map((t) => [t.length]); } }),
};
afterEach(() => { setHostVectorBackend(null); calls.length = 0; });

describe('host.vector', () => {
  test('models() lists collection, model and adapter, never an endpoint, key or token', async () => {
    setHostVectorBackend(backend);
    expect(await createHostVector('p', false).models()).toEqual({
      'bge-m3': { collection: 'oracle_bge', model: 'bge-m3', adapter: 'lancedb' },
      nomic: { collection: 'oracle_nomic', model: 'nomic-embed' },
    });
  });

  test('search() goes to the default collection (bge-m3), or the one named, with limit and where', async () => {
    setHostVectorBackend(backend);
    const vector = createHostVector('p', false);
    expect(await vector.search('hello', { limit: 7, where: { type: 'memory' } })).toEqual(hits);
    await vector.search('again', { model: 'nomic' });
    expect(calls).toEqual([['query', 'bge-m3', 'hello', 7, { type: 'memory' }], ['query', 'nomic', 'again', undefined, undefined]]);
  });

  test('embed() uses that collection\'s embedder and passes the type', async () => {
    setHostVectorBackend(backend);
    expect(await createHostVector('p', false).embed(['ab', 'cde'], { model: 'nomic', type: 'query' })).toEqual([[2], [3]]);
    expect(calls).toEqual([['embed', 'nomic', ['ab', 'cde'], 'query']]);
  });

  test('a model that is not configured is an error that names what is', async () => {
    setHostVectorBackend(backend);
    const vector = createHostVector('p', false);
    await expect(vector.search('x', { model: 'nope' })).rejects.toThrow('no embedding model "nope" (configured: bge-m3, nomic)');
    await expect(vector.embed(['x'], { model: 'nope' })).rejects.toThrow('no embedding model "nope"');
    await expect(vector.connect('nope')).rejects.toThrow('no embedding model "nope"');
  });

  test('with no bge-m3 the first collection is the default; with none, an error', async () => {
    setHostVectorBackend({ ...backend, models: () => ({ only: { collection: 'c', model: 'm' } }) });
    await createHostVector('p', false).search('x');
    expect(calls[0]?.[1]).toBe('only');
    setHostVectorBackend({ ...backend, models: () => ({}) });
    await expect(createHostVector('p', false).search('x')).rejects.toThrow('no embedding models configured');
  });

  test('connect(): query always; addDocuments and deleteDocuments only with write: ["vector"]', async () => {
    setHostVectorBackend(backend);
    const readOnly = await createHostVector('memory', false).connect();
    expect(await readOnly.query('q', 3)).toEqual(hits);
    await expect(readOnly.addDocuments([{ id: 'memory:1', document: 'd', metadata: {} }])).rejects.toThrow('plugin memory cannot write vectors: add "host": { "write": ["vector"] }');
    await expect(readOnly.deleteDocuments(['memory:1'])).rejects.toThrow('cannot write vectors');
    expect(calls.map((c) => c[0])).toEqual(['query']);

    const writer = await createHostVector('memory', true).connect('nomic');
    await writer.addDocuments([{ id: 'memory:1', document: 'd', metadata: { type: 'memory' } }]);
    await writer.deleteDocuments(['memory:1']);
    expect(calls.slice(1)).toEqual([['add', 'nomic', [{ id: 'memory:1', document: 'd', metadata: { type: 'memory' } }]], ['delete', 'nomic', ['memory:1']]]);
  });

  test('a store that cannot delete single documents says so', async () => {
    setHostVectorBackend({ ...backend, store: async () => ({ query: async () => hits, addDocuments: async () => {} }) });
    await expect((await createHostVector('p', true).connect()).deleteDocuments(['x'])).rejects.toThrow('cannot delete single documents');
  });
});

describe('host.vector against core\'s own factory', () => {
  let env: Awaited<ReturnType<typeof openSdkTestDb>>;
  beforeAll(async () => { env = await openSdkTestDb(); }); // its own data dir: no vector-server.json of this machine
  afterAll(() => env.close());
  test('models() answers from the configured collections and carries only the three public fields', async () => {
    const models = await createHostVector('p', false).models();
    expect(Object.keys(models).length).toBeGreaterThan(0);
    for (const model of Object.values(models)) expect(Object.keys(model).every((k) => ['collection', 'model', 'adapter'].includes(k))).toBe(true);
  });
});
