// A private space never meets the shared vector store or the shared embedder (#3436), on ANY route of the whole server.
// The routes come from the route table (scripts/gen-routes.ts), so a route added tomorrow is walked the day it is added.
// The store is a counting engine made through the real factory; the embedder and any remote vector service talk HTTP, so
// an outbound fetch that carries the question is counted too. As a private space: both counters stay 0. As a space that is not private: the same
// walk does reach the store, which proves the counters count.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';
import { scanRoutes } from '../../../scripts/gen-routes.ts';

const calls: string[] = [];
const fetched: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
  // Counted when the caller's words leave: the question ("kite") or the note's id in the URL or the body. A status probe carries neither.
  const sent = `${String(input?.url ?? input)} ${typeof init?.body === 'string' ? init.body : ''} ${typeof input?.text === 'function' ? await input.clone().text() : ''}`;
  if (sent.includes('kite')) fetched.push(sent.slice(0, 120));
  return Response.json({ embeddings: [[0.1, 0.2, 0.3]], embedding: [0.1, 0.2, 0.3], data: [{ embedding: [0.1, 0.2, 0.3] }] });
}) as typeof fetch;
afterAll(() => { globalThis.fetch = realFetch; });

const hits = { ids: ['lib-kite'], distances: [0.1], documents: ['the indigo kite'], metadatas: [{ type: 'learning', tenant_id: 'library' }] };
const said = <T>(name: string, answer: T) => async () => { calls.push(name); return answer; };
const { registerVectorEngine } = await import('@/vector/engine-registry.ts');
registerVectorEngine({ name: 'counting', create: () => ({
  connect: async () => {}, close: async () => {}, getStats: async () => ({ count: 1 }), getCollectionInfo: async () => ({ count: 1, name: 'c' }),
  ensureCollection: said('ensureCollection', undefined), deleteCollection: said('deleteCollection', undefined),
  addDocuments: said('addDocuments', undefined), deleteDocuments: said('deleteDocuments', undefined),
  query: said('query', hits), queryById: said('queryById', hits), queryByVector: said('queryByVector', hits),
  listIdsByPrefix: said('listIdsByPrefix', ['lib-kite']), getMetadataByIds: said('getMetadataByIds', { ids: ['lib-kite'], metadatas: hits.metadatas }),
  getAllMetadata: said('getAllMetadata', { ids: ['lib-kite'], metadatas: hits.metadatas }),
  getAllEmbeddings: said('getAllEmbeddings', { ids: ['lib-kite'], embeddings: [[0.1, 0.2, 0.3]], metadatas: hits.metadatas }),
} as any) });

const dir = tempDir('shared-vector-walk-');
fs.writeFileSync(path.join(dir, 'vector-server.json'), JSON.stringify({
  version: '1.0', enabled: true, host: '127.0.0.1', port: 8081, dataPath: dir, embeddingEndpoint: '',
  collections: { walk: { collection: 'col_walk', model: 'walk', provider: 'ollama', adapter: 'counting', dataPath: dir, embedder: { backend: 'ollama', model: 'walk' }, enabled: true, primary: true } },
}));
const master = secret('master');
const spaceToken = secret('vault');
const server = await mount({
  ORACLE_DATA_DIR: dir, ORACLE_DB_PATH: path.join(dir, 'oracle.db'), ORACLE_MCP_HTTP_TOKEN: master, ORACLE_PRIVATE_SPACES: 'vault-a',
  ORACLE_TENANT_TOKENS: `vault-a=${spaceToken}`, ORACLE_VECTOR_DB: 'counting', ORACLE_EMBEDDER: 'ollama', ORACLE_VECTOR_ENABLED: '1', ORACLE_DISABLE_LOCAL_VECTOR: 'false',
});
for (const [space, id] of [['vault-a', 'vault-a-kite'], ['library', 'lib-kite']]) {
  server.addSpaceRow(space);
  server.dbMod.sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES (?, ?, 'learning', ?, '[]', 1, 1, 1)").run(id, space, `${space}/k.md`);
  server.dbMod.sqlite.prepare("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, 'the indigo kite likes the north wind', '')").run(id);
}

// A second private note the walk never names, so no walked write can have changed it: the keyword answer must still find it.
server.dbMod.sqlite.prepare("INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES ('vault-a-owl', 'vault-a', 'learning', 'vault-a/o.md', '[]', 1, 1, 1)").run();
server.dbMod.sqlite.prepare("INSERT INTO oracle_fts (id, content, concepts) VALUES ('vault-a-owl', 'the grey owl waits for dusk', '')").run();

/** Writes that start a job, install, sign in or change the server's own setup are not walked: they are not ways to ask a question. */
const NOT_WALKED = /^\/api\/(indexer|plugins|arra|auth|vault|menu|send|capture|connect|tenants|settings|content-types)\b|^\/api\/vector\/(index|collections|config\/reload|embedders\/register|services\/register)\b|^\/api\/vector\/(config|embedders|services)\/:\w+$|^\/api\/vector\/config$|^\/api\/vector\/config\/:collection\/primary$/;
const table = scanRoutes().routes.filter((r) => r.method !== 'WS');
const walked = table.filter((r) => r.method === 'GET' || r.method === 'ALL' || !NOT_WALKED.test(r.path));
const EXTRA: Array<[string, string]> = [['GET', '/api/vector-db/collections'], ['POST', '/api/vector-db/query'], ['POST', '/api/vector/providers/test']]; // the sidecar pass-through is mounted from a manifest, not a route file

