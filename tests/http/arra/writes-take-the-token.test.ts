// A write under /api/arra on a server with a credential: the master token, or an admin's login from Studio's own page. Each write is judged by what it left.
import { afterEach, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import { join } from 'node:path';
import { setEnv } from '@tests/_support/env-undo.ts';
import { admin, appHere, data, master, OPEN_LOCAL, OTHERS } from '@tests/_support/file-owner-kit.ts';
import { effects, OTHER_WRITES, READS, sowHub, stray, WRITES } from '@tests/_support/arra-writes-kit.ts';

let ask: Awaited<ReturnType<typeof appHere>>;
let undo = () => {};
beforeAll(async () => { ask = await appHere(); });
afterEach(() => { undo(); undo = () => {}; });

const { 'x-requested-with': _mark, ...asLink } = admin as Record<string, string>;
const CALLERS = {
  ...OTHERS, "the admin's login as a link": asLink, "the admin's login from a script": { ...asLink, 'sec-fetch-site': '' },
  'a page on another port of this machine': { host: 'localhost:47778', origin: 'http://localhost:3999' },
  "the mark without a login": { 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' },
};
for (const [who, headers] of Object.entries(CALLERS)) test(`${who}: every write is refused and nothing changes`, async () => {
  sowHub();
  const before = effects(), shut = headers === OTHERS['a named space without its token'] ? [400] : [401, 403]; // the space's own door answers that one
  for (const [path, body] of [...WRITES(), ...OTHER_WRITES]) for (const way of [path, `${path}/`]) {
    const { status, text } = await ask('POST', way, headers, body);
    expect([way, body, shut.includes(status), typeof JSON.parse(text).error]).toEqual([way, body, true, 'string']);
  }
  expect(effects()).toEqual(before);
});

for (const [who, headers] of [['the master token', master], ["an admin's login from Studio's page", admin]] as const) test(`${who}: every write does its work`, async () => {
  for (const [path, body, changes] of WRITES()) {
    sowHub();
    const before = effects();
    const { status, text } = await ask('POST', path, headers, body);
    expect([path, body, status, text]).toEqual([path, body, 200, expect.any(String)]);
    if (changes !== 'rows') expect([path, effects()[changes] !== before[changes]]).toEqual([path, true]);
  }
  for (const [path, body] of OTHER_WRITES) expect([path, [401, 403].includes((await ask('POST', path, headers, body)).status)]).toEqual([path, false]);
});

test('without the token the reads answer a caller on this machine, and a refused write says which variable to set', async () => {
  sowHub();
  for (const [method, path, body] of READS) for (const way of [path, `${path}/`]) expect([way, body, (await ask(method, way, {}, body)).status]).toEqual([way, body, 200]);
  const { status, text } = await ask('POST', 'arra/hub/invite', {}, { for: '1h' });
  expect(status).toBe(401);
  expect(text).toContain('ORACLE_MCP_HTTP_TOKEN');
  expect(text).not.toContain('no master token yet');
  const byLogin = await ask('POST', 'arra/hub/invite', asLink, { for: '1h' }); // it is told what a login can do
  expect([byLogin.status, byLogin.text.includes('A login saves only in the Studio'), byLogin.text.includes('The arra command line')]).toEqual([403, true, false]);
});

for (const set of [{ ORACLE_TENANT_TOKENS: '{"acme":"made-up-acme"}' }, { ORACLE_TENANT_API_KEYS: '{"acme":"made-up-acme"}' }, { ORACLE_PRIVATE_SPACES: 'relic' }, { ARRA_ADMIN_LOGINS: 'boss@acme.test' }]) {
  test(`${Object.keys(set)[0]} alone is a credential as well: the refusal says that the server has no master token`, async () => {
    undo = setEnv({ ...OPEN_LOCAL, ...set });
    sowHub();
    const before = effects();
    const { status, text } = await ask('POST', 'arra/hub/invite', {}, { for: '1h' });
    expect([status, text.includes('no master token yet: set ORACLE_MCP_HTTP_TOKEN')]).toEqual([401, true]);
    expect(effects()).toEqual(before);
  });
}

test('an open local server: the person at the machine writes, also from a page of this machine; nobody else', async () => {
  undo = setEnv(OPEN_LOCAL);
  for (const headers of [{}, { host: 'localhost:47778', origin: 'http://localhost:3000' }]) for (const [path, body, changes] of WRITES()) { // on the CORS list by default
    sowHub();
    const before = effects();
    expect([path, (await ask('POST', path, headers, body)).status]).toEqual([path, 200]);
    if (changes !== 'rows') expect([path, effects()[changes] !== before[changes]]).toEqual([path, true]);
  }
  sowHub();
  const before = effects();
  for (const headers of [{ 'x-arra-peer-ip': '100.64.0.7' }, { 'x-forwarded-for': '100.64.0.7' }, { host: 'zz.example.test' }, { origin: 'https://zz.example.test' }] as Record<string, string>[]) expect((await ask('POST', 'arra/hub/invite', headers, { for: '1h' })).status).toBe(403);
  expect(effects()).toEqual(before);
});

test('a vault is one that is connected, by its name: a path to another repo is refused for the owner too', async () => {
  sowHub();
  const before = effects();
  for (const [path, body] of [['arra/share', {}], ['arra/vault', { action: 'share' }]] as const) {
    const { status, text } = await ask('POST', path, master, { ...body, text: 'zz stray', vault: stray });
    expect([status, text.includes('no vault named')]).toEqual([400, true]);
  }
  expect(effects()).toEqual(before);
});

test('the refusal says how a vault is connected to this server, and done as it says the note is shared, without a restart', async () => {
  let n = 0; // a text that is there already is not shared again
  const file = join(data, 'arra.json'), share = (vault?: string) => ask('POST', 'arra/share', master, { text: `zz to be shared ${n++}`, ...(vault && { vault }) });
  for (const [given, said] of [[stray, { name: 'stray', path: stray }], ['stray', { name: 'stray', path: expect.any(String) }], [undefined, { name: expect.any(String), path: expect.any(String) }]] as const) {
    sowHub();
    if (!given) fs.writeFileSync(file, '{}');
    const { status, text } = await share(given), [, entry = '{}', where] = /add (\{.+?\}) to "vaults" in (\S+);/.exec(JSON.parse(text).error) ?? [];
    expect([given, status, JSON.parse(entry), where]).toEqual([given, 400, said, file]);
    const { name } = JSON.parse(entry) as { name: string };
    fs.writeFileSync(file, JSON.stringify({ vaults: [{ name, path: stray }] }));
    const before = effects();
    expect([given, (await share(name)).status, effects().stray === before.stray]).toEqual([given, 200, false]);
  }
});
