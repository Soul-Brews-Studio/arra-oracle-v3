// The default space is open to every caller on the machine: he may give a row an index run made other words, another name, another project (PUT /api/learn/:id). A row that is
// closed answers 404 to him, so what he can change was open. Whatever he writes into it is his, like a note he posts: it closes the page of the owner to nobody, and the owner
// can put it right. When a run stores the row anew, it is the file's again, and judged like any other.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { asBefore, learnIn, oldRun, reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, count as counted, dbMod, longText, plan, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { withPrivateWords } from '@/indexer/leave-out.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { upsertFts } from '@/learn/store-note.ts';
import { updateLearning } from '@/routes/learn/crud.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/one', PAGE = 'ψ/memory/learnings/2026-12-03_hill.md', NOTE = longText('ferrymark');
const HILL = '# Hill\n\nthe hillmark stands over the valley, and its path is steep in the rain\nthe old wall beside it keeps the wind from the sheep\n';
beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper'; });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

const PLACES = {
  'the folder of a project': { put: (text: string) => { const at = path.join(ALL, PROJECT, PAGE); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text); }, run: () => runWithTenant(undefined, () => runOracleReindex({ repoRoot: path.join(ALL, PROJECT), append: true, backup: false })) },
  'the notes folder': { put: (text: string) => { write(PAGE, text); }, run: () => reindex() },
};
const nameOf = (note: string) => (sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(note) as { f: string }).f;
/** What nobody writes into it: `note` is an old private one. */
const WRITES: Record<string, (note: string) => Record<string, unknown>> = {
  'the words of a private note': () => ({ pattern: NOTE }),
  'the name of its file, in a folder below': (note) => ({ sourceFile: nameOf(note).replace('learnings/', 'learnings/below/') }),
  'its words, a name of no file and no project': () => ({ pattern: NOTE, sourceFile: 'ψ/memory/learnings/none.md', project: null }),
  'its words and another project': () => ({ pattern: NOTE, project: 'github.com/acme/two' }),
};
const kept = () => (sqlite.query("SELECT count(*) AS n FROM settings WHERE key LIKE 'private_changed_row:%'").get() as { n: number }).n;
for (const [where, { put, run }] of Object.entries(PLACES)) for (const [what, of] of Object.entries(WRITES)) test(`a page in ${where}: nobody gives its row ${what}, and it stays open, also after a run; its owner puts it right`, async () => {
  const note = asBefore(await learnIn('relic', NOTE)); put(HILL); for (const name of ['a', 'b', 'c']) write(`ψ/memory/learnings/2026-12-02_${name}.md`, `# ${name}\n\none more page of the owner, number ${name}\n`); await run(); await reindex(); refreshClosed(sqlite, repoRoot);
  const { id } = sqlite.query("SELECT id FROM oracle_documents WHERE created_by = 'indexer' AND source_file = ?").get(PAGE) as { id: string }, url = `/api/learn/${encodeURIComponent(id)}`;
  const now = () => { refreshClosed(sqlite, repoRoot); return [closedAmong(sqlite, [id]).size, counted('relic').copies]; };
  expect([now(), (await call('PUT', url, of(note))).status, now()]).toEqual([[0, 0], 200, [0, 0]]);
  await run(); await run(); // the first takes a row out whose name has no file, the second stores the page again
  expect(now()).toEqual([0, 0]);
  expect([(await call('PUT', url, { pattern: HILL, sourceFile: PAGE, project: where === 'the notes folder' ? null : PROJECT })).status, now()]).toEqual([200, [0, 0]]);
});

