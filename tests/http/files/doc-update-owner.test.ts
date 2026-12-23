// PATCH /api/doc/:id replaces the search text of a note: the owner, or a named space with its own credential for its own notes. Judged by the stored text.
import { afterEach, beforeAll, expect, test } from 'bun:test';
import { setEnv } from '@tests/_support/env-undo.ts';
import { acme, admin, appHere, beforeTheServer, master, OPEN_LOCAL, OTHERS, relic, rows, sow } from '@tests/_support/file-owner-kit.ts';

let ask: Awaited<ReturnType<typeof appHere>>;
let undo = () => {};
beforeAll(async () => {
  await beforeTheServer((sqlite) => sow(sqlite, [
    { id: 'zz-note', file: 'ψ/memory/learnings/zz.md', by: 'indexer' }, { id: 'zz-acme', file: 'ψ/memory/learnings/a.md', by: null, space: 'acme' }, { id: 'zz-relic', file: 'ψ/memory/learnings/r.md', by: null, space: 'relic' }]));
  ask = await appHere();
});
afterEach(() => { undo(); undo = () => {}; });
const stored = () => JSON.stringify(rows('SELECT d.id, d.concepts, f.content FROM oracle_documents d JOIN oracle_fts f ON f.id = d.id ORDER BY d.id'));
const patch = (id: string, headers: Record<string, string>, content = 'zz replaced') => ask('PATCH', `doc/${id}`, headers, { content, concepts: ['zz'] });
const { 'x-requested-with': _mark, ...asLink } = admin as Record<string, string>;

for (const [who, headers] of Object.entries({ ...OTHERS, "the admin's login as a link": asLink, "another space's token on a note of the default space": relic })) test(`${who}: no note changes`, async () => {
  const before = stored();
  for (const id of ['zz-note', ...(headers === relic ? [] : ['zz-relic']), ...(headers === acme ? [] : ['zz-acme'])]) expect([id, (await patch(id, headers)).status >= 400]).toEqual([id, true]);
  expect(stored()).toBe(before);
});

for (const [who, headers, id] of [['the master token', master, 'zz-note'], ["an admin's login from Studio's page", admin, 'zz-note'], ['a named space with its token, its own note', acme, 'zz-acme']] as const) test(`${who}: the text is replaced`, async () => {
  expect((await patch(id, headers, `zz by ${who}`)).status).toBe(200);
  expect(stored()).toContain(`zz by ${who}`);
});

test('the refusal says what to set, and that a server has no master token where it has none', async () => {
  const { status, text } = await patch('zz-note', {});
  expect([status, text.includes('ORACLE_MCP_HTTP_TOKEN'), text.includes('no master token yet')]).toEqual([401, true, false]);
  undo = setEnv({ ...OPEN_LOCAL, ORACLE_PRIVATE_SPACES: 'relic' });
  expect((await patch('zz-note', {})).text).toContain('no master token yet: set ORACLE_MCP_HTTP_TOKEN');
});

test('an open local server: the person at the machine replaces it, a page of another site does not', async () => {
  undo = setEnv(OPEN_LOCAL);
  expect((await patch('zz-note', {}, 'zz at the machine')).status).toBe(200);
  expect(stored()).toContain('zz at the machine');
  expect((await patch('zz-note', { 'sec-fetch-site': 'cross-site' }, 'zz from afar')).status).toBe(403);
  expect(stored()).not.toContain('zz from afar');
});
