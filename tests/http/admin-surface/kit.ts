// Shared by the tests here (#3388): the admin-gated route folders in-process, with the env a server holding private spaces has.
import { MASTER, asLogin, asMaster } from '@tests/connect/kit.ts';

export { MASTER, asLogin, asMaster };
export type Env = Record<string, string | undefined>;
export const TENANTS_ONLY_ENV: Env = { ORACLE_TENANT_TOKENS: '{"acme":"acme-secret"}' };
export const ADMIN_ENV: Env = { ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test' };
export const SPACE = { 'x-oracle-tenant-token': 'acme-secret' };

type App = { handle: (request: Request) => Promise<Response> };

export async function send(app: App, method: string, path: string, headers: Record<string, string> = {}, body?: unknown) {
  const res = await app.handle(new Request(`http://local${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }));
  return { status: res.status, text: await res.text() };
}
