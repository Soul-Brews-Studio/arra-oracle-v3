/** A plugin engine serves many collections (#3143): core tells it which one, with its settings, guards it, and keeps TurboVec's env fallback. */
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { syncPluginVectorEngines } from '@/plugins/vector-engine-registration.ts';
import { listVectorEngines, unregisterVectorEngine } from '@/vector/engine-registry.ts';
import { createVectorStore } from '@/vector/factory.ts';
import { BUILTIN_VECTOR_ENGINES } from '@/vector/engine-names.ts';

type Seen = { method: string; path: string; collection: string | null; config: string | null; tenant: string | null };
const seen: Seen[] = [];
let server: ReturnType<typeof Bun.serve>;
let endpoint = '';
const saved = { dir: process.env.ORACLE_DATA_DIR, id: process.env.ORACLE_VECTOR_IDENTITY_PATH, a: process.env.ORACLE_TURBOVEC_URL, b: process.env.TURBOVEC_URL };
const tmp = mkdtempSync(join(tmpdir(), 'arra-engine-proto-'));
const restore = (key: string, value: string | undefined) => { if (value === undefined) delete process.env[key]; else process.env[key] = value; };

beforeAll(() => {
  process.env.ORACLE_DATA_DIR = tmp;
  process.env.ORACLE_VECTOR_IDENTITY_PATH = join(tmp, 'identity.json');
  server = Bun.serve({
    port: 0,
    fetch(request) {
      const url = new URL(request.url);
      seen.push({ method: request.method, path: url.pathname, collection: request.headers.get('x-arra-collection'), config: request.headers.get('x-arra-engine-config'), tenant: request.headers.get('x-oracle-tenant') });
      if (url.pathname === '/health') return Response.json({ status: 'ok', name: 'fake', version: '1' });
      if (url.pathname === '/vectors/stats') return Response.json({ count: 3, name: 'fake' });
      return Response.json({ ids: [], documents: [], metadatas: [], distances: [] });
    },
  });
  endpoint = `http://127.0.0.1:${server.port}`;
});
afterEach(() => { seen.length = 0; for (const engine of listVectorEngines()) unregisterVectorEngine(engine.name); restore('ORACLE_TURBOVEC_URL', saved.a); restore('TURBOVEC_URL', saved.b); });
afterAll(() => {
  server.stop(true);
  restore('ORACLE_DATA_DIR', saved.dir); restore('ORACLE_VECTOR_IDENTITY_PATH', saved.id);
  rmSync(tmp, { recursive: true, force: true });
});
const sync = (name: string, entry: Record<string, unknown> = { endpoint }) => syncPluginVectorEngines([{ plugin: 'p', engine: { name, ...entry } }], { warn: () => {} });

describe('a plugin engine is told the collection and its settings', () => {
  test('two collections on one engine reach the server with their own x-arra-collection on every call', async () => {
    sync('e-multi');
    const one = createVectorStore({ type: 'e-multi' as never, collectionName: 'col-one', embeddingProvider: 'none' as never });
    const two = createVectorStore({ type: 'e-multi' as never, collectionName: 'col-two', embeddingProvider: 'none' as never });
    await one.query('x', 1); await one.getStats();
    await two.query('x', 1); await two.deleteCollection();
    expect(seen.filter((s) => s.path !== '/health').map((s) => [s.method, s.path, s.collection])).toEqual([
      ['POST', '/vectors/query', 'col-one'], ['GET', '/vectors/stats', 'col-one'],
      ['POST', '/vectors/query', 'col-two'], ['DELETE', '/vectors/collection', 'col-two'],
    ]);
  });

  test('the per-collection settings arrive in x-arra-engine-config; a key or token does not', async () => {
    sync('e-cfg');
    const store = createVectorStore({
      type: 'e-cfg' as never, collectionName: 'c', embeddingProvider: 'none' as never, embeddingModel: 'bge-m3',
      qdrantUrl: 'http://u:pw@qd:6333', qdrantApiKey: 'SECRET-KEY', cfApiToken: 'SECRET-TOKEN', cfAccountId: 'acct',
    });
    await store.getStats();
    expect(JSON.parse(seen[0].config!)).toEqual({ model: 'bge-m3', qdrantUrl: 'http://qd:6333', cfAccountId: 'acct' });
    expect(JSON.stringify(seen)).not.toMatch(/SECRET|pw/);
  });

  test('the tenant header still goes next to them', async () => {
    sync('e-ten');
    const { runWithTenant } = await import('@/middleware/tenant.ts');
    const store = createVectorStore({ type: 'e-ten' as never, collectionName: 'c', embeddingProvider: 'none' as never });
    await runWithTenant('acme', () => store.getStats());
    expect(seen[0]).toMatchObject({ collection: 'c', tenant: 'acme' });
  });

  test('a built-in proxy engine sends neither header: the one-collection protocol is unchanged', async () => {
    const store = createVectorStore({ type: 'proxy', collectionName: 'c', proxyEndpoint: endpoint });
    await store.getStats();
    expect(seen[0]).toMatchObject({ collection: null, config: null });
  });
});

describe('a plugin engine goes through the embedder-identity guard like a built-in', () => {
  test('a collection written with model A refuses model B on the same engine and endpoint', async () => {
    sync('e-guard');
    const build = (model: string) => createVectorStore({ type: 'e-guard' as never, collectionName: 'guarded', embeddingProvider: 'local' as never, embeddingModel: model, embeddingDimensions: model === 'a' ? 4 : 8, proxyEndpoint: endpoint });
    await build('a').connect();
    await expect(build('b').connect()).rejects.toThrow(/embedder|dimension|model/i);
    await build('a').connect(); // the same identity again is fine
  });
});

describe('TurboVec keeps its env fallback as a plugin engine', () => {
  // #3143 phase B takes `turbovec` off the built-in list; until then a plugin may not register it, so the test takes it off for its length.
  const builtins = BUILTIN_VECTOR_ENGINES as unknown as string[];
  let at = -1;
  beforeAll(() => { at = builtins.indexOf('turbovec'); builtins.splice(at, 1); });
  afterAll(() => { builtins.splice(at, 0, 'turbovec'); });

  test('ORACLE_TURBOVEC_URL, then TURBOVEC_URL, reach a plugin engine named turbovec that declares no endpoint', async () => {
    expect(sync('turbovec', {}).skipped).toEqual(['turbovec']); // no endpoint and no env: not registered
    process.env.TURBOVEC_URL = endpoint;
    expect(sync('turbovec', {}).registered).toEqual(['turbovec']);
    await createVectorStore({ type: 'turbovec', collectionName: 'tv', embeddingProvider: 'none' as never }).getStats();
    expect(seen[0]).toMatchObject({ path: '/vectors/stats', collection: 'tv' });
    process.env.ORACLE_TURBOVEC_URL = 'http://127.0.0.1:1'; // wins over TURBOVEC_URL, like core's adapter
    await expect(createVectorStore({ type: 'turbovec', collectionName: 'tv', embeddingProvider: 'none' as never }).getStats()).rejects.toThrow();
  });

  test('the collection\'s own proxyEndpoint beats the env, and another engine never reads that env', async () => {
    process.env.TURBOVEC_URL = 'http://127.0.0.1:1';
    sync('turbovec', {});
    await createVectorStore({ type: 'turbovec', collectionName: 'tv', proxyEndpoint: endpoint, embeddingProvider: 'none' as never }).getStats();
    expect(seen[0].path).toBe('/vectors/stats');
    expect(sync('other-engine', {}).skipped).toEqual(['other-engine']);
  });
});
