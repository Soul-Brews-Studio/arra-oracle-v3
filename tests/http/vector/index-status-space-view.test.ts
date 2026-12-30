/** GET /api/vector/index/status (#3388): the store admin sees the whole job; a space sees the state and counts of its own job and nothing else. */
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
const tmp = tempDir('arra-vidx-status-');
process.env.ORACLE_DATA_DIR = tmp;
process.env.ORACLE_DB_PATH = path.join(tmp, 'oracle.db');
process.env.ORACLE_TENANT_TOKENS = 'acme=tok-a,blue=tok-b';
process.env.ORACLE_MCP_HTTP_TOKEN = MASTER;
process.env.ORACLE_VECTOR_SERVER = '1'; // no sidecar: the job is this process's own
delete process.env.VECTOR_URL;

const HOST_PATH = '/srv/host/vault-root';
let status: (headers?: Record<string, string>) => Promise<Record<string, any>>;
let jobs: typeof import('@/routes/vector/indexer-job.ts');
beforeAll(async () => {
  jobs = await import('@/routes/vector/indexer-job.ts');
  const { default: route } = await import('@/routes/vector/index-status.ts');
  const app = new Elysia().use(route);
  const fetcher = createTenantFetch((request) => app.handle(request));
  status = async (headers = {}) => (await fetcher(new Request('http://local/api/vector/index/status', { headers }))).json() as Promise<Record<string, any>>;
});
afterAll(() => {
  for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  fs.rmSync(tmp, { recursive: true });
});

const acmeJob = () => ({
  jobId: 'vidx-1', model: 'bge-m3', models: ['bge-m3'], status: 'error' as const, current: 3, total: 9, startedAt: 1,
  error: `ENOENT: no such file, open '${HOST_PATH}/x.md'`, repoRoot: HOST_PATH, source: 'filesystem' as const, space: 'acme',
});
const ACME = { [TENANT_HEADER]: 'acme', [TENANT_TOKEN_HEADER]: 'tok-a' };
const BLUE = { [TENANT_HEADER]: 'blue', [TENANT_TOKEN_HEADER]: 'tok-b' };

test('another space sees an idle job: no state, counts, model, path or error of the running one', async () => {
  jobs.indexer.job = acmeJob();
  for (const headers of [BLUE, {}]) {
    const body = await status(headers);
    expect(body).toEqual({ jobId: '', model: '', status: 'idle', current: 0, total: 0, startedAt: 0, docsPerSec: 0, eta: 0 });
  }
});

test('the job\'s own space sees its state and counts, without the path, the error text or the model', async () => {
  jobs.indexer.job = acmeJob();
  const body = await status(ACME);
  expect(body).toMatchObject({ status: 'error', current: 3, total: 9 });
  expect(body.repoRoot).toBeUndefined();
  expect(body.error).toBeUndefined();
  expect(JSON.stringify(body)).not.toContain(HOST_PATH);
  expect(JSON.stringify(body)).not.toContain('bge-m3');
});

test('a job with no space recorded is the default space\'s', async () => {
  const { space: _space, ...job } = acmeJob();
  jobs.indexer.job = job;
  expect(await status({})).toMatchObject({ status: 'error', current: 3, total: 9 });
  expect((await status(ACME)).status).toBe('idle');
});

test('the store admin sees the whole job', async () => {
  jobs.indexer.job = acmeJob();
  const body = await status(asMaster());
  expect(body).toMatchObject({ jobId: 'vidx-1', model: 'bge-m3', status: 'error', repoRoot: HOST_PATH, space: 'acme' });
  expect(body.error).toContain(HOST_PATH);
});
