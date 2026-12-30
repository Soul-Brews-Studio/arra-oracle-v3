// One passkey signs in to every space, so whatever space a request names and whatever is locked: adding one takes the setup code of this machine or the master
// token, removing one takes the master token. The whole server, the real two steps, the rows of passkeys.json counted.
import { beforeEach, expect, test } from 'bun:test';
import { LOCKABLE, SPACES, bossInStudio, master, passkeyServer, relayed } from './passkey-kit.ts';
import { SoftPasskey } from './soft-passkey.ts';

const { send, ids, lock, clear, options, verify, answer, enrol, remove, opens, code, notEnough } = await passkeyServer();
let owner: SoftPasskey;
beforeEach(async () => { clear(); owner = await enrol(master) as SoftPasskey; });
const lockAll = async (on: boolean) => { if (on) for (const space of LOCKABLE) await lock(space); };
const closed = (status: number) => status === 401 || status === 403;

for (const locked of [true, false]) for (const [space, named] of Object.entries(SPACES)) {
  const where = `naming ${space}, ${locked ? `the sign-in of ${LOCKABLE.join(', ')} on` : 'no sign-in on'}`;

  test(`adding, ${where}: refused in both steps, and what was answered is used up`, async () => {
    await lockAll(locked);
    for (const [who, headers] of await notEnough(space, owner)) {
      const first = await options({ ...named, ...headers });
      expect([who, first.status, first.text.includes('challenge')]).toEqual([who, 401, false]);
      const key = await SoftPasskey.create(), response = await answer(key, await options({ ...named, ...master })); // options that the owner took
      expect([who, (await verify({ ...named, ...headers }, response)).status, ids()]).toEqual([who, 401, [owner.credentialId]]);
      expect([who, (await verify({ ...named, ...master }, response)).status, ids()]).toEqual([who, 400, [owner.credentialId]]);
    }
  });

  test(`adding, ${where}: the master token, and a code from this machine, once each`, async () => {
    await lockAll(locked);
    let count = 1;
    for (const [who, headers, setupCode] of [['the master token', { ...relayed, ...master }], ['a code, by the login', bossInStudio, await code()], ['a code, by nobody', relayed, await code()]] as const) {
      const key = await enrol({ ...named, ...headers }, setupCode);
      expect([who, key instanceof SoftPasskey, ids().length]).toEqual([who, true, ++count]);
      for (const at of locked ? LOCKABLE : []) expect([who, at, await opens(at, key as SoftPasskey)]).toEqual([who, at, true]);
      if (setupCode) expect([who, await enrol({ ...named, ...headers }, setupCode), ids().length]).toEqual([who, 401, count]);
    }
  });

  test(`removing, ${where}: the master token, and no code`, async () => {
    await lockAll(locked);
    for (const [who, headers] of [...await notEnough(space, owner), ['nobody, at the machine', {}]] as const) {
      const got = await remove(owner.credentialId, { ...named, ...headers }, { setupCode: await code() });
      expect([who, closed(got.status), ids()]).toEqual([who, true, [owner.credentialId]]);
    }
    for (const at of locked ? LOCKABLE : []) expect([at, await opens(at, owner)]).toEqual([at, true]); // the owner's passkey signs in all the while
    expect([(await remove(owner.credentialId, { ...named, ...master })).status, ids()]).toEqual([200, []]);
  });

  test(`at the machine, ${where}: ${locked && space !== 'elm' ? 'a code is asked for' : 'no code is asked for, where it is there for the asking'}`, async () => {
    await lockAll(locked);
    const open = !locked || space === 'elm';
    expect([await enrol(named) instanceof SoftPasskey, ids().length]).toEqual([open, open ? 2 : 1]);
    expect([await enrol(named, await code()) instanceof SoftPasskey, ids().length]).toEqual([true, open ? 3 : 2]);
  });
}

test('the refusal says what to send and where it comes from', async () => {
  const add = await options(bossInStudio), gone = await remove(owner.credentialId, bossInStudio);
  expect(add.text).toMatch(/8-digit setup code or the master token.*curl -s http:\/\/127\.0\.0\.1:\d+\/api\/v1\/auth\/passkey\/setup-code.*Settings > Passkeys/);
  expect([gone.status, gone.text]).toEqual([403, expect.stringMatching(/takes the master token.*curl -X DELETE.*\/api\/v1\/auth\/passkeys\/<id>/)]);
});

test('the code is given at the machine only: not through the relay, to a login, to another machine or to a page of another site', async () => {
  const ask = async (headers: Record<string, string>) => { const got = await send('GET', 'auth/passkey/setup-code', headers); return [got.status, /"code"/.test(got.text)]; };
  for (const headers of [relayed, bossInStudio, { ...relayed, ...master }, { 'x-arra-peer-ip': '100.64.0.9' }, { origin: 'https://zz.example.test', 'sec-fetch-site': 'cross-site' }, { host: 'zz.example.test' }]) expect([headers, await ask(headers)]).toEqual([headers, [403, false]]);
  expect(await ask({})).toEqual([200, true]);
});
