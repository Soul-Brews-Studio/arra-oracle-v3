/**
 * GET /api/vector/index/status through the REAL vector sidecar app (src/vector-server.ts in a child process), with the same
 * credentials in the sidecar's environment as in the main server's (#3388). The main server asks the sidecar with no
 * credential: the sidecar answers with the whole job, and only the main server makes the per-space view.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { createTenantFetch, TENANT_HEADER, TENANT_TOKEN_HEADER } from '@/middleware/tenant.ts';
import { MASTER, asMaster } from '@tests/connect/kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const KEYS = ['ORACLE_DATA_DIR', 'ORACLE_DB_PATH', 'ORACLE_TENANT_TOKENS', 'ORACLE_MCP_HTTP_TOKEN', 'ORACLE_VECTOR_SERVER', 'VECTOR_URL'] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const tmp = tempDir('arra-vidx-real-sidecar-');
for (const dir of ['home', 'data', 'cwd', 'plugins', 'main']) fs.mkdirSync(path.join(tmp, dir));
const TOKENS = 'acme=tok-a,blue=tok-b';
const JOB = { jobId: 'side-1', model: 'bge-m3', status: 'error', current: 3, total: 9, startedAt: 1, error: 'boom', repoRoot: '/srv/host/vault-root', space: 'default' };
const src = (file: string) => JSON.stringify(path.resolve(import.meta.dir, '../../../src', file));
const probe = `
  const { createVectorServerApp } = await import(${src('vector-server.ts')});
  const { indexer } = await import(${src('routes/vector/indexer-job.ts')});
  indexer.job = ${JSON.stringify(JOB)};
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: createVectorServerApp().fetch });
  console.log('PORT ' + server.port);
`;
const child = Bun.spawn([process.execPath, '-e', probe], {
  cwd: path.join(tmp, 'cwd'), stdout: 'pipe', stderr: 'pipe',
  env: { PATH: process.env.PATH ?? '', HOME: path.join(tmp, 'home'), MAW_PLUGINS_DIR: path.join(tmp, 'plugins'), VECTOR_PORT: '0',
    ORACLE_DATA_DIR: path.join(tmp, 'data'), ORACLE_DB_PATH: path.join(tmp, 'data', 'oracle.db'), ORACLE_EMBEDDER: 'none',
    ORACLE_VECTOR_SERVER: '1', ORACLE_TENANT_TOKENS: TOKENS, ORACLE_MCP_HTTP_TOKEN: MASTER },
});

let get: (headers: Record<string, string>) => Promise<Record<string, any>>;
beforeAll(async () => {
  const reader = child.stdout.getReader();
  let out = '';
  while (!/PORT \d+/.test(out)) {
    const { value, done } = await reader.read();
    if (done) throw new Error(`the sidecar did not start\n${out}\n${await new Response(child.stderr).text()}`);
    out += new TextDecoder().decode(value);
  }
  process.env.ORACLE_DATA_DIR = path.join(tmp, 'main');
  process.env.ORACLE_DB_PATH = path.join(tmp, 'main', 'oracle.db');
  process.env.ORACLE_TENANT_TOKENS = TOKENS;
  process.env.ORACLE_MCP_HTTP_TOKEN = MASTER;
  delete process.env.ORACLE_VECTOR_SERVER;
  process.env.VECTOR_URL = `http://127.0.0.1:${out.match(/PORT (\d+)/)![1]}`;
  const { default: statusRoute } = await import('@/routes/vector/index-status.ts');
  const { indexer } = await import('@/routes/vector/indexer-job.ts');
  indexer.remote = { jobId: JOB.jobId, space: 'acme' }; // this server started the sidecar's job for acme
  const app = new Elysia().use(statusRoute);
  const fetcher = createTenantFetch((request) => app.handle(request));
  get = async (headers) => (await fetcher(new Request('http://local/api/vector/index/status', { headers }))).json() as Promise<Record<string, any>>;
}, 30_000);
afterAll(() => {
  child.kill();
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  fs.rmSync(tmp, { recursive: true });
});

const IDLE = { jobId: '', model: '', status: 'idle', current: 0, total: 0, startedAt: 0, docsPerSec: 0, eta: 0 };

test('the admin sees the sidecar\'s whole job', async () => {
  expect(await get(asMaster())).toMatchObject({ jobId: 'side-1', model: 'bge-m3', status: 'error', current: 3, total: 9, error: 'boom', repoRoot: JOB.repoRoot });
});

test('the space the job was started for sees its state and counts only', async () => {
  expect(await get({ [TENANT_HEADER]: 'acme', [TENANT_TOKEN_HEADER]: 'tok-a' })).toEqual({ ...IDLE, status: 'error', current: 3, total: 9 });
});

test('another space, and the default space, see idle', async () => {
  expect(await get({ [TENANT_HEADER]: 'blue', [TENANT_TOKEN_HEADER]: 'tok-b' })).toEqual(IDLE);
  expect(await get({})).toEqual(IDLE);
});
