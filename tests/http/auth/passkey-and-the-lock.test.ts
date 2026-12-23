// A sign-in is switched on: a passkey that a login tried to make before opens nothing, one that is there already does, and the answer that switches it on
// lists those. The second step of adding is judged as things stand then. The same on a server without any credential.
import { beforeEach, expect, test } from 'bun:test';
import { MASTER, OWN_PAGE, bearer } from '@tests/http/server-wide/kit.ts';
import { LOCKABLE, SPACES, bossInStudio, master, passkeyServer, relayed } from './passkey-kit.ts';
import { SoftPasskey } from './soft-passkey.ts';

const { send, rows, ids, lock, clear, options, verify, answer, enrol, remove, signIn, opens, code } = await passkeyServer();
let owner: SoftPasskey;
beforeEach(async () => { clear(); owner = await enrol(master) as SoftPasskey; });

for (const [space, named] of Object.entries(SPACES)) for (const before of [true, false]) test(`the login, naming ${space}, ${before ? 'before any sign-in is on' : 'while the others are on'}: no passkey is made, and what it tried opens nothing`, async () => {
  const others = LOCKABLE.filter((one) => one !== space);
  if (!before) for (const one of others) await lock(one);
  const key = await SoftPasskey.create(), response = await answer(key, await options({ ...named, ...master }));
  expect([(await options({ ...named, ...bossInStudio })).status, (await verify({ ...named, ...bossInStudio }, response)).status, ids()]).toEqual([401, 401, [owner.credentialId]]);
  if (before) for (const one of others) await lock(one);
  for (const one of others) expect([one, await signIn(one, key), await opens(one, key), await opens(one, owner)]).toEqual([one, 401, false, true]);
});

for (const space of LOCKABLE) test(`the sign-in of ${space} is switched on between the two steps at the machine: the second takes a code, and what was answered is used up`, async () => {
  const named = SPACES[space]!, key = await SoftPasskey.create(), response = await answer(key, await options(named));
  await lock(space);
  expect([(await verify(named, response)).status, ids()]).toEqual([401, [owner.credentialId]]);
  expect([(await verify(named, response, await code())).status, (await verify({ ...named, ...master }, response)).status, ids()]).toEqual([400, 400, [owner.credentialId]]);
  expect([await signIn(space, key), await opens(space, key)]).toEqual([401, false]);
});

test('a code that is spent between the two steps is none', async () => {
  const setupCode = await code(), key = await SoftPasskey.create(), response = await answer(key, await options(relayed, setupCode));
  expect(await enrol(relayed, setupCode)).toBeInstanceOf(SoftPasskey);
  expect([(await verify(relayed, response, setupCode)).status, ids().length]).toEqual([401, 2]);
});

test('a passkey that is there when the sign-in is switched on opens it, and the answer lists it as the list does, without its key', async () => {
  const here = await enrol(SPACES.elm!) as SoftPasskey; // at the machine, while nothing is locked
  const said = await lock('default');
  expect(said.passkeys.map((k: { id: string }) => k.id)).toEqual([owner.credentialId, here.credentialId]);
  expect(said.passkeys).toEqual(JSON.parse((await send('GET', 'auth/passkeys')).text).passkeys);
  expect(said.passkeys[1]).toEqual(expect.objectContaining({ label: 'zz key', rpId: 'localhost', createdAt: rows()[1]!.createdAt }));
  expect(Object.keys(said.passkeys[1]).filter((name) => /key|counter/i.test(name))).toEqual([]);
  expect(said.passkeysNote).toContain('signs in here too');
  expect(await opens('default', here)).toBe(true);
  for (const body of [{ localBypass: false }, { authEnabled: false }]) expect((await send('POST', 'settings', master, body)).text).not.toContain('passkeys');
  clear();
  const none = await lock('default');
  expect([none.passkeys, 'passkeysNote' in none]).toEqual([[], false]);
});

test('no credential on the server: the person at the machine adds and removes; with the sign-in on, a code adds and the refusal to remove says the way', async () => {
  clear();
  const saved = { ...process.env };
  for (const name of ['ORACLE_MCP_HTTP_TOKEN', 'ARRA_ADMIN_LOGINS', 'ORACLE_TENANT_TOKENS']) delete process.env[name];
  try {
    for (const page of [{}, OWN_PAGE]) {
      const key = await enrol(page) as SoftPasskey;
      expect([(await remove(key.credentialId, page)).status, ids()]).toEqual([200, []]);
    }
    for (const from of [relayed, bossInStudio, { origin: 'https://zz.example.test', 'sec-fetch-site': 'cross-site' }]) for (const status of [await enrol(from), (await remove('zz', from)).status]) expect([from, status === 401 || status === 403, ids()]).toEqual([from, true, []]);
    expect((await send('POST', 'settings', OWN_PAGE, { newPassword: ['zz', 'open', 'word'].join('-'), authEnabled: true })).status).toBe(200);
    expect(await enrol(OWN_PAGE)).toBe(401);
    const key = await enrol(OWN_PAGE, await code()) as SoftPasskey, refused = await remove(key.credentialId, OWN_PAGE);
    expect([refused.status, ids(), await opens('default', key)]).toEqual([403, [key.credentialId], true]);
    expect(refused.text).toContain('set ORACLE_MCP_HTTP_TOKEN, or remove it at that machine with the sign-in switched off');
    expect((await send('POST', 'settings', OWN_PAGE, { authEnabled: false })).status).toBe(200);
    expect([(await remove(key.credentialId, OWN_PAGE)).status, ids()]).toEqual([200, []]);
  } finally { Object.assign(process.env, saved); }
});

test('the master token with the value of a space reads that it needs a value of its own, for both', async () => {
  process.env.ORACLE_MCP_HTTP_TOKEN = 'made-up-cedar';
  try {
    for (const got of [await options({ ...bearer('made-up-cedar'), ...relayed }), await remove('zz', bearer('made-up-cedar'))]) expect([got.status, got.text.includes('a value of its own')]).toEqual([403, true]);
    expect((await options({ ...bearer(MASTER), ...relayed })).text).not.toContain('a value of its own');
  } finally { process.env.ORACLE_MCP_HTTP_TOKEN = MASTER; }
});
