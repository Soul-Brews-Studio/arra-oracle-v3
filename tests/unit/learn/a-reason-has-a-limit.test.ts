/** Why a note was replaced is a sentence: it is shown beside the note, sent to listeners and written into the head of its file. Longer than that is refused by every door that takes one. */
import { beforeEach, expect, test } from 'bun:test';
import { clear, dbMod, read } from '@tests/_support/move-notes-kit.ts';
import { toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { emptyDatabase, learn } from '@tests/_support/rebuild-kit.ts';
import { createHostDocuments, setHostDocumentsContext } from '@/plugins/sdk/documents.ts';
import { handleSupersede } from '@/tools/supersede.ts';

beforeEach(() => { clear(); emptyDatabase(); });
const MOST = 2000, { sqlite } = dbMod;
const row = (id: string) => sqlite.query('SELECT source_file AS file, superseded_reason AS reason, superseded_at IS NOT NULL OR superseded_by IS NOT NULL AS marked FROM oracle_documents WHERE id = ?').get(id) as { file: string; reason: string | null; marked: number };
const logged = () => (sqlite.query('SELECT count(*) AS n FROM supersede_log').get() as { n: number }).n;
/** Each door, as `what it said` when it refused, else null. */
const DOORS: Record<string, (oldId: string, newId: string, reason: string) => Promise<string | null>> = {
  'POST /api/supersede/document': async (oldId, newId, reason) => { const { status, body } = await call('POST', '/api/supersede/document', { oldId, newId, reason }); return status === 400 ? body.error : status === 200 ? null : `status ${status}`; },
  'PUT /api/learn/:id': async (id, supersededBy, supersededReason) => { const { status, body } = await call('PUT', `/api/learn/${id}`, { supersededBy, supersededReason }); return status === 400 ? body.error : status === 200 ? null : `status ${status}`; },
  oracle_supersede: async (oldId, newId, reason) => { const { isError, out } = toolJson(await handleSupersede(toolContext(), { oldId, newId, reason } as never)); return isError ? out.error : null; },
  'host.documents.supersede': async (oldId, newId, reason) => {
    setHostDocumentsContext(async () => toolContext());
    try { await createHostDocuments({ supersede: true } as never).supersede!(oldId, newId, reason); return null; } catch (error) { return String(JSON.parse((error as Error).message).error); } finally { setHostDocumentsContext(null); }
  },
};

for (const [door, go] of Object.entries(DOORS)) test(`${door} takes a reason of ${MOST} characters, and refuses a longer one before anything is written`, async () => {
  const old = await learn('default', 'the old lamp'), by = await learn('default', 'the new lamp'), before = read(row(old).file), lines = logged();
  const said = await go(old, by, 'a'.repeat(MOST + 1));
  expect(said).toMatch(/reason.*2001 characters.*up to 2000/);
  expect([row(old).marked, row(old).reason, read(row(old).file), logged()]).toEqual([0, null, before, lines]);
  expect(await go(old, by, ` ${'a'.repeat(MOST)} `)).toBeNull(); // space around it is none of it
  expect(row(old).reason?.trim()).toBe('a'.repeat(MOST));
});

test('POST /api/supersede, which only logs, has the same limit', async () => {
  const lines = logged(), send = (length: number) => call('POST', '/api/supersede', { old_path: 'ψ/memory/learnings/x.md', reason: 'a'.repeat(length) });
  const { status, body } = await send(MOST + 1);
  expect([status, body.error]).toEqual([400, expect.stringMatching(/reason.*2001 characters.*up to 2000/)]);
  expect(logged()).toBe(lines);
  expect((await send(MOST)).status).toBe(201);
});
