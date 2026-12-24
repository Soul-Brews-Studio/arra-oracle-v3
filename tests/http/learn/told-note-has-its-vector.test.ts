// A note told over POST /api/learn (`arra learn`, the MCP proxy, Studio) has its vector when the answer comes, so that search by meaning
// knows it a second later. It had none, and beside notes with a vector it was not found.
import '@tests/_support/own-database.ts';
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIMENSIONS = 768, MODEL = 'made-up-embedder';
let embedded: string[] = [], down = false;
// A made-up embedder: the vector of a text is a count of its letters.
const embedder = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: async (req) => {
  if (down) return new Response('gone', { status: 500 });
  const { input } = await req.json() as { input: string[] };
  embedded.push(...input);
  return Response.json({ embeddings: input.map((text) => Array.from({ length: DIMENSIONS }, (_, i) => 1 + [...text].filter((c) => c.charCodeAt(0) % DIMENSIONS === i).length)) });
} });
const saved = Object.fromEntries(['ORACLE_REPO_ROOT', 'ORACLE_EMBEDDER', 'OLLAMA_BASE_URL', 'ORACLE_EMBEDDING_MODEL', 'ORACLE_PRIVATE_SPACES', 'ORACLE_TENANT_TOKENS'].map((name) => [name, process.env[name]]));
const DATA = process.env.ORACLE_DATA_DIR!, VECTORS = join(DATA, 'vectors.db');
let handle: (request: Request) => Promise<Response>;
let factory: typeof import('@/vector/factory.ts');

beforeAll(async () => {
  Object.assign(process.env, { ORACLE_REPO_ROOT: DATA, ORACLE_EMBEDDER: 'ollama', OLLAMA_BASE_URL: `http://127.0.0.1:${embedder.port}`, ORACLE_PRIVATE_SPACES: 'cedar', ORACLE_TENANT_TOKENS: '{"cedar":"a-made-up-token"}' });
  delete process.env.ORACLE_EMBEDDING_MODEL;
  writeFileSync(join(DATA, 'vector-server.json'), JSON.stringify({ version: '1.0', enabled: true, host: '127.0.0.1', port: 8081, collections: { made_up: {
    collection: 'made_up_notes', model: MODEL, provider: 'ollama', adapter: 'sqlite-vec', primary: true, embedder: { backend: 'ollama', model: MODEL, url: `http://127.0.0.1:${embedder.port}`, dimensions: DIMENSIONS },
  } } }));
  factory = await import('@/vector/factory.ts');
  const { default: routes } = await import('@/routes/learn/routes.gen.ts');
  const { FETCH_WRAPS } = await import('@/middleware/chain.ts');
  handle = FETCH_WRAPS['tenant-fetch']((request) => routes.handle(request)) as typeof handle;
});
beforeEach(() => { embedded = []; down = false; });
afterAll(async () => {
  await factory.closeCachedVectorStores();
  embedder.stop(true);
  for (const [name, value] of Object.entries(saved)) if (value === undefined) delete process.env[name]; else process.env[name] = value;
});

async function tell(pattern: string, headers: Record<string, string> = {}) {
  const res = await handle(new Request('http://local/api/learn', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ pattern }) }));
  return { status: res.status, ...await res.json() as { id: string; embedding?: string } };
}
const stored = async () => (await (await factory.ensureVectorStoreConnected()).getAllEmbeddings!()).ids;

test('with search by meaning off, nothing is embedded and no vector file is made', async () => {
  expect(await tell('The ferry to the island leaves at nine.')).toMatchObject({ status: 200, embedding: 'skipped' });
  expect(embedded).toEqual([]);
  expect(existsSync(VECTORS)).toBe(false);
});

test('with search by meaning on, the vector is there when the answer comes', async () => {
  await (await factory.ensureVectorStoreConnected()).ensureCollection(); // as an index run leaves it: on from here
  expect(existsSync(VECTORS)).toBe(true);
  const told = await tell('ป้านกย้ายไปอยู่ระยองแล้ว');
  expect(told).toMatchObject({ status: 200, embedding: 'ok' });
  expect(embedded.join('\n')).toContain('ป้านกย้ายไปอยู่ระยองแล้ว');
  expect(embedded.join('\n')).not.toContain('arra_id'); // the words of the note, not the head of its file
  expect(await stored()).toEqual([told.id]);
});

test('a note of a private space gets none, and its words never reach the embedder', async () => {
  const before = await stored();
  expect(await tell('a word of the cedar space', { 'x-oracle-tenant': 'cedar', 'x-oracle-tenant-token': 'a-made-up-token' })).toMatchObject({ status: 200, embedding: 'skipped' });
  expect(embedded).toEqual([]);
  expect(await stored()).toEqual(before);
});

test('when the embedder is gone the note is stored all the same, and the answer says so', async () => {
  down = true;
  const told = await tell('The spare key is under the blue pot.');
  expect(told).toMatchObject({ status: 200, embedding: 'failed' });
  const { sqlite } = await import('@/db/index.ts');
  expect((sqlite.prepare('SELECT content FROM oracle_fts WHERE id = ?').get(told.id) as { content: string }).content).toContain('blue pot');
  expect(JSON.stringify(told)).not.toContain('http://'); // no address, no stack
}, 20_000);
