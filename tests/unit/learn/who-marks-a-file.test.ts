/**
 * A tool call and a plugin have no request to show a token with: the standing they run in says for whom (src/plugins/standing.ts). The mark of a note
 * goes into its file for the owner and for a call that showed the private space's own token; anybody else's counts in the database only.
 */
import { beforeEach, expect, test } from 'bun:test';
import { clear, dbMod, read } from '@tests/_support/move-notes-kit.ts';
import { toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';
import { emptyDatabase, headers, learn, privateList, run, type Space } from '@tests/_support/rebuild-kit.ts';
import { withCaller } from '@/mcp/caller.ts';
import { withTokenMark } from '@/middleware/private-token-mark.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { createHostDocuments, setHostDocumentsContext } from '@/plugins/sdk/documents.ts';
import { asOwner, askedBy } from '@/plugins/standing.ts';
import { updateLearning } from '@/routes/learn/crud.ts';
import { handleSupersede } from '@/tools/supersede.ts';

beforeEach(() => { clear(); emptyDatabase(); privateList('quokka'); });

const row = (id: string) => dbMod.sqlite.query('SELECT source_file AS file, superseded_by AS "by" FROM oracle_documents WHERE id = ?').get(id) as { file: string; by: string | null };
const DOORS: Record<string, (oldId: string, newId: string) => Promise<Record<string, unknown>>> = {
  oracle_supersede: async (oldId, newId) => toolJson(await handleSupersede(toolContext(), { oldId, newId, reason: 'said better' } as never)).out,
  'host.documents.supersede': async (oldId, newId) => {
    setHostDocumentsContext(async () => toolContext());
    try { return await createHostDocuments({ supersede: true } as never).supersede!(oldId, newId, 'said better') as Record<string, unknown>; } finally { setHostDocumentsContext(null); }
  },
};
type Work = <T>(run: () => T) => T;
const guest = { authInfo: { clientId: 'member:ann@acme.test', extra: { tenant: 'default', scope: 'write' } } } as never;
const CALLERS: Array<[who: string, space: Space, into: boolean, as: Work]> = [
  ['work that carries no standing', 'default', false, (run) => run()],
  ['a request without a token', 'default', false, (run) => askedBy(() => false, run)],
  ['a request without a token, in a named space', 'blue', false, (run) => askedBy(() => false, run)],
  ['a member over MCP', 'default', false, (run) => withCaller(guest, run)],
  ['the token of a private space, and the work is in another one', 'default', false, (run) => withTokenMark('quokka', new Headers(headers('quokka')), run)],
  ['MCP over stdio, the operator\'s own process', 'default', true, (run) => withCaller(undefined, run)],
  ['what the server starts itself', 'blue', true, asOwner],
  ['a call with the token of its private space', 'quokka', true, (run) => askedBy(() => false, () => withTokenMark('quokka', new Headers(headers('quokka')), run))],
];

for (const [door, go] of Object.entries(DOORS)) for (const [who, space, into, as] of CALLERS) test(`${door} for ${who}: the mark ${into ? 'goes into the file too' : 'stays in the database, and the answer says so'}`, async () => {
  const old = await learn(space, 'the old lamp'), by = await learn(space, 'the new lamp'), before = read(row(old).file);
  const answer = await runWithTenant(space, () => as(() => go(old, by)));
  expect([answer.success, row(old).by]).toEqual([true, by]);
  if (into) { expect(answer).toMatchObject({ file_marked: true }); expect(read(row(old).file)).toContain(`arra_superseded_by: ${by}`); return; }
  expect(answer).toMatchObject({ file_marked: false, file_note: expect.stringMatching(/in the database.*owner/) });
  expect(read(row(old).file)).toBe(before);
  await run(space === 'default' ? undefined : space); // nor does an index run write it, or take the mark off the row
  expect([read(row(old).file), row(old).by]).toEqual([before, by]);
});

test('a request a plugin makes inside a member\'s call is judged by the member, whatever token it carries', async () => {
  const old = await learn('default', 'the old lamp'), by = await learn('default', 'the new lamp'), before = read(row(old).file);
  const put = () => updateLearning(old, { supersededBy: by }, new Request('http://localhost/api/learn', { method: 'PUT', headers: headers('default') }));
  expect(withCaller(guest, put).body).toMatchObject({ file_marked: false });
  expect(read(row(old).file)).toBe(before);
  expect(put().body).toMatchObject({ file_marked: true });
});
