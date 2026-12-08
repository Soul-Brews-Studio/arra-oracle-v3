/** `vectorEngines` in plugin.json: validated, carried by the runtime, registered with the factory, and a real proxy engine answers. */
import { afterAll, afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { normalizeUnifiedPluginManifest, manifestSurfaces } from '@/plugins/unified-manifest.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { syncPluginVectorEngines } from '@/plugins/vector-engine-registration.ts';
import { listVectorEngines, unregisterVectorEngine } from '@/vector/engine-registry.ts';
import { createVectorStore } from '@/vector/factory.ts';
import { pluginDir } from './_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-vector-engines-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
afterEach(() => { for (const engine of listVectorEngines()) unregisterVectorEngine(engine.name); });
const base = { name: 'p', version: '1.0.0', entry: './index.ts' };

describe('vectorEngines manifest', () => {
  test('a valid entry is kept and counts as a surface', () => {
    const manifest = normalizeUnifiedPluginManifest({ ...base, vectorEngines: [{ name: 'my-engine', protocol: 'vector-proxy-v1', endpoint: 'http://127.0.0.1:7801' }] });
    expect(manifest.vectorEngines).toHaveLength(1);
    expect(manifestSurfaces(manifest)).toEqual(['vectorEngines']);
    expect(normalizeUnifiedPluginManifest(base).vectorEngines).toEqual([]);
  });

  test.each([
    [{ name: 'Bad Name' }, 'vectorEngines[].name must match'],
    [{ name: 'lancedb' }, 'is a built-in engine name'],
    [{ name: 'a', protocol: 'v9' }, 'protocol must be vector-proxy-v1'],
    [{ name: 'a', endpoint: 'ftp://x' }, 'endpoint must be an http(s) URL'],
  ])('refuses %j', (entry, message) => {
    expect(() => normalizeUnifiedPluginManifest({ ...base, vectorEngines: [entry] })).toThrow(message);
  });

  test('refuses a name declared twice', () => {
    expect(() => normalizeUnifiedPluginManifest({ ...base, vectorEngines: [{ name: 'a' }, { name: 'a' }] })).toThrow('declared twice');
  });
});

describe('vectorEngines at runtime', () => {
  test('a plugin with vectorEngines reaches onVectorEngines on init, and the server side registers it; a reload without it unregisters it', async () => {
    const dir = join(tmp, 'rt');
    const folder = pluginDir(dir, 'engine-plugin', { vectorEngines: [{ name: 'e-one', endpoint: 'http://127.0.0.1:1' }] });
    const calls: string[][] = [];
    const runtime = await loadUnifiedPlugins({
      dirs: [dir], warn: () => {},
      onVectorEngines: (engines) => { calls.push(engines.map((e) => `${e.plugin}/${e.engine.name}`)); syncPluginVectorEngines(engines); },
    });
    expect(runtime.vectorEngines).toHaveLength(1);
    await runtime.init();
    expect(calls).toEqual([['engine-plugin/e-one']]);
    expect(listVectorEngines().map((e) => [e.name, e.plugin])).toEqual([['e-one', 'engine-plugin']]);

    rmSync(folder, { recursive: true, force: true });
    await runtime.reload();
    expect(calls.at(-1)).toEqual([]);
    expect(listVectorEngines()).toEqual([]);
  });

  test('the stdio MCP runtime registers them too: it builds its own vector stores', async () => {
    const dir = join(tmp, 'mcp');
    pluginDir(dir, 'mcp-engine', { vectorEngines: [{ name: 'e-mcp', endpoint: 'http://127.0.0.1:1' }] });
    const { createMcpPluginRuntime } = await import('@/mcp/plugin-runtime.ts');
    const mcp = createMcpPluginRuntime({ dirs: [dir], warn: () => {}, watch: false });
    await mcp.ready;
    expect(listVectorEngines().map((e) => e.name)).toEqual(['e-mcp']);
    mcp.close();
  });

  test('an engine of a plugin with a server block, and no endpoint, is the plugin server behind this server\'s proxy', async () => {
    const dir = join(tmp, 'srv');
    pluginDir(dir, 'srv-engine', { server: { command: 'true' }, vectorEngines: [{ name: 'e-srv' }] });
    const runtime = await loadUnifiedPlugins({ dirs: [dir], warn: () => {} });
    expect(runtime.vectorEngines[0].routePrefix).toBe('/api/plugins/srv-engine/server');
    const result = syncPluginVectorEngines(runtime.vectorEngines, { baseUrl: 'http://127.0.0.1:47778/' });
    expect(result.registered).toEqual(['e-srv']);
    const store = createVectorStore({ type: 'e-srv' as never, collectionName: 'c' }) as unknown as { name: string; endpoint: string };
    expect(store.name).toBe('e-srv');
    expect(store.endpoint).toBe('http://127.0.0.1:47778/api/plugins/srv-engine/server');
  });

  test('no endpoint and no server: skipped with a warning', () => {
    const warnings: string[] = [];
    const result = syncPluginVectorEngines([{ plugin: 'lonely', engine: { name: 'e-none' } }], { warn: (m) => warnings.push(m) });
    expect(result).toEqual({ registered: [], skipped: ['e-none'], removed: [] });
    expect(warnings[0]).toContain('has no endpoint');
  });

  test('a built-in name from a plugin is skipped with a warning, not thrown', () => {
    const warnings: string[] = [];
    const result = syncPluginVectorEngines([{ plugin: 'p', engine: { name: 'lancedb', endpoint: 'http://127.0.0.1:1' } }], { warn: (m) => warnings.push(m) });
    expect(result.skipped).toEqual(['lancedb']);
    expect(warnings[0]).toContain('built in');
  });

  test('the engine talks vector-proxy-v1 to its endpoint: a plugin-provided engine, end to end', async () => {
    const seen: string[] = [];
    const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch(request) {
      const url = new URL(request.url);
      seen.push(`${request.method} ${url.pathname}`);
      if (url.pathname === '/health') return Response.json({ status: 'ok' });
      if (url.pathname === '/vectors/stats') return Response.json({ count: 7, name: 'c' });
      return Response.json({}, { status: 404 });
    } });
    try {
      syncPluginVectorEngines([{ plugin: 'live', engine: { name: 'e-live', endpoint: `http://127.0.0.1:${server.port}` } }]);
      const store = createVectorStore({ type: 'e-live' as never, collectionName: 'c' });
      await store.connect();
      expect(await store.getStats()).toEqual({ count: 7 });
      expect(seen).toEqual(['GET /health', 'GET /vectors/stats']);
      const overridden = createVectorStore({ type: 'e-live' as never, collectionName: 'c', proxyEndpoint: 'http://127.0.0.1:1' }) as unknown as { endpoint: string };
      expect(overridden.endpoint).toBe('http://127.0.0.1:1'); // proxyEndpoint in the collection's config wins
    } finally { server.stop(true); }
  });
});
