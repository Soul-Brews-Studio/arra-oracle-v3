import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fakeEmbedder } from '@tests/helpers/fake-embedder.ts';
import { configPath, generateDefaultConfig, loadVectorConfig, writeVectorConfig } from '@/vector/config.ts';
import { embedUrl, getEmbedder, listEmbedders, registerEmbedder, testEmbedder, unregisterEmbedder } from '@/vector/embedder-registry.ts';

const saved = process.env.ORACLE_DATA_DIR;
let dir = '';
const made: string[] = [];
const file = () => join(dir, 'vector-server.json');
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'embedder-registry-')); made.push(dir); process.env.ORACLE_DATA_DIR = dir; });
afterAll(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved; });

describe('embedder registry: round trip through vector-server.json', () => {
  it('register, get, list, unregister', () => {
    registerEmbedder({ name: 'b', endpoint: 'http://127.0.0.1:9001/', model: 'bge-m3' });
    registerEmbedder({ name: 'a', endpoint: 'http://127.0.0.1:9002', plugin: 'embed-a', enabled: false });
    expect(getEmbedder('b')).toEqual({ name: 'b', endpoint: 'http://127.0.0.1:9001', model: 'bge-m3', enabled: true });
    expect(listEmbedders().map((e) => e.name)).toEqual(['a', 'b']);
    expect(getEmbedder('a')).toEqual({ name: 'a', endpoint: 'http://127.0.0.1:9002', plugin: 'embed-a', enabled: false });
    expect(JSON.parse(readFileSync(file(), 'utf8')).embedders.b.endpoint).toBe('http://127.0.0.1:9001');
    expect(unregisterEmbedder('a')).toBe(true);
    expect(unregisterEmbedder('a')).toBe(false);
    expect(listEmbedders().map((e) => e.name)).toEqual(['b']);
  });

  it('registering the same name again replaces it, and keeps the other config untouched', () => {
    const config = generateDefaultConfig();
    config.port = 9999;
    writeVectorConfig(config, configPath(dir));
    registerEmbedder({ name: 'x', endpoint: 'http://127.0.0.1:1' });
    registerEmbedder({ name: 'x', endpoint: 'http://127.0.0.1:2' });
    expect(listEmbedders()).toEqual([{ name: 'x', endpoint: 'http://127.0.0.1:2', enabled: true }]);
    expect(loadVectorConfig(file())?.port).toBe(9999);
  });

  it('a config with no embedders key is unchanged by load+save, and unregistering the last one removes the key again', () => {
    const old = { version: '1.0', host: '0.0.0.0', port: 8081, collections: { m: { collection: 'c', model: 'm', provider: 'ollama', adapter: 'lancedb' } }, dataPath: '/x', embeddingEndpoint: '' };
    writeFileSync(file(), JSON.stringify(old, null, 2) + '\n');
    expect(listEmbedders()).toEqual([]);
    registerEmbedder({ name: 'tmp', endpoint: 'http://127.0.0.1:3' });
    expect(unregisterEmbedder('tmp')).toBe(true);
    const after = JSON.parse(readFileSync(file(), 'utf8'));
    expect('embedders' in after).toBe(false);
    expect(after.collections).toEqual(old.collections);
    // plain load + write of a config without the key never adds it
    const loaded = loadVectorConfig(file())!;
    writeVectorConfig(loaded, file());
    expect('embedders' in JSON.parse(readFileSync(file(), 'utf8'))).toBe(false);
  });

  it('rejects bad names and endpoints and writes nothing', () => {
    for (const bad of [{ name: '', endpoint: 'http://h' }, { name: 'a b', endpoint: 'http://h' }, { name: 'ok', endpoint: 'ftp://h' }, { name: 'ok', endpoint: 'not a url' },
      { name: 'ok', endpoint: 'http://u:p@h' }, { name: 'ok', endpoint: 'http://h/?key=abc' }, { name: 'ok', endpoint: '' }]) {
      expect(() => registerEmbedder(bad)).toThrow();
    }
    expect(existsSync(file())).toBe(false);
  });

  it('refuses to overwrite a config file it cannot parse', () => {
    writeFileSync(file(), '{ not json');
    expect(() => registerEmbedder({ name: 'x', endpoint: 'http://127.0.0.1:1' })).toThrow(/cannot be parsed/);
    expect(readFileSync(file(), 'utf8')).toBe('{ not json');
  });

  it('embedUrl adds /embed once', () => {
    expect(embedUrl('http://h:1/p')).toBe('http://h:1/p/embed');
    expect(embedUrl('http://h:1/p/embed/')).toBe('http://h:1/p/embed');
  });
});

describe('embedder registry: test(name)', () => {
  it('reports health, models, dimension and latency of a live service', async () => {
    const svc = fakeEmbedder({ dimensions: 6, models: [{ name: 'bge-m3', dimensions: 6 }] });
    try {
      registerEmbedder({ name: 'live', endpoint: svc.endpoint, model: 'bge-m3' });
      const result = await testEmbedder('live');
      expect(result).toMatchObject({ name: 'live', reachable: true, health: true, infoAvailable: true, embedOk: true, dimension: 6, models: ['bge-m3'], contract: 1 });
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
      expect(result.error).toBeUndefined();
    } finally { svc.stop(); }
  });

  it('a service with no /info still tests fine, dimension from the probe vector', async () => {
    const svc = fakeEmbedder({ dimensions: 3, models: null });
    try {
      registerEmbedder({ name: 'plain', endpoint: svc.endpoint });
      expect(await testEmbedder('plain')).toMatchObject({ reachable: true, infoAvailable: false, embedOk: true, dimension: 3, models: [] });
    } finally { svc.stop(); }
  });

  it('returns an error string instead of throwing for a dead port and for an unknown name', async () => {
    registerEmbedder({ name: 'dead', endpoint: 'http://127.0.0.1:1' });
    const dead = await testEmbedder('dead');
    expect(dead).toMatchObject({ reachable: false, health: false, embedOk: false });
    expect(dead.error).toContain('Remote embedder unavailable');
    expect((await testEmbedder('nope')).error).toContain('"nope" is not registered');
  });
});
