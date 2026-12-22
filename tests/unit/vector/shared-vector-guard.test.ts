// The guard itself (#3436): deny by default for a private space, untouched for every other caller.
import { afterAll, expect, test } from 'bun:test';
import { setEnv } from '@tests/_support/env-undo.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { guardSharedEmbedder, guardSharedStore, isSharedVectorRefusal, PrivateSpaceSharedVectorRefused, requestNamesPrivateSpace } from '@/vector/shared-vector-guard.ts';

const undo = setEnv({ ORACLE_PRIVATE_SPACES: 'Vault-A' });
afterAll(undo);

const asked: string[] = [];
const raw = {
  label: 'c',
  connect: async () => { asked.push('connect'); }, close: async () => { asked.push('close'); },
  getStats: async () => ({ count: 3 }), getCollectionInfo: async () => ({ count: 3, name: 'c' }),
  query: async (text: string) => { asked.push(`query ${text}`); return { ids: ['x'] }; },
  queryById: async () => { asked.push('queryById'); return { ids: [] }; },
  addDocuments: async () => { asked.push('addDocuments'); },
  aMethodAddedNextYear: async () => { asked.push('new'); return 1; },
};
const store = guardSharedStore(raw);

test('a private space: every method that is not lifecycle or a count is refused, and the store is not reached', async () => {
  asked.length = 0;
  for (const call of [() => store.query('kite'), () => store.queryById(), () => store.addDocuments(), () => store.aMethodAddedNextYear()]) {
    const error = await runWithTenant('vault-a', () => call()).then(() => null, (e: unknown) => e);
    expect(error).toBeInstanceOf(PrivateSpaceSharedVectorRefused);
    expect(isSharedVectorRefusal(error)).toBe(true);
    expect((error as PrivateSpaceSharedVectorRefused).status).toBe(400);
  }
  expect(asked).toEqual([]);
});

test('a private space may still connect, close and read a count', async () => {
  asked.length = 0;
  await runWithTenant('vault-a', async () => { await store.connect(); expect(await store.getStats()).toEqual({ count: 3 }); expect((await store.getCollectionInfo()).name).toBe('c'); await store.close(); });
  expect(asked).toEqual(['connect', 'close']);
  expect(store.label).toBe('c');
});

test('the default space, a named space that is not private and no space at all are not touched', async () => {
  for (const space of [undefined, 'default', 'library']) {
    asked.length = 0;
    expect(await runWithTenant(space, () => store.query('kite'))).toEqual({ ids: ['x'] });
    expect(await runWithTenant(space, () => store.aMethodAddedNextYear())).toBe(1);
    expect(asked).toEqual(['query kite', 'new']);
  }
});

test('the check is made when the method is called, not when the store was made or fetched', async () => {
  const fetchedInPrivate = runWithTenant('vault-a', () => store.query);
  expect(await runWithTenant('library', () => fetchedInPrivate('kite'))).toEqual({ ids: ['x'] });
  const fetchedOutside = store.query;
  expect(await runWithTenant('vault-a', () => fetchedOutside('kite')).then(() => 'answered', () => 'refused')).toBe('refused');
});

test('the embedder: embed is refused for a private space, everything else passes through', async () => {
  const texts: string[][] = [];
  const embedder = guardSharedEmbedder({ name: 'fake', dimensions: 3, extra: 'kept', embed: async (t: string[]) => { texts.push(t); return t.map(() => [1, 2, 3]); } } as any);
  expect([embedder.name, embedder.dimensions, (embedder as any).extra]).toEqual(['fake', 3, 'kept']);
  expect(await runWithTenant('vault-a', () => embedder.embed(['kite'])).then(() => 'answered', (e) => isSharedVectorRefusal(e))).toBe(true);
  expect(texts).toEqual([]);
  expect(await runWithTenant('library', () => embedder.embed(['kite']))).toEqual([[1, 2, 3]]);
});

