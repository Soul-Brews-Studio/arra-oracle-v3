import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Elysia } from 'elysia';
import register from '@/routes/vector/embedders-register.ts';

const saved = process.env.ORACLE_DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), 'embedders-bad-'));
process.env.ORACLE_DATA_DIR = dir;
afterAll(() => { if (saved === undefined) delete process.env.ORACLE_DATA_DIR; else process.env.ORACLE_DATA_DIR = saved; rmSync(dir, { recursive: true, force: true }); });

test('a bad endpoint (not http, with credentials, with a query) or a bad name is a 400 and nothing is written', async () => {
  const app = new Elysia().use(register);
  const post = (body: unknown) => app.handle(new Request('http://local/api/vector/embedders/register', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }));
  for (const body of [
    { name: 'x', endpoint: 'ftp://host' },
    { name: 'x', endpoint: 'nonsense' },
    { name: 'x', endpoint: 'http://user:secret@host:1' },
    { name: 'x', endpoint: 'http://host:1/?token=abc' },
    { name: 'bad name', endpoint: 'http://host:1' },
  ]) {
    const res = await post(body);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(typeof json.error).toBe('string');
    expect(JSON.stringify(json)).not.toContain('secret');
  }
  expect((await post({ name: 'x' })).status).toBe(422); // schema: endpoint missing
  expect(existsSync(join(dir, 'vector-server.json'))).toBe(false);
});
