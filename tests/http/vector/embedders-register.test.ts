import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import register from '@/routes/vector/embedders-register.ts';

const saved = process.env.ORACLE_DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), 'embedders-register-'));
process.env.ORACLE_DATA_DIR = dir;
afterAll(() => { if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved; rmSync(dir, { recursive: true, force: true }); });

test('POST /api/vector/embedders/register stores the service in vector-server.json and echoes it back', async () => {
  const app = new Elysia().use(register);
  const res = await app.handle(new Request('http://local/api/vector/embedders/register', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'ane', endpoint: 'http://127.0.0.1:11445/', model: 'gemma' }),
  }));
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body).toMatchObject({ success: true, embedder: { name: 'ane', endpoint: 'http://127.0.0.1:11445', model: 'gemma', enabled: true } });
  expect(JSON.parse(readFileSync(join(dir, 'vector-server.json'), 'utf8')).embedders.ane.model).toBe('gemma');
});
