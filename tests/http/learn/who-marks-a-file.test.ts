// What replaced a note goes into the note's own file on the word of the owner, or of a caller that shows the space's own token (what PATCH /api/doc
// asks). Anybody else's mark counts in the database: the file stays as it is, byte for byte, and the answer says so.
import { afterEach, beforeAll, expect, test } from 'bun:test';
import { setEnv } from '@tests/_support/env-undo.ts';
import { acme, admin, appHere, beforeTheServer, master, OPEN_LOCAL, OTHERS, relic, rows, text } from '@tests/_support/file-owner-kit.ts';

type Headers = Record<string, string>;
let ask: Awaited<ReturnType<typeof appHere>>, undo = () => {}, n = 0;
beforeAll(async () => { await beforeTheServer(() => {}); ask = await appHere(); });
afterEach(() => { undo(); undo = () => {}; });

const json = async (method: string, path: string, headers: Headers, body?: unknown) => { const { status, text: said } = await ask(method, path, headers, body); return { status, body: (() => { try { return JSON.parse(said); } catch { return {}; } })() as Record<string, unknown> }; };
/** Two notes of a space, stored with its own right: the old one and the one that replaces it. */
async function pair(owner: Headers): Promise<{ old: string; by: string; file: string }> {
  const learn = async (pattern: string) => String((await json('POST', 'learn', owner, { pattern })).body.id);
  const old = await learn(`the old lamp number ${n += 1}`), by = await learn(`the new lamp number ${n}`);
  return { old, by, file: rows<{ f: string }>('SELECT source_file AS f FROM oracle_documents WHERE id = ?', old)[0]!.f };
}
const marked = (id: string) => rows<{ is: number }>('SELECT superseded_by IS NOT NULL OR superseded_at IS NOT NULL OR superseded_reason IS NOT NULL AS "is" FROM oracle_documents WHERE id = ?', id)[0]!.is === 1;
const WHY = 'said better, in words of the caller';
const DOORS: Record<string, (old: string, by: string, who: Headers) => ReturnType<typeof json>> = {
  'POST /api/supersede/document': (old, by, who) => json('POST', 'supersede/document', who, { oldId: old, newId: by, reason: WHY }),
  'PUT /api/learn/:id': (old, by, who) => json('PUT', `learn/${old}`, who, { supersededBy: by, supersededReason: WHY }),
  'DELETE /api/learn/:id': (old, _by, who) => json('DELETE', `learn/${old}`, who),
};

for (const [door, go] of Object.entries(DOORS)) {
  for (const [who, headers] of Object.entries(OTHERS)) test(`${door}, ${who}: the file of a note of the owner stays as it is`, async () => {
    const { old, by, file } = await pair(master), before = text(file), { status, body } = await go(old, by, headers);
    expect(text(file)).toBe(before);
    expect(marked(old)).toBe(status === 200);
    if (status === 200) expect(body).toMatchObject({ file_marked: false, file_note: expect.stringMatching(/in the database.*owner/) });
    if (who === 'nobody') expect(status).toBe(200); // the database takes it, as before
  });

  for (const [who, headers] of Object.entries({ 'the master token': master, "an admin's login from Studio's page": admin as Headers, 'a private space with its token, its own note': relic, 'a named space with its token, its own note': acme })) test(`${door}, ${who}: the file says it too`, async () => {
    const { old, by, file } = await pair(headers), before = text(file), { status, body } = await go(old, by, headers);
    expect([status, body.file_marked]).toEqual([200, true]);
    expect(text(file)).not.toBe(before);
    expect(text(file)).toContain(door.startsWith('DELETE') ? 'arra_superseded_at: ' : `arra_superseded_reason: "${WHY}"`);
  });

  test(`${door} on an open local server: the person at the machine is the owner, a page of another site is not`, async () => {
    undo = setEnv(OPEN_LOCAL);
    const { old, by, file } = await pair({});
    for (const _ of ['once', 'again']) await go(old, by, { 'sec-fetch-site': 'cross-site' });
    expect(text(file)).not.toContain('arra_superseded');
    expect((await go(old, by, {})).body).toMatchObject({ file_marked: true });
    expect(text(file)).toContain('arra_superseded');
  });
}

test('a mark is set a second time: the file gets it when the owner repeats it, and only then', async () => {
  const { old, by, file } = await pair(master), before = text(file), mark = DOORS['POST /api/supersede/document']!;
  expect((await mark(old, by, {})).body).toMatchObject({ success: true, file_marked: false });
  expect((await mark(old, by, {})).body).toMatchObject({ unchanged: true, file_marked: false });
  expect(text(file)).toBe(before);
  expect((await mark(old, by, master)).body).toMatchObject({ unchanged: true, file_marked: true });
  expect(text(file)).toContain(`arra_superseded_by: ${by}`);
});

test('a token of the default space itself is not the owner\'s: that space is everybody\'s', async () => {
  const { old, by, file } = await pair(master), before = text(file), token = ['everybody', 'in', 'here'].join('-');
  undo = setEnv({ ORACLE_TENANT_TOKENS: JSON.stringify({ default: token }) });
  expect((await DOORS['PUT /api/learn/:id']!(old, by, { 'x-oracle-tenant': 'default', 'x-oracle-tenant-token': token })).body).toMatchObject({ supersededBy: by, file_marked: false });
  expect(text(file)).toBe(before);
});