test('a run that stores the row anew makes it the file\'s again: with the words of a private note in the page it is closed; and what was kept goes with the row', async () => {
  asBefore(await learnIn('relic', NOTE)); const { put, run } = PLACES['the folder of a project']; put(HILL); await run(); refreshClosed(sqlite, repoRoot);
  const { id } = sqlite.query("SELECT id FROM oracle_documents WHERE created_by = 'indexer'").get() as { id: string }, url = `/api/learn/${encodeURIComponent(id)}`;
  expect([(await call('PUT', url, { pattern: 'other words of whoever asks' })).status, kept(), closedAmong(sqlite, [id]).size]).toEqual([200, 1, 0]);
  put(`# Hill\n\n${NOTE}\n`); await run(); refreshClosed(sqlite, repoRoot);
  const ids = (sqlite.query("SELECT id FROM oracle_documents WHERE created_by = 'indexer' AND superseded_by IS NULL").all() as Array<{ id: string }>).map((row) => row.id);
  expect([ids.length > 0, closedAmong(sqlite, ids).size, await shownTo(undefined, `${PROJECT}/${PAGE}`, ids, 'ferrymark')]).toEqual([true, ids.length, []]);
  removeDocuments(dbMod as never, [id]);
  expect(kept()).toBe(0);
});

for (const [where, { put, run }] of Object.entries(PLACES)) test(`a page in ${where}: a caller gives its row another name, somebody learns the words of a private note under that name and brings his row away: the row of the page is no copy of that file, and no run takes it out`, async () => {
  asBefore(await learnIn('relic', NOTE)); put(HILL); await run(); refreshClosed(sqlite, repoRoot);
  const { id } = sqlite.query("SELECT id FROM oracle_documents WHERE created_by = 'indexer'").get() as { id: string }, url = (of: string) => `/api/learn/${encodeURIComponent(of)}`, X = 'ψ/memory/learnings/2026-12-04_x.md';
  expect((await call('PUT', url(id), { sourceFile: X, project: null })).status).toBe(200);
  const { status, body } = await call('POST', '/api/learn', { sourceFile: X, pattern: NOTE });
  expect([status, (await call('PUT', url(String(body.id)), { sourceFile: 'ψ/memory/learnings/2026-12-05_y.md' })).status]).toEqual([200, 200]);
  for (const act of [async () => {}, reindex, reindex]) {
    await act(); refreshClosed(sqlite, repoRoot);
    expect([sqlite.query('SELECT source_file AS f FROM oracle_documents WHERE id = ?').get(id) as unknown, closedAmong(sqlite, [id]).size, closedFiles(sqlite, [X], 'default').size]).toEqual([{ f: X }, 0, 1]);
  }
  expect((await call('PUT', url(id), { pattern: HILL, sourceFile: PAGE, project: where === 'the notes folder' ? null : PROJECT })).status).toBe(200);
});

test('a caller gives the row of a page the name of a private note\'s file, in a folder below, and deletes it: without words the name says no more than with them, and its owner brings it back', async () => {
  const note = asBefore(await learnIn('relic', NOTE)); const { put, run } = PLACES['the folder of a project']; put(HILL); await run(); refreshClosed(sqlite, repoRoot);
  const { id } = sqlite.query("SELECT id FROM oracle_documents WHERE created_by = 'indexer'").get() as { id: string }, url = `/api/learn/${encodeURIComponent(id)}`;
  expect([(await call('PUT', url, { sourceFile: nameOf(note).replace('learnings/', 'learnings/below/') })).status, (await call('DELETE', url)).status]).toEqual([200, 200]);
  refreshClosed(sqlite, repoRoot);
  expect([closedAmong(sqlite, [id]).size, (await call('PUT', url, { pattern: HILL, sourceFile: PAGE, project: PROJECT })).status]).toEqual([0, 200]);
});