async function walk(space: string, id: string, headers: Record<string, string>) {
  const refused500: string[] = [];
  const byRoute: Record<string, number> = {};
  const seen: Record<string, number> = {}; const sample: Record<string, string> = {};
  const query = `q=kite&query=kite&text=kite&id=${id}&docId=${id}&doc=${id}&limit=3&model=walk&models=walk`;
  const body = { provider: 'ollama', q: 'kite', query: 'kite', text: 'kite', texts: ['kite'], id, pattern: 'kite', question: 'kite', model: 'walk', steps: [{ query: 'kite' }] };
  for (const [method, route] of [...walked.map((r) => [r.method === 'ALL' ? 'POST' : r.method, r.path] as [string, string]), ...EXTRA]) {
    const before = calls.length + fetched.length;
    const versioned = route.startsWith('/api/') && !route.startsWith('/api/v1/') ? `/api/v1${route.slice(4)}` : route; // the unversioned path only redirects
    const url = `${versioned.replace(/:\w+/g, id).replace(/\*/g, id)}?${query}`;
    const res = await server.ask(method, url, { ...bearer(master), ...headers }, method === 'GET' ? undefined : body);
    seen[res.status] = (seen[res.status] ?? 0) + 1; sample[res.status] ??= `${method} ${route} ${res.text.slice(0, 160)}`;
    if (calls.length + fetched.length > before) byRoute[`${method} ${route}`] = calls.length + fetched.length - before;
    if (res.status >= 500) refused500.push(`${method} ${route} ${res.status} ${res.text.slice(0, 200)}`);
  }
  if (process.env.WALK_DEBUG) console.log(space, JSON.stringify(seen), JSON.stringify(sample, null, 1));
  return { byRoute, refused500 };
}

test('the walk covers the route table', () => {
  expect(walked.length).toBeGreaterThan(140);
  expect(walked.filter((r) => r.method === 'GET').length).toBe(table.filter((r) => r.method === 'GET').length); // every read, no exception
});

const NAMED = ['GET /api/compare', 'GET /api/vector/search', 'GET /api/vector/fanout', 'GET /api/vector/entities/search', 'GET /api/arra/search', 'GET /api/similar', 'GET /api/vector/documents'];

test('a space that is not private does reach the shared store on this walk (the counters count)', async () => {
  calls.length = 0; fetched.length = 0;
  const { byRoute } = await walk('library', 'lib-kite', asSpace('library'));
  console.log('routes that reach the shared store or embedder as a space that is not private:', JSON.stringify(byRoute));
  expect(calls.length).toBeGreaterThan(0);
  expect(NAMED.filter((route) => !byRoute[route])).toEqual([]);
}, 120_000);

test('a private space: no route reaches the shared store, the embedder or a remote service', async () => {
  calls.length = 0; fetched.length = 0;
  const { byRoute, refused500 } = await walk('vault-a', 'vault-a-kite', asSpace('vault-a', spaceToken));
  expect(byRoute).toEqual({});
  expect([calls, fetched]).toEqual([[], []]);
  expect(refused500.filter((line) => line.includes('not searched in the shared vector store'))).toEqual([]); // the refusal is an answer (keyword-only or 400), never a server error
  if (process.env.WALK_DEBUG) console.log('5xx', refused500);
}, 120_000);

const SITES: Array<[string, string]> = [
  ['GET', '/api/v1/compare?q=kite'], ['GET', '/api/v1/vector/search?q=kite'], ['GET', '/api/v1/vector/fanout?q=kite'],
  ['GET', '/api/v1/vector/entities/search?q=kite'], ['GET', '/api/v1/arra/search?q=kite'], ['GET', '/api/v1/similar?id=vault-a-kite'],
  ['GET', '/api/v1/vector/documents?limit=3'], ['POST', '/api/v1/vector/providers/test'], ['POST', '/api/v1/vector-db/query'], ['GET', '/api/v1/search?q=kite&mode=vector'],
];
for (const [method, url] of SITES) {
  test(`${method} ${url.split('?')[0]} as a private space: answered, not a server error, the store not asked`, async () => {
    calls.length = 0; fetched.length = 0;
    const res = await server.ask(method, url, { ...bearer(master), ...asSpace('vault-a', spaceToken) }, method === 'GET' ? undefined : { provider: 'ollama', query: 'kite', text: 'kite', texts: ['kite'], model: 'walk' });
    if (process.env.WALK_DEBUG) console.log('SITE', method, url, res.status, res.text.slice(0, 230));
    expect(res.status, res.text.slice(0, 300)).toBeLessThan(500);
    expect([calls, fetched]).toEqual([[], []]);
    expect(res.text).not.toContain('lib-kite'); // nothing of another space either
  });
}

// Not GET /api/arra/search: its keyword leg reads the default space only, for every named space, so a private space gets an empty answer there.
for (const url of ['/api/v1/search?q=owl', '/api/v1/search?q=owl&mode=vector']) {
  test(`GET ${url} as a private space still answers by keyword`, async () => {
    calls.length = 0; fetched.length = 0;
    const res = await server.ask('GET', url, { ...bearer(master), ...asSpace('vault-a', spaceToken) });
    expect(res.status).toBe(200);
    expect(res.text).toContain('vault-a-owl');
    expect([calls, fetched]).toEqual([[], []]);
  });
}

test('a private space asking for health or stats does not mark the shared embedder as down for everyone', async () => {
  const status = await import('@/vector/embedder-config.ts');
  for (const url of ['/api/v1/health', '/api/v1/stats']) {
    status.clearEmbedderRuntimeStatusForTests();
    await server.ask('GET', url, { ...bearer(master), ...asSpace('vault-a', spaceToken) });
    expect(JSON.stringify(status.getEmbedderRuntimeStatus())).not.toContain('private space');
    expect(status.getEmbedderRuntimeStatus().status).not.toBe('degraded');
  }
});
