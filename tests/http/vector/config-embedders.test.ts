import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import configGet from '@/routes/vector/config-get.ts';
import { registerEmbedder } from '@/vector/embedder-registry.ts';

const saved = process.env.ORACLE_DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), 'config-embedders-'));
process.env.ORACLE_DATA_DIR = dir;
afterAll(() => { if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved; rmSync(dir, { recursive: true, force: true }); });

test('GET /api/vector/config lists the registered embedders next to the collections; none registered = an empty list', async () => {
  const app = new Elysia().use(configGet);
  const get = async () => (await app.handle(new Request('http://local/api/vector/config'))).json();
  expect((await get()).embedders).toEqual([]);
  registerEmbedder({ name: 'ane', endpoint: 'http://127.0.0.1:11445', model: 'gemma' });
  const body = await get();
  expect(body.embedders).toEqual([{ name: 'ane', endpoint: 'http://127.0.0.1:11445', model: 'gemma', enabled: true }]);
  expect(Object.keys(body.config.collections).length).toBeGreaterThan(0);
});
