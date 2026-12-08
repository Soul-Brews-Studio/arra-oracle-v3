import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import list from '@/routes/vector/embedders.ts';
import { registerEmbedder } from '@/vector/embedder-registry.ts';

const saved = process.env.ORACLE_DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), 'embedders-list-'));
process.env.ORACLE_DATA_DIR = dir;
afterAll(() => { if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved; rmSync(dir, { recursive: true, force: true }); });

test('GET /api/vector/embedders is empty on a fresh data dir, then lists every registered service sorted by name', async () => {
  const app = new Elysia().use(list);
  const get = async () => (await app.handle(new Request('http://local/api/vector/embedders'))).json();
  expect(await get()).toEqual({ embedders: [], count: 0 });
  registerEmbedder({ name: 'zeta', endpoint: 'http://127.0.0.1:2' });
  registerEmbedder({ name: 'alpha', endpoint: 'http://127.0.0.1:1', model: 'm', enabled: false });
  const body = await get();
  expect(body.count).toBe(2);
  expect(body.embedders).toEqual([
    { name: 'alpha', endpoint: 'http://127.0.0.1:1', model: 'm', enabled: false },
    { name: 'zeta', endpoint: 'http://127.0.0.1:2', enabled: true },
  ]);
});
