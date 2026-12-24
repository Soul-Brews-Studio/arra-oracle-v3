// An id is one key for all spaces, and a private note may have the one that somebody types into the head of his own file later. His file is his all
// the same: he reads it, and his index run takes it, under an id of its own. The private note stays as it is. (An id with the form a file's name
// gives is refused to a private space, src/indexer/index-copy.ts idOfOthersFile.)
import { beforeEach, expect, test } from 'bun:test';
import { found, headersOf, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, own, plan, repoRoot, runWithTenant, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { refreshClosed } from '@/indexer/closed-notes.ts';
import { storeSqliteDocuments, readLearningDocuments } from '@/indexer/learn-doc-source.ts';
import { createHostDocuments } from '@/plugins/sdk/documents.ts';
import path from 'node:path';

const { sqlite } = dbMod, relic = headersOf('relic'), WORD = 'thistledown', host = createHostDocuments({ search: false, get: false, list: false, learn: true, supersede: false, index: false, put: false });
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });
const rowsOf = (space: string) => sqlite.query('SELECT * FROM oracle_documents WHERE tenant_id = ? ORDER BY id').all(space) as Array<{ id: string; source_file: string }>;
const TEXT: Record<string, string> = { 'in one piece': `# Idea\n\nthe ${WORD} idea, long enough to be known again\n`, 'with sections': `# Idea\n\n## One\n\nthe ${WORD} idea, long enough to be known again\n\n## Two\n\nand the ${WORD} rest of it\n` };

/** A private note with the id, and the file somebody writes by hand afterwards. */
const TAKEN: Record<string, (text: string) => Promise<{ id: string; file: string }>> = {
  'POST /api/learn, and `id:` in the head': async (text) => { await call('POST', '/api/learn', { pattern: 'a mole', id: 'idea-two' }, relic); return byHand('idea-two', text); },
  'POST /api/doc, and `id:` in the head': async (text) => { await call('POST', '/api/doc', { type: 'learning', content: 'a mole', id: 'idea-two' }, relic); return byHand('idea-two', text); },
  'host.documents.learn, and `id:` in the head': async (text) => { await runWithTenant('relic', () => host.learn!({ pattern: 'a mole', id: 'idea-two' })); return byHand('idea-two', text); },
  'both ids his file could have, taken before it was there': async (text) => {
    for (const id of ['idea-two', 'learning_2026-12-04_idea']) await call('POST', '/api/doc', { type: 'learning', content: 'a mole', id }, relic);
    return byHand('idea-two', text);
  },
  'oracle_learn, and its id as `id:` in the head': async (text) => byHand(await learnIn('relic', 'a mole in the garden'), text),
};
function byHand(id: string, text: string): { id: string; file: string } {
  const file = 'ψ/memory/learnings/2026-12-04_idea.md';
  write(file, `---\nid: ${id}\n---\n\n${text}`);
  return { id, file };
}

for (const [how, make] of Object.entries(TAKEN)) for (const [shape, text] of Object.entries(TEXT)) test(`${how}, ${shape}: his file is read, found and indexed, and the private note stays`, async () => {
  const { id, file } = await make(text), mine = rowsOf('relic');
  expect(mine.map((row) => row.id)).toContain(id);
  refreshClosed(sqlite, repoRoot);
  for (const who of ['default', undefined]) expect([who, await shownTo(who, file, [], WORD)]).toEqual([who, expect.arrayContaining(['oracle_read by path', 'GET /api/file'])]);
  let ids: string[] = [];
  for (const run of ['his next run', 'the one after it']) {
    await reindex();
    const rows = rowsOf('default');
    expect([run, rows.every((row) => row.source_file === file && row.id !== id), rows.length > 0]).toEqual([run, true, true]);
    if (ids.length) expect(rows.map((row) => row.id)).toEqual(ids);
    ids = rows.map((row) => row.id);
    for (const who of ['default', undefined]) expect([run, who, await shownTo(who, file, ids, WORD)]).toEqual([run, who, expect.arrayContaining(['oracle_read by path', 'GET /api/file', 'read by id', 'search', 'list'])]);
  }
  expect([rowsOf('relic'), sourceOf(id) === file, plan().left]).toEqual([mine, false, []]);
});

