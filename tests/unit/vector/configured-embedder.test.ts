/**
 * An embedder named in vector-server.json is configured, and is probed (src/vector/configured-embedder.ts).
 * Before: with no ORACLE_EMBEDDER in the environment health answered "no embedder configured" without probing.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configuredPrimaryEmbedder } from '@/vector/configured-embedder.ts';
import { clearEmbedderRuntimeStatusForTests, probeConfiguredEmbedder } from '@/vector/embedder-config.ts';

const dirs: string[] = [];
const ENV = ['ORACLE_EMBEDDING_PROVIDER', 'ORACLE_EMBEDDER', 'ORACLE_EMBEDDER_BACKEND', 'EMBEDDER_TYPE', 'OLLAMA_BASE_URL', 'OLLAMA_HOST'];
const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));

function configFile(collections: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'configured-embedder-'));
  dirs.push(dir);
  const file = join(dir, 'vector-server.json');
  writeFileSync(file, JSON.stringify({ version: '1.0', enabled: true, collections }));
  return file;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  for (const name of ENV) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
  clearEmbedderRuntimeStatusForTests();
});

describe('configuredPrimaryEmbedder', () => {
  test('no file, or a file that names no embedder: undefined', () => {
    expect(configuredPrimaryEmbedder(join(tmpdir(), 'no-such-vector-server.json'))).toBeUndefined();
  });

  test('picks the primary enabled collection, skipping disabled ones', () => {
    const file = configFile({
      off: { collection: 'a', model: 'nomic-embed-text', adapter: 'lancedb', enabled: false, primary: true, embedder: { backend: 'ollama', model: 'nomic-embed-text' } },
      main: { collection: 'b', model: 'bge-m3', adapter: 'lancedb', enabled: true, embedder: { backend: 'ollama', model: 'bge-m3', url: 'http://127.0.0.1:9' } },
    });
    expect(configuredPrimaryEmbedder(file)).toMatchObject({ model: 'bge-m3', embedder: { backend: 'ollama', model: 'bge-m3' } });
  });
});

describe('a collection that only names an embedding service', () => {
  test('is configured (#3125): the probe reaches the service, and a missing one is degraded by name', async () => {
    for (const name of ENV) delete process.env[name];
    const file = configFile({ main: { collection: 'b', model: 'bge-m3', adapter: 'lancedb', enabled: true, embedder: { service: 'embed:gone' } } });
    const preset = configuredPrimaryEmbedder(file);
    expect(preset?.embedder).toEqual({ service: 'embed:gone' });
    const status = await probeConfiguredEmbedder(preset, { timeoutMs: 1500 });
    expect(status).toMatchObject({ status: 'degraded', source: 'configured' });
    expect(status.reason).toContain('embed:gone');
  });
});

describe('probeConfiguredEmbedder with no embedder env', () => {
  test('a file-named embedder is probed: an unreachable one reports the probe error, not "nothing configured"', async () => {
    for (const name of ENV) delete process.env[name];
    const status = await probeConfiguredEmbedder(
      { model: 'bge-m3', embedder: { backend: 'ollama', model: 'bge-m3', url: 'http://127.0.0.1:9' } }, { timeoutMs: 1500 });
    expect(status.status).toBe('degraded');
    expect(status.source).toBe('configured');
    expect(status.reason).toMatch(/\(.+\)/); // carries what the probe hit
  });

  test('nothing named anywhere still answers "no embedder" without probing', async () => {
    for (const name of ENV) delete process.env[name];
    const status = await probeConfiguredEmbedder(undefined);
    expect(status).toMatchObject({ status: 'degraded', source: 'auto-default', reason: 'no embedder configured/reachable — FTS5-only' });
  });
});
