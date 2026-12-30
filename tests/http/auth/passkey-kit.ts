/** The whole server with four spaces, their sign-in locks, every kind of caller and the real two steps of a passkey (soft-passkey.ts). Call once per file. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { HOST, MASTER, OWN_PAGE, bearer, login, serverWide, type Headers_ } from '@tests/http/server-wide/kit.ts';
import { SoftPasskey } from './soft-passkey.ts';

export const ORIGIN = `http://${HOST}`;
const CEDAR = 'made-up-cedar';
/** What a request that names the space sends. Only cedar has a token of its own. */
export const SPACES: Record<string, Headers_> = {
  default: {}, dogwood: { 'x-oracle-tenant': 'dogwood' }, cedar: { 'x-oracle-tenant': 'cedar', 'x-oracle-tenant-token': CEDAR }, elm: { 'x-oracle-tenant': 'elm' },
};
/** These get a sign-in lock where a test wants one; elm never does. */
export const LOCKABLE = ['default', 'dogwood', 'cedar'];
export const master = bearer(MASTER), relayed: Headers_ = { 'x-forwarded-for': '100.64.0.7' };
export const boss = login('boss@acme.test'), bossInStudio: Headers_ = { ...boss, ...OWN_PAGE };
type Row = { id: string; createdAt: string };

export async function passkeyServer() {
  const { send, sqlite } = await serverWide({ ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test', ORACLE_TENANT_TOKENS: JSON.stringify({ cedar: CEDAR }) });
  for (const id of ['dogwood', 'cedar', 'elm']) sqlite.prepare('INSERT INTO tenants (id, name, created_at, updated_at) VALUES (?, ?, 1, 1)').run(id, id);
  const { mintMemberToken } = await import('@/connect/store.ts');
  const { passkeyFile } = await import('@/auth/passkey-store.ts');
  /** The rows of passkeys.json, read from the file. */
  const rows = (): Row[] => (existsSync(passkeyFile()) ? JSON.parse(readFileSync(passkeyFile(), 'utf8')).passkeys : []);
  const ids = () => rows().map((row) => row.id);
  /** Switches the sign-in of a space on, with a password and no way round it on this machine; the answer. */
  const lock = async (space: string) => {
    const got = await send('POST', 'settings', { ...SPACES[space], ...master }, { newPassword: ['zz', space, 'word'].join('-'), authEnabled: true, localBypass: false });
    if (got.status !== 200) throw new Error(`${space} is not locked: ${got.text}`);
    return JSON.parse(got.text);
  };
  /** No lock anywhere and no passkey. */
  const clear = () => {
    sqlite.query("DELETE FROM settings WHERE key LIKE '%auth%'").run();
    if (existsSync(passkeyFile())) writeFileSync(passkeyFile(), JSON.stringify({ ...JSON.parse(readFileSync(passkeyFile(), 'utf8')), passkeys: [] }));
  };
  const options = (headers: Headers_, setupCode?: string) => send('POST', 'auth/passkey/register/options', headers, setupCode ? { setupCode } : {});
  const verify = (headers: Headers_, response: unknown, setupCode?: string) => send('POST', 'auth/passkey/register/verify', headers, { response, label: 'zz key', ...(setupCode ? { setupCode } : {}) });
  const answer = async (key: SoftPasskey, given: { text: string }) => key.register(JSON.parse(given.text).options, ORIGIN);
  /** Both steps; the key, or the status that refused it. */
  const enrol = async (headers: Headers_, setupCode?: string): Promise<SoftPasskey | number> => {
    const key = await SoftPasskey.create(), first = await options(headers, setupCode);
    if (first.status !== 200) return first.status;
    const second = await verify(headers, await answer(key, first), setupCode);
    return second.status === 200 ? key : second.status;
  };
  const remove = (id: string, headers: Headers_, body?: object) => send('DELETE', `auth/passkeys/${id}`, headers, body);
  /** A sign-in with this passkey, naming the space, by somebody with nothing else: the cookie, or the status that refused it. */
  const signIn = async (space: string, key: SoftPasskey): Promise<string | number> => {
    const first = await send('POST', 'auth/passkey/login/options', { ...SPACES[space], ...relayed }, {});
    if (first.status !== 200) return first.status;
    const second = await send('POST', 'auth/passkey/login/verify', { ...SPACES[space], ...relayed }, { response: await key.login(JSON.parse(first.text).options, ORIGIN) });
    return second.status === 200 ? second.headers.get('set-cookie')!.split(';')[0]! : second.status;
  };
  /** Does a sign-in with this passkey open the settings of that space? */
  const opens = async (space: string, key: SoftPasskey) => {
    const cookie = await signIn(space, key);
    return typeof cookie === 'string' && (await send('GET', 'settings', { ...SPACES[space], ...relayed, cookie })).status === 200;
  };
  /** A code, as this machine gets one. */
  const code = async (): Promise<string> => JSON.parse((await send('GET', 'auth/passkey/setup-code')).text).code;
  /** Who is never enough, from another device. `owner`: a passkey of the owner's, for the sessions. */
  const notEnough = async (space: string, owner: SoftPasskey): Promise<Array<[string, Headers_]>> => {
    const session = async (name: string) => ({ ...OWN_PAGE, ...relayed, cookie: await signIn(name, owner) as string });
    const member = mintMemberToken({ login: 'ann@acme.test', displayName: 'Ann', tenantId: space, scope: 'write', createdBy: 'zz' }).token;
    return [['an admin login from Studio', bossInStudio], ['an admin login, plain', boss], ["a stranger's login", { ...login('eve@acme.test'), ...OWN_PAGE }], ['a member', { ...bearer(member), ...relayed }],
      ['nobody', relayed], ['a session of that space', await session(space)], ['a session of another space', await session(space === 'dogwood' ? 'default' : 'dogwood')], ['the login and the session', { ...await session(space), ...bossInStudio }]];
  };
  return { send, rows, ids, lock, clear, options, verify, answer, enrol, remove, signIn, opens, code, notEnough };
}