const PARTS = ['idea-two_1__chunk_0', 'idea-two_2', 'idea-two_3'];
for (const [also, more] of Object.entries({ '': [], ', and the one its file gives': ['learning_2026-12-04_idea'], ', and those its file gives': ['learning_2026-12-04_idea_1__chunk_0', 'learning_2026-12-04_idea_2'] })) test(`a private space has the ids that two sections of his page and a piece of a third one would get${also}: each is stored, under an id of its own`, async () => {
  const MARKS = ['pierone', 'piertwo', 'pierthree', 'pierfour'], text = (mark: string) => Array.from({ length: 40 }, (_, n) => `the ${n ? mark : `${mark}first`} words of line ${n}, long enough to be known again`).join('\n\n');
  for (const id of [...PARTS, ...more]) { seed({ id, sourceFile: `ψ/tenants/relic/memory/learnings/${id}.md`, createdBy: 'oracle_learn', content: 'a mole' }); own(id); } // some of these no door gives a private space now
  const mine = rowsOf('relic'), { file } = byHand('idea-two', `# Idea\n\n${MARKS.map((mark, i) => `## Part ${i + 1}\n\n${text(mark)}\n`).join('\n')}`);
  const lost = () => MARKS.flatMap((mark) => [mark, `${mark}first`]).filter((mark) => !found(mark, 'default').length), ids = () => rowsOf('default').map((row) => row.id);
  await reindex(); const first = ids(), ofTheirs = first.filter((id) => [...PARTS, ...more].some((one) => id === one || id.startsWith(`${one}__chunk_`)));
  expect([lost(), ofTheirs, first.length > 8, new Set(rowsOf('default').map((row) => row.source_file)).size, sourceOf(first[0]!)]).toEqual([[], [], true, 1, file]);
  await reindex(); expect([ids(), rowsOf('relic')]).toEqual([first, mine]);
});

test('one file read by itself, as a plugin asks for it, gets such an id too', async () => {
  const { id, file } = await TAKEN['POST /api/learn, and `id:` in the head']!(TEXT['with sections']!), mine = rowsOf('relic');
  const stored = storeSqliteDocuments(dbMod.db, readLearningDocuments(repoRoot, path.join(repoRoot, file)));
  expect([stored.length, stored.some((one) => one.startsWith(id)), rowsOf('default').map((row) => row.id)]).toEqual([2, false, [...stored].sort()]);
  refreshClosed(sqlite, repoRoot);
  expect(await shownTo('default', file, stored, WORD)).toEqual(expect.arrayContaining(['read by id', 'search', 'list']));
  expect(rowsOf('relic')).toEqual(mine);
});

test('a head with the id the server writes is a word of the server: such a file is held to be of the private note, closed until the line is out', async () => {
  const { id } = (await call('POST', '/api/learn', { pattern: 'a mole', id: 'idea-two' }, relic)).body, file = 'ψ/memory/learnings/2026-12-04_copy.md';
  write(file, `---\narra_id: ${id}\n---\n\n${TEXT['in one piece']}`);
  refreshClosed(sqlite, repoRoot);
  expect(await shownTo('default', file, [], WORD)).toEqual([]);
  await reindex();
  expect([rowsOf('default'), await shownTo('default', file, [], WORD)]).toEqual([[], []]);
  write(file, `---\ntitle: his\n---\n\n${TEXT['in one piece']}`); await reindex();
  expect(await shownTo('default', file, rowsOf('default').map((row) => row.id), WORD)).toEqual(expect.arrayContaining(['oracle_read by path', 'GET /api/file', 'read by id', 'search', 'list']));
});
