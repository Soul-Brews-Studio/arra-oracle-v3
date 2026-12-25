/** #3125: a vector-server.json that still names a provider that left core does not stop the server: /api/health answers 200 with the embedder degraded, naming it. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRoutes as createHealthRoutes } from '@/routes/health/routes.gen.ts';
import { clearEmbedderRuntimeStatusForTests } from '@/vector/embedder-config.ts';

const ENV = ['ORACLE_DATA_DIR', 'ORACLE_EMBEDDING_PROVIDER', 'ORACLE_EMBEDDER', 'ORACLE_EMBEDDER_BACKEND', 'EMBEDDER_TYPE', 'OLLAMA_BASE_URL', 'OLLAMA_HOST'];
const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
const dir = mkdtempSync(join(tmpdir(), 'embedder-removed-health-'));

beforeAll(() => {
  for (const name of ENV) delete process.env[name];
  process.env.ORACLE_DATA_DIR = dir;
  writeFileSync(join(dir, 'vector-server.json'), JSON.stringify({
    version: '1.0', enabled: true,
    collections: { docs: { collection: 'docs', model: '@cf/baai/bge-m3', provider: 'cloudflare-ai', adapter: 'lancedb', primary: true } },
  }));
  clearEmbedderRuntimeStatusForTests();
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true }); clearEmbedderRuntimeStatusForTests();
  for (const name of ENV) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
});

test('GET /api/health answers 200, embedderStatus degraded with the provider named and nothing to install (no plugin replaced it)', async () => {
  const app = createHealthRoutes({ uptimeSeconds: () => 1, pluginCount: 0, pluginStatuses: () => [], vectorHealth: async () => ({ status: 'ok', engines: [], collections: [], checked_at: new Date().toISOString() }) as never });
  const res = await app.handle(new Request('http://local/api/health'));
  const body = await res.json() as Record<string, any>;
  expect(res.status).toBe(200);
  expect(body.embedderStatus).toMatchObject({ status: 'degraded', provider: 'cloudflare-ai' });
  expect(body.embedderStatus.reason).toContain('"cloudflare-ai" left core and no plugin provides it');
  expect(body.vectorStatus).toBe('degraded');
});
