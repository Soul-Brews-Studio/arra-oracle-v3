import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import { vectorHealthRoutes } from './_clusters.ts';
import { createEmbedderHealth } from '@/vector/embedder-health.ts';
import { registerEmbedder } from '@/vector/embedder-registry.ts';
import { fakeEmbedder } from '@tests/helpers/fake-embedder.ts';

const saved = process.env.ORACLE_DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), 'health-embedders-slow-'));
process.env.ORACLE_DATA_DIR = dir;
const slow = fakeEmbedder({ healthDelayMs: 1_200 });
afterAll(() => { slow.stop(); if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved; rmSync(dir, { recursive: true, force: true }); });

test('a service that takes 1.2 s to answer /health does not slow /api/vector/health: the first call says unknown, a later one says up', async () => {
  registerEmbedder({ name: 'slow', endpoint: slow.endpoint });
  const embedders = createEmbedderHealth();
  const app = new Elysia().use(vectorHealthRoutes({
    proxy: null, serviceRegistry: null, detectProviders: async () => ({ providers: [] }),
    vectorHealth: async () => ({ status: 'ok' as const, checked_at: '2026-12-08T10:00:00.000Z', engines: [] }),
    embedders: embedders.read,
  }));
  const get = async () => (await app.handle(new Request('http://local/api/vector/health'))).json();

  const started = performance.now();
  const first = await get();
  expect(performance.now() - started).toBeLessThan(500);
  expect(first.embedders).toEqual([{ name: 'slow', enabled: true, status: 'unknown' }]);

  const deadline = Date.now() + 5_000;
  let latest = first;
  while (latest.embedders[0].status === 'unknown' && Date.now() < deadline) {
    await Bun.sleep(50);
    latest = await get();
  }
  expect(latest.embedders[0].status).toBe('up');
  expect(typeof latest.embedders[0].checkedAt).toBe('string');
  expect(slow.requests.filter((r) => r.path === '/health')).toHaveLength(1);
});