test('every embedder the server makes is guarded', async () => {
  const { createEmbeddingProvider } = await import('@/vector/embeddings.ts');
  const realFetch = globalThis.fetch; let sent = 0;
  globalThis.fetch = (async () => { sent++; return Response.json({ embeddings: [[1, 2, 3]] }); }) as any;
  try {
    for (const provider of [createEmbeddingProvider('ollama', 'm'), createEmbeddingProvider('ollama', 'm', { url: 'http://127.0.0.1:9' } as any)]) {
      expect(await runWithTenant('vault-a', () => provider.embed(['kite'])).then(() => 'answered', (e) => isSharedVectorRefusal(e))).toBe(true);
    }
    expect(sent).toBe(0);
    await runWithTenant('library', () => createEmbeddingProvider('ollama', 'm').embed(['kite'])).catch(() => undefined);
    expect(sent).toBeGreaterThan(0); // the same call from a space that is not private does go out
  } finally { globalThis.fetch = realFetch; }
});

test('a request that names a private space is known before the space is in context; unreadable credentials count as private', () => {
  const named = (headers: Record<string, string>) => requestNamesPrivateSpace(new Request('http://local/api/search', { headers }));
  expect(named({ 'x-oracle-tenant': 'vault-a' })).toBe(true);
  expect(named({ 'x-oracle-tenant': 'VAULT-A' })).toBe(true);
  expect(named({ 'x-oracle-tenant': 'library' })).toBe(false);
  expect(named({})).toBe(false);
});

test('the remote vector client sends nothing for a private space', async () => {
  const { createVectorProxy } = await import('@/server/vector-proxy.ts');
  const realFetch = globalThis.fetch; let sent = 0;
  globalThis.fetch = (async () => { sent++; return Response.json({ results: [] }); }) as any;
  try {
    const remote = createVectorProxy('http://vector.example')!;
    const ask = () => remote.search({ q: 'kite', limit: 3, offset: 0, mode: 'vector' } as any);
    expect(await runWithTenant('vault-a', ask).then(() => 'answered', (e) => isSharedVectorRefusal(e))).toBe(true);
    expect(sent).toBe(0);
    await runWithTenant('library', ask);
    expect(sent).toBe(1);
  } finally { globalThis.fetch = realFetch; }
});

test('a plugin asking the host for vectors is refused in a private space, also with a replaced backend', async () => {
  const sdk = await import('@/plugins/sdk/vector.ts');
  const reached: string[] = [];
  sdk.setHostVectorBackend({
    models: () => ({ m: { collection: 'c', model: 'm' } }) as any,
    store: async () => ({ query: async () => { reached.push('query'); return { ids: [], documents: [], metadatas: [], distances: [] }; } }) as any,
    embedder: () => ({ embed: async () => { reached.push('embed'); return [[1]]; } }) as any,
  });
  try {
    const host = sdk.createHostVector('a-plugin', false);
    for (const call of [() => host.search('kite'), () => host.embed(['kite']), () => host.connect()]) {
      expect(await runWithTenant('vault-a', () => call() as Promise<unknown>).then(() => 'answered', (e) => isSharedVectorRefusal(e))).toBe(true);
    }
    expect(reached).toEqual([]);
    await runWithTenant('library', () => host.embed(['kite']));
    expect(reached).toEqual(['embed']);
  } finally { sdk.setHostVectorBackend(null); }
});

test("the reranker is not sent a private space's notes", async () => {
  const undoUrl = setEnv({ ORACLE_RERANKER_URL: 'http://rerank.example' });
  const { rerankCandidates } = await import('@/server/reranker.ts');
  const realFetch = globalThis.fetch; let sent = 0;
  globalThis.fetch = (async () => { sent++; return Response.json({ results: [] }); }) as any;
  try {
    const input = { query: 'kite', candidates: [{ t: 'the indigo kite' }, { t: 'the grey owl' }], getText: (n: { t: string }) => n.t };
    const kept = await runWithTenant('vault-a', () => rerankCandidates(input));
    expect([sent, kept.reranked, kept.results.length]).toEqual([0, false, 2]);
    await runWithTenant('library', () => rerankCandidates(input));
    expect(sent).toBe(1);
  } finally { globalThis.fetch = realFetch; undoUrl(); }
});
