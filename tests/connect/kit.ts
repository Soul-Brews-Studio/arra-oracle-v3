// "Connect my AI" tests: the routes in-process against the test database (in memory under bun test), a request the way tailscale serve
// delivers it (loopback peer + identity headers), and helpers. No test touches the live data directory.
import { createRoutes } from '@/routes/connect/routes.gen.ts';
import { db, memberBlocks, memberInvites, memberTokens } from '@/db/index.ts';

export const MASTER = 'master-token-for-tests';
/** The socket peer the server stamps (src/arra/net.ts): a loopback peer is `tailscale serve` talking to us. */
export const LOOPBACK = { 'x-arra-peer-ip': '127.0.0.1' };
/** A person in the Studio this server serves: the login, and what a browser and Studio's own fetch add. */
export const asLogin = (login: string, name?: string): Record<string, string> => ({ ...LOOPBACK, 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio', 'tailscale-user-login': login, ...(name ? { 'tailscale-user-name': name } : {}) });
export const asMaster = (): Record<string, string> => ({ authorization: `Bearer ${MASTER}` });

export const ENV = { ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test' };
export const connect = (env: Record<string, string | undefined> = ENV) => createRoutes({ env });

export async function call(app: ReturnType<typeof connect>, method: 'GET' | 'POST', path: string, init: { headers?: Record<string, string>; body?: unknown } = {}) {
  const res = await app.handle(new Request(`http://local${path}`, {
    method,
    // a POST is JSON, as the page sends it (the routes refuse anything else); a test may override the type
    headers: { ...(method === 'POST' ? { 'content-type': 'application/json' } : {}), ...init.headers },
    ...(method === 'POST' ? { body: JSON.stringify(init.body ?? {}) } : {}),
  }));
  return { status: res.status, body: await res.json() as any };
}

export function resetConnectTables() {
  db.delete(memberTokens).run();
  db.delete(memberInvites).run();
  db.delete(memberBlocks).run();
}

/** A member token minted the way a person does it, through the route. */
export async function mintFor(login: string, headers: Record<string, string> = {}): Promise<string> {
  const { body } = await call(connect(), 'POST', '/api/connect/token', { headers: { ...asLogin(login), ...headers }, body: {} });
  return body.token as string;
}

/** The id of a login's newest token in the members list (as an admin reads it). */
export async function memberIdOf(login: string): Promise<string> {
  const { body } = await call(connect(), 'GET', '/api/connect/members', { headers: asMaster() });
  return (body.members as Array<{ id: string; login: string }>).find((m) => m.login === login)!.id;
}
