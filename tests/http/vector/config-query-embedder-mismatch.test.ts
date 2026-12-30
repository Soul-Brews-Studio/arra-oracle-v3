/** #3178: a query embedder whose dimension differs from the document side is refused, by name, and nothing is written. */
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
const dir = mkdtempSync(join(tmpdir(), 'config-query-embedder-mismatch-'));
process.env.ORACLE_DATA_DIR = dir;
const far = fakeEmbedder({ dimensions: 1024, models: [{ name: 'bge-m3', dimensions: 1024 }] });
const small = fakeEmbedder({ dimensions: 768, models: [{ name: 'bge-m3', dimensions: 768 }] });
afterAll(() => {
  far.stop(); small.stop();
  if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved;
  rmSync(dir, { recursive: true, force: true });
});

test('PUT queryEmbedderService with another dimension is a 400 naming both sizes; the file is unchanged', async () => {
  const config = generateDefaultConfig();
  config.collections = { docs: { collection: 'c_docs', model: 'bge-m3', provider: 'ollama', adapter: 'lancedb', primary: true, embedder: { service: 'far' } } };
  writeVectorConfig(config, configPath(dir));
  registerEmbedder({ name: 'far', endpoint: far.endpoint, model: 'bge-m3' });
  registerEmbedder({ name: 'small', endpoint: small.endpoint, model: 'bge-m3' });
  const before = readFileSync(configPath(dir), 'utf8');

  const res = await new Elysia().use(update).handle(new Request('http://local/api/vector/config/docs', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ queryEmbedderService: 'small' }),
  }));
  expect(res.status).toBe(400);
  const error = (await res.json()).error as string;
  expect(error).toContain('query embedder mismatch');
  expect(error).toContain('1024 dims');
  expect(error).toContain('768 dims');
  expect(readFileSync(configPath(dir), 'utf8')).toBe(before);
});
