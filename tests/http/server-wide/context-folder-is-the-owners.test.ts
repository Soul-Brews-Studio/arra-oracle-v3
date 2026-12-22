// GET /api/context starts git in a folder. A folder of the request counts for the owner of the server only; anybody else gets the server's own.
import { expect, test } from 'bun:test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { MASTER, OWN_PAGE, bearer, from, login, serverWide, type Headers_ } from './kit.ts';

const root = tempDir('zz-context-');
const repo = (name: string) => {
  const dir = join(root, 'github.com/zz', name);
  mkdirSync(dir, { recursive: true });
  Bun.spawnSync(['git', 'init', '-q', '-b', `branch-of-${name}`], { cwd: dir });
  return dir;
};
const own = repo('own'), other = repo('other');
const ENV = { ORACLE_MCP_HTTP_TOKEN: MASTER, ARRA_ADMIN_LOGINS: 'boss@acme.test' };
const { send } = await serverWide({ ...ENV, ORACLE_CWD: own });
const branch = async (headers: Headers_, cwd?: string) => JSON.parse((await send('GET', `context${cwd ? `?cwd=${encodeURIComponent(cwd)}` : ''}`, headers)).text).branch;
const boss = login('boss@acme.test');

for (const [who, headers] of [['nobody', {}], ['a wrong token', bearer('made-up-wrong')], ['a login that is no admin', { ...login('ann@acme.test'), ...OWN_PAGE }], ["an admin's login alone", boss], ["an admin's login from another site's page", { ...boss, ...from('https://zz.example.test') }]] as Array<[string, Headers_]>) {
  test(`${who}: the folder of the request does not count`, async () => {
    expect([await branch(headers, other), await branch(headers)]).toEqual(['branch-of-own', 'branch-of-own']);
  });
}
test("the master token, and the admin's login from Studio's own page: the folder counts", async () => {
  for (const headers of [bearer(MASTER), { ...boss, ...OWN_PAGE }]) expect(await branch(headers, other)).toBe('branch-of-other');
});
test('open local server: the person at the machine names a folder, a page of another site and another machine do not', async () => {
  for (const name of Object.keys(ENV)) delete process.env[name];
  try {
    expect(await branch({}, other)).toBe('branch-of-other');
    for (const headers of [from('https://zz.example.test'), { 'x-arra-peer-ip': '192.168.1.9' }, { 'x-forwarded-for': '100.64.0.9' }]) expect(await branch(headers, other)).toBe('branch-of-own');
  } finally { Object.assign(process.env, ENV); }
});
