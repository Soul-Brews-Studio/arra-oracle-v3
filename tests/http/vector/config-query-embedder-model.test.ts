/** #3178: a query embedder that does not serve the collection's model is refused, and nothing is written. */
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import update from '@/routes/vector/config-collection-update.ts';
import { configPath, generateDefaultConfig, writeVectorConfig } from '@/vector/config.ts';
import { registerEmbedder } from '@/vector/embedder-registry.ts';
import { fakeEmbedder } from '@tests/helpers/fake-embedder.ts';

const saved = process.env.ORACLE_DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), 'config-query-embedder-model-'));
process.env.ORACLE_DATA_DIR = dir;
const other = fakeEmbedder({ dimensions: 1024, models: [{ name: 'qwen3-embedding', dimensions: 1024 }] });
afterAll(() => {
  other.stop();
  if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

test('PUT queryEmbedderService on a service without the collection model is a 400 naming both models', async () => {
  const config = generateDefaultConfig();
  config.collections = { docs: { collection: 'c_docs', model: 'bge-m3', provider: 'ollama', adapter: 'lancedb', primary: true, embedder: { backend: 'ollama', dimensions: 1024 } } };
  writeVectorConfig(config, configPath(dir));
  registerEmbedder({ name: 'other', endpoint: other.endpoint, model: 'qwen3-embedding' });
  const before = readFileSync(configPath(dir), 'utf8');

  const res = await new Elysia().use(update).handle(new Request('http://local/api/vector/config/docs', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ queryEmbedderService: 'other' }),
  }));
  expect(res.status).toBe(400);
  const error = (await res.json()).error as string;
  expect(error).toContain('"qwen3-embedding"');
  expect(error).toContain('"bge-m3"');
  expect(readFileSync(configPath(dir), 'utf8')).toBe(before);
});
