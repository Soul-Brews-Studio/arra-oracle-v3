// Shared by the admin-*.test.ts files here: the indexer routes behind the store-admin gate (src/routes/indexer/index.ts), in-process.
// The routes under the gate are stubs that answer 200 "ran", so a request that passes the gate never starts a real index run.
import { Elysia } from 'elysia';
import { createIndexerApi } from '@/routes/indexer/index.ts';
import { LOOPBACK, MASTER, asLogin, asMaster } from '@tests/connect/kit.ts';

export { LOOPBACK, MASTER, asLogin, asMaster };
export type Env = Record<string, string | undefined>;

/** Tenant tokens set and no admin configured: the shape of a server holding private spaces. */
export const TENANTS_ONLY_ENV: Env = { ORACLE_TENANT_TOKENS: '{"acme":"acme-secret"}' };
export const ADMIN_ENV: Env = { ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test' };
export const SPACE = { 'x-oracle-tenant-token': 'acme-secret' };

const stub = new Elysia()
  .post('/api/indexer/start', () => ({ ran: 'start' }))
  .post('/api/indexer/stop', () => ({ ran: 'stop' }))
  .post('/api/indexer/reindex', () => ({ ran: 'reindex' }))
  .post('/api/indexer/scan', () => ({ ran: 'scan' }))
  .get('/api/indexer/progress', () => ({ ran: 'progress' }));

export async function post(env: Env, path: string, body?: unknown, headers: Record<string, string> = {}, raw?: string) {
  const init: RequestInit = { method: 'POST', headers: { ...(body !== undefined || raw ? { 'content-type': 'application/json' } : {}), ...headers } };
  if (raw !== undefined) init.body = raw; else if (body !== undefined) init.body = JSON.stringify(body);
  const res = await createIndexerApi(env, stub).handle(new Request(`http://local${path}`, init));
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, text };
}

export async function get(env: Env, path: string, headers: Record<string, string> = {}) {
  const res = await createIndexerApi(env, stub).handle(new Request(`http://local${path}`, { headers }));
  return { status: res.status };
}
