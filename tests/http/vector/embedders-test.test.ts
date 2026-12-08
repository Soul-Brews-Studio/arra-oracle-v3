import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import testRoute from '@/routes/vector/embedders-test.ts';
import { registerEmbedder } from '@/vector/embedder-registry.ts';
import { fakeEmbedder } from '@tests/helpers/fake-embedder.ts';

const saved = process.env.ORACLE_DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), 'embedders-test-'));
process.env.ORACLE_DATA_DIR = dir;
afterAll(() => { if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved; rmSync(dir, { recursive: true, force: true }); });

const call = (app: Elysia, name: string) => app.handle(new Request(`http://local/api/vector/embedders/${encodeURIComponent(name)}/test`, { method: 'POST' }));

test('POST /api/vector/embedders/:name/test probes the service: 200 when it embeds, 503 with the error when it does not, 404 when unknown', async () => {
  const app = new Elysia().use(testRoute);
  const up = fakeEmbedder({ dimensions: 5 });
  try {
    registerEmbedder({ name: 'embed:up', endpoint: up.endpoint, model: 'model' });
    const ok = await call(app, 'embed:up');
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ success: true, reachable: true, embedOk: true, dimension: 5, models: ['model'] });
  } finally { up.stop(); }
  registerEmbedder({ name: 'down', endpoint: 'http://127.0.0.1:1' });
  const bad = await call(app, 'down');
  expect(bad.status).toBe(503);
  expect(await bad.json()).toMatchObject({ success: false, reachable: false, error: expect.any(String) });
  expect((await call(app, 'missing')).status).toBe(404);
});
