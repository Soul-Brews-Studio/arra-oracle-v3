// MCP tool calls through POST /mcp on the whole server, as a private space, named by header or by the tenant argument with
// its token (#3436): oracle_search and oracle_learn never reach the shared vector store and send the text nowhere. As a
// space that is not private, oracle_search does reach the store, which proves the counters count.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';

const calls: string[] = [];
const fetched: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: any) => {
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

const dir = tempDir('shared-vector-mcp-');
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
server.addSpaceRow('vault-a');
server.addSpaceRow('library');

type Headers = Record<string, string>;
async function rpc(headers: Headers, message: Record<string, unknown>, session?: string) {
  const res = await server.ask('POST', '/mcp', {
    ...bearer(master), accept: 'application/json, text/event-stream', ...headers,
    ...(session ? { 'mcp-session-id': session, 'mcp-protocol-version': '2025-03-26' } : {}),
  }, { jsonrpc: '2.0', ...message });
  const data = res.text.split('\n').filter((line) => line.startsWith('data: ')).map((line) => line.slice(6)).at(-1) ?? res.text;
  return { status: res.status, session: res.headers.get('mcp-session-id'), body: data.trim() ? JSON.parse(data) : null };
}

/** A new session, then one tool call. */
async function call(headers: Headers, name: string, args: Record<string, unknown>) {
  const init = await rpc(headers, { id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'private', version: '1' } } });
  expect([init.status, init.body?.error], JSON.stringify(init.body)).toEqual([200, undefined]);
  await rpc(headers, { method: 'notifications/initialized' }, init.session!);
  calls.length = 0; fetched.length = 0;
  const res = await rpc(headers, { id: 2, method: 'tools/call', params: { name, arguments: args } }, init.session!);
  await Bun.sleep(50); // an index write that runs after the answer
  return { isError: res.body.result.isError as boolean | undefined, text: res.body.result.content[0].text as string };
}

const WAYS: Array<[string, Headers, Record<string, unknown>]> = [
  ['by header', asSpace('vault-a', spaceToken), {}],
  ['by the tenant argument with its token', { 'x-oracle-tenant-token': spaceToken }, { tenant: 'vault-a' }],
];
for (const [way, headers, tenant] of WAYS) {
  test(`a private space ${way}: oracle_learn and oracle_search answer, with 0 store calls and 0 requests carrying the text`, async () => {
    const note = `the indigo kite likes the north wind, ${way}`;
    const learned = await call(headers, 'oracle_learn', { pattern: note, ...tenant });
    expect(learned.isError, learned.text).toBeUndefined();
    expect([calls, fetched]).toEqual([[], []]);
    const found = await call(headers, 'oracle_search', { query: 'kite', ...tenant });
    expect(found.isError, found.text).toBeUndefined();
    expect(found.text).toContain('north wind'); // the keyword answer, from its own space
    expect(found.text).not.toContain('lib-kite');
    expect([calls, fetched]).toEqual([[], []]);
  });
}

test('a space that is not private reaches the shared store with oracle_search (the counters count)', async () => {
  const found = await call(asSpace('library'), 'oracle_search', { query: 'kite' });
  expect(found.isError, found.text).toBeUndefined();
  expect(calls).toContain('query');
  const saved = await call(asSpace('library'), 'oracle_learn', { pattern: 'the amber kite climbs at noon' });
  expect(saved.isError, saved.text).toBeUndefined();
  expect(calls).toContain('addDocuments');
});