const NAMED: Record<string, () => Promise<unknown>> = {
  'a private space stored': async () => asBefore(await learnIn('relic', NOTE), PAGE),
  'an index run read for a private space before any other': async () => { write(PAGE, `# Lamp\n\n${NOTE}\n`); await oldRun('relic'); },
};
const GIVES: Record<string, Record<string, unknown>> = { 'the words of that file': { pattern: NOTE, concepts: [] }, 'other words': { pattern: 'other words of whoever asks' }, 'another project': { project: 'github.com/acme/else' }, 'no project': { project: null } };
for (const [what, make] of Object.entries(NAMED)) for (const [gives, body] of Object.entries(GIVES)) test(`a page in the folder of a project has the name of a file ${what}: nobody gives its row ${gives}, and it stays open`, async () => {
  await make(); const { put, run } = PLACES['the folder of a project']; put(HILL); await run(); refreshClosed(sqlite, repoRoot);
  const { id } = sqlite.query("SELECT id FROM oracle_documents WHERE created_by = 'indexer' AND tenant_id = 'default'").get() as { id: string }, open = () => { refreshClosed(sqlite, repoRoot); return closedAmong(sqlite, [id]).size; };
  expect([open(), (await call('PUT', `/api/learn/${encodeURIComponent(id)}`, body)).status, open(), plan().unproved]).toEqual([0, 200, 0, []]);
});

test('what is kept speaks for the row as the caller left it: whoever else writes the words of a private note into it closes it, and a run that is about to does so before it stores them', async () => {
  asBefore(await learnIn('relic', NOTE)); const { put, run } = PLACES['the folder of a project'], at = path.join(ALL, PROJECT, PAGE); put(HILL); await run(); refreshClosed(sqlite, repoRoot);
  const { id } = sqlite.query("SELECT id FROM oracle_documents WHERE created_by = 'indexer'").get() as { id: string };
  expect([(await call('PUT', `/api/learn/${encodeURIComponent(id)}`, { pattern: 'other words of whoever asks' })).status, kept(), closedAmong(sqlite, [id]).size]).toEqual([200, 1, 0]);
  put(`# Hill\n\n${NOTE}\n`);
  expect(withPrivateWords(sqlite, [{ id, source_file: PAGE, project: PROJECT, content: NOTE } as never], 'default', () => at).shut).toEqual([id]);
  upsertFts(id, NOTE, []); refreshClosed(sqlite, repoRoot);
  expect([kept(), closedAmong(sqlite, [id]).size]).toEqual([1, 1]);
});

test('other concepts are no other words: nothing is kept', async () => {
  asBefore(await learnIn('relic', NOTE)); const { put, run } = PLACES['the notes folder']; put(HILL); await run();
  const { id } = sqlite.query("SELECT id FROM oracle_documents WHERE created_by = 'indexer' AND source_file = ?").get(PAGE) as { id: string };
  expect([(await call('PUT', `/api/learn/${encodeURIComponent(id)}`, { concepts: ['hill', 'wall'] })).status, kept()]).toEqual([200, 0]);
});

test('it holds for the spaces that were private then: a run made a copy of a note of a space that is private only since, a caller gave the copy another name, and it is closed all the same', async () => {
  process.env.ORACLE_PRIVATE_SPACES = 'relic';
  const note = asBefore(await learnIn('vesper', NOTE)); write('ψ/memory/learnings/2026-12-02_copy.md', `# Copy\n\n${NOTE}\n`); await reindex(); refreshClosed(sqlite, repoRoot);
  const ids = () => (sqlite.query("SELECT id FROM oracle_documents WHERE COALESCE(tenant_id, 'default') = 'default' AND source_file LIKE '%copy%'").all() as Array<{ id: string }>).map((row) => row.id), [id] = ids();
  expect([(await call('PUT', `/api/learn/${encodeURIComponent(id!)}`, { sourceFile: 'ψ/memory/learnings/below/2026-12-02_copy-of-mine.md' })).status, kept(), closedAmong(sqlite, ids()).size]).toEqual([200, 1, 0]);
  process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper'; refreshClosed(sqlite, repoRoot);
  expect([ids().length > 0, closedAmong(sqlite, ids()).size === ids().length, await shownTo(undefined, 'ψ/memory/learnings/2026-12-02_copy.md', [...ids(), note], 'ferrymark')]).toEqual([true, true, []]);
});

test('a private note keeps the hash of its first words, and nothing else', async () => {
  const id = asBefore(await learnIn('relic', NOTE));
  runWithTenant('relic', () => updateLearning(id, { pattern: 'other words' } as never));
  expect(kept()).toBe(0);
});
