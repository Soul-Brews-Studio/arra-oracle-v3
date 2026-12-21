// Shared by the admin-*.test.ts files here: the vector routes behind the store-admin gate (src/routes/vector/index.ts), in-process,
// with an env of the test's choosing. A request carries only what the test gives it, the way tailscale serve or a curl would.
import { createVectorApi } from '@/routes/vector/index.ts';
import { LOOPBACK, MASTER, asLogin, asMaster } from '@tests/connect/kit.ts';

export { LOOPBACK, MASTER, asLogin, asMaster };
export type Env = Record<string, string | undefined>;

/** A server with a master token and one admin login. */
export const ADMIN_ENV: Env = { ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test' };
/** A server with tenant tokens but no admin configured. */
export const TENANTS_ONLY_ENV: Env = { ORACLE_TENANT_TOKENS: '{"acme":"acme-secret"}' };
/** A harmless write: clears the in-memory fanout cache. */
export const WRITE = { method: 'DELETE', path: '/api/vector/fanout/cache' } as const;

export async function send(env: Env, method: string, path: string, headers: Record<string, string> = {}) {
  const res = await createVectorApi(env).handle(new Request(`http://local${path}`, { method, headers }));
  const text = await res.text();
  let body: any = null;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body, text };
}

export const write = (env: Env, headers: Record<string, string> = {}) => send(env, WRITE.method, WRITE.path, headers);
