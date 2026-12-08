/** A registered plugin engine is an accepted `adapter` on every surface that takes one; once it is unregistered the same call is a 400 (#3143). */
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createApiVersionedFetch } from '@/middleware/api-version.ts';

const savedDataDir = process.env.ORACLE_DATA_DIR;
const root = mkdtempSync(join(tmpdir(), 'vector-plugin-adapter-'));
process.env.ORACLE_DATA_DIR = root;

const vectorConfig = await import('@/vector/config.ts');
const { vectorConfigRoutes, vectorCollectionsRoutes } = await import('./_clusters.ts');
const { registerVectorEngine, unregisterVectorEngine, listVectorEngines } = await import('@/vector/engine-registry.ts');
const { handleVectorSet, vectorSetToolDef } = await import('@/tools/vector.ts');
const { vectorConfigCommand } = await import('@/cli/commands/vector-config.ts');
const { mcpToolByName, toMcpToolDefinition } = await import('@/tools/mcp-manifest.ts');
const configApp = vectorConfigRoutes();
const collectionsApp = vectorCollectionsRoutes();
const configFetch = createApiVersionedFetch((request) => configApp.handle(request));
const collectionsFetch = createApiVersionedFetch((request) => collectionsApp.handle(request));

const fakeStore = { name: 'e-live', connect: async () => {}, close: async () => {}, ensureCollection: async () => {}, deleteCollection: async () => {} } as never;
const live = () => registerVectorEngine({ name: 'e-live', plugin: 'p', create: () => fakeStore });
const json = (body: unknown) => ({ headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

function seed() {
  const config = vectorConfig.generateDefaultConfig();
  config.dataPath = join(root, 'lance');
  config.collections = { phase1: { collection: 'phase1_collection', model: 'm', provider: 'none', adapter: 'lancedb', primary: true } };
  vectorConfig.writeVectorConfig(config, vectorConfig.configPath(root));
}
async function call(fetcher: typeof configFetch, path: string, method: string, body?: unknown) {
  const res = await fetcher(new Request(`http://local${path}`, { method, ...(body === undefined ? {} : json(body)) }));
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const adapterOf = () => vectorConfig.loadVectorConfig(vectorConfig.configPath(root))?.collections.phase1.adapter;
const BAD = /unknown adapter "e-live"; use one of: .*lancedb/;

beforeEach(seed);
afterEach(() => { for (const engine of listVectorEngines()) unregisterVectorEngine(engine.name); });
afterAll(() => {
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = savedDataDir;
  rmSync(root, { recursive: true, force: true });
});

test('PUT /api/vector/config/:collection: 200 with e-live registered, 400 with the list once it is not (and nothing is written)', async () => {
  live();
  expect((await call(configFetch, '/api/v1/vector/config/phase1', 'PUT', { adapter: 'e-live' })).status).toBe(200);
  expect(adapterOf()).toBe('e-live');
  seed(); unregisterVectorEngine('e-live');
  const refused = await call(configFetch, '/api/v1/vector/config/phase1', 'PUT', { adapter: 'e-live' });
  expect(refused.status).toBe(400);
  expect(refused.body.error).toMatch(BAD);
  expect(adapterOf()).toBe('lancedb');
  expect((await call(configFetch, '/api/v1/vector/config/phase1', 'PUT', { adapter: 'e-live', embedderService: 'x' })).status).toBe(400); // never dropped beside embedderService
});

test('POST /api/vector/config/:collection and POST /api/vector/collections', async () => {
  live();
  expect((await call(configFetch, '/api/v1/vector/config/made', 'POST', { adapter: 'e-live', model: 'm' })).status).toBe(200);
  expect((await call(collectionsFetch, '/api/v1/vector/collections', 'POST', { name: 'made2', adapter: 'e-live', model: 'm' })).status).toBe(201);
  unregisterVectorEngine('e-live');
  const a = await call(configFetch, '/api/v1/vector/config/made3', 'POST', { adapter: 'e-live', model: 'm' });
  const b = await call(collectionsFetch, '/api/v1/vector/collections', 'POST', { name: 'made4', adapter: 'e-live', model: 'm' });
  expect([a.status, b.status]).toEqual([400, 400]);
  expect(a.body.error).toMatch(BAD);
  expect(b.body.error).toMatch(BAD);
});

test('oracle_vector_set: the same 200 / 400, and its adapter list is read per tools/list', async () => {
  const tool = () => mcpToolByName.get('oracle_vector_set')!;
  const enumNow = () => (toMcpToolDefinition(tool()).inputSchema as { properties: { adapter: { enum: string[] } } }).properties.adapter.enum;
  expect(enumNow()).not.toContain('e-live');
  live();
  expect(enumNow()).toContain('e-live');
  expect(toMcpToolDefinition(tool()).description).toContain('e-live');
  expect(vectorSetToolDef.inputSchema.properties.adapter.enum).toContain('e-live');
  const ok = await handleVectorSet({ collection: 'phase1', adapter: 'e-live' });
  expect(ok.isError).toBeUndefined();
  expect(adapterOf()).toBe('e-live');
  seed(); unregisterVectorEngine('e-live');
  expect(enumNow()).not.toContain('e-live');
  const refused = await handleVectorSet({ collection: 'phase1', adapter: 'e-live' });
  expect(refused.isError).toBe(true);
  expect(JSON.parse(refused.content[0].text).error).toMatch(BAD);
});

test('arra vector-config set <collection> adapter e-live: accepted while registered, refused with the list otherwise', async () => {
  const run = async () => { let out = '', err = ''; const code = await vectorConfigCommand(['vector-config', 'set', 'phase1', 'adapter', 'e-live'], (m) => { out += m; }, (m) => { err += m; }); return { code, out, err }; };
  live();
  expect((await run()).code).toBe(0);
  expect(adapterOf()).toBe('e-live');
  seed(); unregisterVectorEngine('e-live');
  const refused = await run();
  expect(refused.code).toBe(1);
  expect(refused.err).toMatch(/adapter must be one of .*lancedb/);
  expect(adapterOf()).toBe('lancedb');
});

test('the indexer config route lists registered engines beside the five it always listed', async () => {
  const route = (await import('@/routes/indexer/config.ts')).default;
  const { Elysia } = await import('elysia');
  const app = new Elysia().use(route);
  const adapters = async () => ((await (await app.handle(new Request('http://local/api/indexer/config'))).json()) as { adapters: string[] }).adapters;
  expect(await adapters()).toEqual(['lancedb', 'sqlite-vec', 'chroma', 'qdrant', 'cloudflare-vectorize']);
  live();
  expect(await adapters()).toEqual(['lancedb', 'sqlite-vec', 'chroma', 'qdrant', 'cloudflare-vectorize', 'e-live']);
});
