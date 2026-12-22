/** GET /api/vector/index/status with a vector sidecar (#3388): the sidecar's job goes to the space this server started it for; the admin sees the sidecar's answer as it is. */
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
const tmp = tempDir('arra-vidx-sidecar-');
const HOST_PATH = '/srv/host/vault-root';
let sidecarJob = 'r1';
const sidecar = Bun.serve({
  port: 0, hostname: '127.0.0.1',
  fetch: (request) => new URL(request.url).pathname.endsWith('/start')
    ? Response.json({ jobId: sidecarJob, status: 'started' })
    : Response.json({ jobId: sidecarJob, model: 'bge-m3', status: 'indexing', current: 4, total: 8, startedAt: 1, repoRoot: HOST_PATH, error: `warn ${HOST_PATH}` }),
});
process.env.ORACLE_DATA_DIR = tmp;
process.env.ORACLE_DB_PATH = path.join(tmp, 'oracle.db');
process.env.ORACLE_TENANT_TOKENS = 'acme=tok-a,blue=tok-b';
process.env.ORACLE_MCP_HTTP_TOKEN = MASTER;
delete process.env.ORACLE_VECTOR_SERVER;
process.env.VECTOR_URL = `http://127.0.0.1:${sidecar.port}`;

let call: (method: 'GET' | 'POST', what: 'status' | 'start', headers: Record<string, string>) => Promise<Record<string, any>>;
beforeAll(async () => {
  const { default: statusRoute } = await import('@/routes/vector/index-status.ts');
  const { default: startRoute } = await import('@/routes/vector/index-start.ts');
  const app = new Elysia().use(statusRoute).use(startRoute);
  const fetcher = createTenantFetch((request) => app.handle(request));
  call = async (method, what, headers) => (await fetcher(new Request(`http://local/api/vector/index/${what}`, {
    method, headers: { ...(method === 'POST' ? { 'content-type': 'application/json' } : {}), ...headers }, ...(method === 'POST' ? { body: '{}' } : {}),
  }))).json() as Promise<Record<string, any>>;
});
afterAll(() => {
  sidecar.stop(true);
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  fs.rmSync(tmp, { recursive: true });
});

const ACME = { [TENANT_HEADER]: 'acme', [TENANT_TOKEN_HEADER]: 'tok-a' };
const BLUE = { [TENANT_HEADER]: 'blue', [TENANT_TOKEN_HEADER]: 'tok-b' };
const IDLE = { jobId: '', model: '', status: 'idle', current: 0, total: 0, startedAt: 0, docsPerSec: 0, eta: 0 };

test('a sidecar job this server did not start is nobody\'s: every space sees idle, the admin sees it', async () => {
  expect(await call('GET', 'status', ACME)).toEqual(IDLE);
  expect(await call('GET', 'status', {})).toEqual(IDLE);
  expect(await call('GET', 'status', asMaster())).toMatchObject({ jobId: 'r1', repoRoot: HOST_PATH });
});

test('a sidecar job started for a space: that space sees state and counts only, another space sees idle', async () => {
  sidecarJob = 'r2';
  expect(await call('POST', 'start', { ...ACME, ...asMaster() })).toMatchObject({ jobId: 'r2' });
  const own = await call('GET', 'status', ACME);
  expect(own).toEqual({ ...IDLE, status: 'indexing', current: 4, total: 8 });
  expect(await call('GET', 'status', BLUE)).toEqual(IDLE);
});
