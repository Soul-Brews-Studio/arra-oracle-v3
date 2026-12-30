// A folder or a project of a private space is its ground: a row that names a file there is closed to everybody else, whatever it says. So no caller of another space gives a row
// such a name or such a project: he would close a page of the owner with one request, and nothing opens it again, for a closed row answers its owner no more.
import { beforeEach, expect, test } from 'bun:test';
import { reindex } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, longText, repoRoot, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';

const { sqlite } = dbMod, PAGE = 'ψ/memory/learnings/2026-12-03_hill.md', TEXT = `---\ntitle: Hill\ntags: [hill]\n---\n\n# Hill\n\n${longText('hillmark')}\n`;
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });
const page = async () => { write(PAGE, TEXT); await reindex(); return (sqlite.query("SELECT id FROM oracle_documents WHERE created_by = 'indexer' AND source_file = ? ORDER BY id").get(PAGE) as { id: string }).id; };
const closed = (id: string) => { refreshClosed(sqlite, repoRoot); return closedAmong(sqlite, [id]).size; };
const put = async (id: string, body: unknown) => (await call('PUT', `/api/learn/${encodeURIComponent(id)}`, body)).status;

const GIVEN: Record<string, Record<string, unknown>> = {
  'a name in a project of that space': { sourceFile: 'ψ/memory/learnings/github.com/acme/relic/x.md' }, 'the same with other letters': { sourceFile: 'ψ/memory/learnings/GitHub.com/acme/Relic/x.md' },
  'a name in its folder': { sourceFile: 'ψ/tenants/relic/memory/learnings/x.md' }, 'a project of that space': { project: 'github.com/acme/relic' }, 'a project of an owner of that name': { project: 'github.com/relic/quay' }, 'its name as a project': { project: 'relic' },
};
for (const [what, body] of Object.entries(GIVEN)) test(`nobody gives a page of the owner ${what}: refused, and the page stays open`, async () => {
  const id = await page();
  expect([closed(id), await put(id, body), closed(id)]).toEqual([0, 400, 0]);
  await reindex();
  expect([closed(id), await put(id, { pattern: 'the owner corrects it' })]).toEqual([0, 200]);
});

test('a new note gets no such name either: whoever wrote it could not read it again', async () => {
  for (const [route, body] of [['/api/learn', { pattern: 'a note', sourceFile: 'ψ/memory/learnings/github.com/acme/relic/y.md' }], ['/api/doc', { id: 'one', type: 'learning', content: 'a note', source_file: 'ψ/memory/learnings/github.com/acme/relic/z.md' }]] as const) {
    expect((await call('POST', route, body)).status).toBe(400);
  }
});

test('other names and projects are given as before, and so is what the row has already', async () => {
  const id = await page();
  expect([await put(id, { sourceFile: 'ψ/memory/learnings/github.com/acme/quay/x.md', project: 'github.com/acme/quay' }), closed(id)]).toEqual([200, 0]);
  sqlite.query("UPDATE oracle_documents SET project = 'github.com/acme/relic' WHERE id = ?").run(id); // from an older build
  process.env.ORACLE_PRIVATE_SPACES = '';
  expect(await put(id, { sourceFile: 'ψ/memory/learnings/github.com/acme/relic/x.md', project: 'github.com/relic/quay' })).toBe(200); // no space is private
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
});
