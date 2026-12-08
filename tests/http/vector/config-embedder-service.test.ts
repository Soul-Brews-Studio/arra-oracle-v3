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
const dir = mkdtempSync(join(tmpdir(), 'config-embedder-service-'));
process.env.ORACLE_DATA_DIR = dir;
const fake = fakeEmbedder({ dimensions: 1024, models: [{ name: 'bge-m3', dimensions: 1024 }] });
afterAll(() => { fake.stop(); if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved; rmSync(dir, { recursive: true, force: true }); });

const put = (collection: string, body: unknown) => new Elysia().use(update).handle(new Request(`http://local/api/vector/config/${collection}`, {
  method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}));
const onDisk = () => JSON.parse(readFileSync(configPath(dir), 'utf8'));

test('PUT /api/vector/config/:collection with embedderService sets the choice; a mismatch or an unknown service is a 400 and the file is unchanged', async () => {
  const config = generateDefaultConfig();
  config.collections = {
    ok: { collection: 'c_ok', model: 'bge-m3', provider: 'ollama', adapter: 'lancedb', primary: true, embedder: { backend: 'ollama', dimensions: 1024 } },
    wrong: { collection: 'c_wrong', model: 'bge-m3', provider: 'ollama', adapter: 'lancedb', embedder: { backend: 'ollama', dimensions: 768 } },
  };
  writeVectorConfig(config, configPath(dir));
  registerEmbedder({ name: 'gpu', endpoint: fake.endpoint, model: 'bge-m3' });

  const ok = await put('ok', { embedderService: 'gpu' });
  expect(ok.status).toBe(200);
  expect(onDisk().collections.ok.embedder).toEqual({ backend: 'ollama', dimensions: 1024, service: 'gpu' });

  const before = readFileSync(configPath(dir), 'utf8');
  const mismatch = await put('wrong', { embedderService: 'gpu' });
  expect(mismatch.status).toBe(400);
  const error = (await mismatch.json()).error as string;
  expect(error).toContain('1024');
  expect(error).toContain('768');
  const unknown = await put('wrong', { embedderService: 'ghost' });
  expect(unknown.status).toBe(400);
  expect((await unknown.json()).error).toContain('"ghost"');
  expect(readFileSync(configPath(dir), 'utf8')).toBe(before);

  expect((await put('ok', { embedderService: '' })).status).toBe(200);
  expect(onDisk().collections.ok.embedder).toEqual({ backend: 'ollama', dimensions: 1024 });
  expect((await put('ok', {})).status).toBe(400);
});
