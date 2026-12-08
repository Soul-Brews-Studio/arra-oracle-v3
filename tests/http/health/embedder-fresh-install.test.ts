/** #3125: a fresh install, with no embedder plugin and no embedder configured, reports embedderStatus degraded (it does not fail). */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRoutes as createHealthRoutes } from '@/routes/health/routes.gen.ts';
import { clearEmbedderRuntimeStatusForTests } from '@/vector/embedder-config.ts';

const ENV = ['ORACLE_DATA_DIR', 'ORACLE_EMBEDDING_PROVIDER', 'ORACLE_EMBEDDER', 'ORACLE_EMBEDDER_BACKEND', 'EMBEDDER_TYPE', 'OLLAMA_BASE_URL', 'OLLAMA_HOST'];
const saved = Object.fromEntries(ENV.map((name) => [name, process.env[name]]));
const dir = mkdtempSync(join(tmpdir(), 'embedder-fresh-'));

beforeAll(() => { for (const name of ENV) delete process.env[name]; process.env.ORACLE_DATA_DIR = dir; clearEmbedderRuntimeStatusForTests(); });
afterAll(() => {
  rmSync(dir, { recursive: true, force: true }); clearEmbedderRuntimeStatusForTests();
  for (const name of ENV) { if (saved[name] === undefined) delete process.env[name]; else process.env[name] = saved[name]; }
});

test('GET /api/health on an empty data dir answers 200 with embedderStatus degraded and no embedder named', async () => {
  const app = createHealthRoutes({ uptimeSeconds: () => 1, pluginCount: 0, pluginStatuses: () => [], vectorHealth: async () => ({ status: 'ok', engines: [], collections: [], checked_at: new Date().toISOString() }) as never });
  const res = await app.handle(new Request('http://local/api/health'));
  const body = await res.json() as Record<string, any>;
  expect(res.status).toBe(200);
  expect(body.embedderStatus).toMatchObject({ status: 'degraded', source: 'auto-default', explicit: false });
  expect(body.embedderStatus.reason).toContain('FTS5-only');
  expect(body.vectorStatus).toBe('degraded');
});
