import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import del from '@/routes/vector/embedders-delete.ts';
import { getEmbedder, registerEmbedder } from '@/vector/embedder-registry.ts';

const saved = process.env.ORACLE_DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), 'embedders-delete-'));
process.env.ORACLE_DATA_DIR = dir;
afterAll(() => { if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved; rmSync(dir, { recursive: true, force: true }); });

test('DELETE /api/vector/embedders/:name removes a registered service and 404s on an unknown one', async () => {
  const app = new Elysia().use(del);
  registerEmbedder({ name: 'gone', endpoint: 'http://127.0.0.1:1' });
  registerEmbedder({ name: 'stays', endpoint: 'http://127.0.0.1:2' });
  const res = await app.handle(new Request('http://local/api/vector/embedders/gone', { method: 'DELETE' }));
  expect(res.status).toBe(200);
  expect(await res.json()).toMatchObject({ success: true, removed: 'gone' });
  expect(getEmbedder('gone')).toBeUndefined();
  expect(getEmbedder('stays')).toBeDefined();
  const again = await app.handle(new Request('http://local/api/vector/embedders/gone', { method: 'DELETE' }));
  expect(again.status).toBe(404);
});
