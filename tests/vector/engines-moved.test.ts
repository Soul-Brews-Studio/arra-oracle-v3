/** qdrant, chroma, cloudflare-vectorize and turbovec left core (#3143): their names are free for the plugins, and core answers for them until they are installed. */
import { afterEach, describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { BUILTIN_VECTOR_ENGINES } from '@/vector/engine-names.ts';
import { MOVED_VECTOR_ENGINES } from '@/vector/engine-moved.ts';
import { isKnownVectorEngine, unknownVectorEngineProblem } from '@/vector/engine-known.ts';
import { listVectorEngines, unregisterVectorEngine } from '@/vector/engine-registry.ts';
import { validateVectorEngineManifests } from '@/plugins/vector-engine-manifest.ts';
import { createVectorStore } from '@/vector/factory.ts';
import { createVectorProxyServer } from '@/vector/proxy-server.ts';

const MOVED = [
  ['qdrant', 'arra-vector-qdrant'],
  ['chroma', 'arra-vector-chroma'],
  ['cloudflare-vectorize', 'arra-vector-cloudflare'],
  ['turbovec', 'arra-vector-turbovec'],
] as const;
const FILES = [
  'src/vector/adapters/qdrant.ts', 'src/vector/adapters/chroma-mcp.ts', 'src/chroma-mcp.ts', 'src/vector/adapters/turbovec.ts',
  'src/vector/adapters/cloudflare-vectorize.ts', 'src/vector/adapters/cloudflare-worker.ts', 'src/vector/adapters/cloudflare.ts', 'src/vector/adapters/vectorize.ts',
];
const root = new URL('../../', import.meta.url).pathname;
afterEach(() => { for (const engine of listVectorEngines()) unregisterVectorEngine(engine.name); delete process.env.ORACLE_VECTOR_DB; });

describe('what core still builds', () => {
  test('three engines: sqlite-vec, lancedb and proxy', () => {
    expect([...BUILTIN_VECTOR_ENGINES]).toEqual(['sqlite-vec', 'lancedb', 'proxy']);
  });
  test('the adapter files are gone', () => {
    for (const file of FILES) expect(existsSync(`${root}${file}`), file).toBe(false);
  });
  test('the Workers AI embedder stayed (every engine can embed with it)', async () => {
    const { CloudflareAIEmbeddings } = await import('@/vector/cloudflare-ai-embeddings.ts');
    expect(() => new CloudflareAIEmbeddings({ accountId: 'a', apiToken: 't' })).not.toThrow();
    expect(new CloudflareAIEmbeddings({ accountId: 'a', apiToken: 't' }).dimensions).toBe(1024);
  });
});

describe.each(MOVED)('%s', (engine, plugin) => {
  test('a plugin may declare the name now', () => {
    expect(() => validateVectorEngineManifests([{ name: engine, protocol: 'vector-proxy-v1' }])).not.toThrow();
  });
  test('with the plugin not installed, a collection that names it fails with the plugin to install', () => {
    expect(() => createVectorStore({ type: engine as never, collectionName: 'c' })).toThrow(`vector engine "${engine}" moved to plugin ${plugin} (Soul-Brews-Studio/${plugin}), which is not installed. Install it: POST /api/plugins/install`);
    expect(MOVED_VECTOR_ENGINES[engine]).toEqual({ plugin, repo: `Soul-Brews-Studio/${plugin}` });
  });
  test('the config surfaces refuse it with the same sentence, not as a typo', () => {
    expect(isKnownVectorEngine(engine)).toBe(false);
    expect(unknownVectorEngineProblem(engine)).toContain(`moved to plugin ${plugin}`);
  });
  test('the sidecar (ORACLE_VECTOR_DB) says so instead of silently serving lancedb', () => {
    process.env.ORACLE_VECTOR_DB = engine;
    expect(() => createVectorProxyServer({ collectionName: 'c' })).toThrow(`moved to plugin ${plugin}`);
  });
});

describe('GET /api/vector/config and the per-collection test, with a collection on a moved engine and no plugin', () => {
  test('the collection reports down with the install sentence; nothing throws', async () => {
    const { inspectCollection } = await import('@/routes/vector/config-api-utils.ts');
    const { generateDefaultConfig } = await import('@/vector/config.ts');
    const cfg = generateDefaultConfig();
    cfg.enabled = true;
    cfg.collections.tv = { collection: 'oracle_tv', model: 'bge-m3', provider: 'ollama', adapter: 'turbovec', enabled: true };
    const health = await inspectCollection('tv', cfg.collections.tv, cfg, { allowMissingLocalIndex: true, ignoreGlobalDisabled: true });
    expect(health).toMatchObject({ ok: false, status: 'down', adapter: 'turbovec', count: 0 });
    expect(health.error).toContain('moved to plugin arra-vector-turbovec');
  });
});
