/**
 * #3125: a config that names a backend that left core is saved (the server starts degraded with the same sentence),
 * but the response says so now. A provider core builds adds no warning.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const savedDataDir = process.env.ORACLE_DATA_DIR;
const root = mkdtempSync(join(tmpdir(), 'vector-config-moved-'));
process.env.ORACLE_DATA_DIR = root;

const vectorConfig = await import('@/vector/config.ts');
const { vectorConfigRoutes } = await import('./_clusters.ts');
const app = vectorConfigRoutes();

beforeEach(() => {
  const config = vectorConfig.generateDefaultConfig();
  config.dataPath = join(root, 'lance');
  config.collections = { main: { collection: 'main_c', model: 'm', provider: 'none', adapter: 'lancedb', primary: true } };
  vectorConfig.writeVectorConfig(config, vectorConfig.configPath(root));
});
afterAll(() => {
  if (savedDataDir === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = savedDataDir;
  rmSync(root, { recursive: true, force: true });
});

const send = async (method: string, path: string, body: unknown) => {
  const res = await app.handle(new Request(`http://local${path}`, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() as Record<string, unknown> };
};

test('PUT /api/vector/config/:collection with a removed provider saves it and warns with the install sentence', async () => {
  const res = await send('PUT', '/api/vector/config/main', { provider: 'openai' });
  expect(res.status).toBe(200);
  expect(res.body.warnings).toEqual([expect.stringContaining('moved to plugin arra-embed-openai')]);
  expect(vectorConfig.loadVectorConfig(vectorConfig.configPath(root))?.collections.main?.provider).toBe('openai');
});

test('POST /api/vector/config/:collection with a provider nothing replaced warns that no plugin provides it', async () => {
  const res = await send('POST', '/api/vector/config/extra', { model: 'm', provider: 'gemini' });
  expect(res.status).toBe(200);
  expect(res.body.warnings).toEqual([expect.stringContaining('left core and no plugin provides it')]);
});

test('PUT /api/vector/config/:collection with ollama adds no warnings', async () => {
  const res = await send('PUT', '/api/vector/config/main', { provider: 'ollama' });
  expect(res.status).toBe(200);
  expect(res.body).not.toHaveProperty('warnings');
});
