/**
 * #3125: once the plugin that took over a removed provider is installed, the old name embeds through its service
 * (`embed:<plugin>`, src/plugins/embedder-registration.ts) and the line saying so is logged once.
 */
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clearMovedEmbedderLogForTests } from '@/vector/embedder-moved-service.ts';
import { registerEmbedder } from '@/vector/embedder-registry.ts';
import { resolveEmbedder } from '@/vector/embedder-resolver.ts';
import { fakeEmbedder } from '@tests/helpers/fake-embedder.ts';

const SERVICE = 'embed:arra-embed-openai';
const fake = fakeEmbedder({ dimensions: 3, models: [{ name: 'text-embedding-3-small', dimensions: 3 }] });
const dir = mkdtempSync(join(tmpdir(), 'embedder-moved-service-'));
const saved = { dataDir: process.env.ORACLE_DATA_DIR, embedder: process.env.ORACLE_EMBEDDER, model: process.env.ORACLE_EMBEDDING_MODEL, info: console.info };
const lines: string[] = [];

beforeEach(() => {
  process.env.ORACLE_DATA_DIR = dir;
  delete process.env.ORACLE_EMBEDDER;
  delete process.env.ORACLE_EMBEDDING_MODEL;
  console.info = (line: string) => lines.push(String(line));
  clearMovedEmbedderLogForTests();
  lines.length = 0;
});
afterAll(() => { fake.stop(); rmSync(dir, { recursive: true, force: true }); });
afterEach(() => {
  console.info = saved.info;
  for (const [key, value] of [['ORACLE_DATA_DIR', saved.dataDir], ['ORACLE_EMBEDDER', saved.embedder], ['ORACLE_EMBEDDING_MODEL', saved.model]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
  rmSync(join(dir, 'vector-server.json'), { force: true });
});

test('ORACLE_EMBEDDER=openai with the plugin installed embeds through its service, with ORACLE_EMBEDDING_MODEL, and logs once', async () => {
  registerEmbedder({ name: SERVICE, endpoint: fake.endpoint, plugin: 'arra-embed-openai' });
  process.env.ORACLE_EMBEDDER = 'openai';
  process.env.ORACLE_EMBEDDING_MODEL = 'text-embedding-3-small';

  const provider = resolveEmbedder({});
  resolveEmbedder({}); // a second collection with the same environment

  expect(provider.name).toBe(`service:${SERVICE}`);
  await expect(provider.embed(['hello'], 'query')).resolves.toEqual([[1, 1, 1]]);
  expect(fake.requests.find((request) => request.path === '/embed')?.body).toMatchObject({ model: 'text-embedding-3-small' });
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain('the environment names "openai"');
  expect(lines[0]).toContain(SERVICE);
});

test('the same name in a collection of the vector config says so in its own words', () => {
  registerEmbedder({ name: SERVICE, endpoint: fake.endpoint, plugin: 'arra-embed-openai' });
  resolveEmbedder({ embeddingProvider: 'openai', embeddingModel: 'text-embedding-3-small' });
  expect(lines).toHaveLength(1);
  expect(lines[0]).toContain('the vector config names "openai"');
});

test('a backend nothing replaced stays refused even when other services are registered', () => {
  registerEmbedder({ name: SERVICE, endpoint: fake.endpoint, plugin: 'arra-embed-openai' });
  expect(() => resolveEmbedder({ embeddingProvider: 'gemini', embeddingModel: 'm' })).toThrow(/"gemini" left core and no plugin provides it/);
  expect(lines).toEqual([]);
});

test('ORACLE_EMBEDDER=ollama is not mapped to a service, with or without the plugin: ollama is still built by core', () => {
  registerEmbedder({ name: 'embed:arra-embed-ollama', endpoint: fake.endpoint, plugin: 'arra-embed-ollama' });
  process.env.ORACLE_EMBEDDER = 'ollama';
  expect(resolveEmbedder({}).name).toBe('ollama');
  expect(lines).toEqual([]);
});

