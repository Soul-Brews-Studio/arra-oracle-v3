// A private note of today may have the very words of somebody's file: they close nothing, take no vector and take out no row (src/indexer/note-words.ts).
// Asked of each rule that compares words, with the words equal to the letter: the same note from before the update shows that the rule is asked at all.
// And of an old note a caller gave other words: its first ones speak for later copies only, never for what was there before the note.
import { Database } from 'bun:sqlite';
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { headersOf } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, own, plan, repoRoot, seed, write } from '@tests/_support/move-notes-kit.ts';
import { strayCopies } from '@/cli/notes/strays.ts';
import { tracesNaming } from '@/cli/notes/traces.ts';
import { judgeFor } from '@/cli/notes/vector-clean.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { firstText } from '@/indexer/note-words.ts';
import { filesOfOtherSpaces } from '@/indexer/other-space-notes.ts';

const { sqlite } = dbMod, DAY = 86_400_000, WORD = 'thistledown', TEXT = `# List\n\nthe ${WORD} list, a line that is long enough to be known again by its words\n`;
const FILE = 'ψ/memory/learnings/2026-12-04_list.md', HERS = 'learning_2026-12-04_hers', OWN = 'ψ/tenants/relic/memory/learnings/2026-12-04_hers.md';
const at = (file: string) => path.join(repoRoot, file), ask = () => ({ root: repoRoot, traces: tracesNaming(sqlite), give: [], doubt: new Set<string>() });
/** A note of the private space with these words, stored so many days ago: the spaces have folders of their own since three days. */
function hers(days: number, { id = HERS, file = OWN, onDisk = true, text = TEXT } = {}): void {
  seed({ id, sourceFile: file, createdBy: 'oracle_learn', content: text, file: onDisk }); own(id, 'relic');
  sqlite.query('UPDATE oracle_documents SET created_at = ?1, updated_at = ?1, indexed_at = ?1 WHERE id = ?2').run(Date.now() - days * DAY, id);
}
/** A row of the default space. */
function his(id: string, file: string, by: string, days = 0, text = TEXT): void {
  seed({ id, sourceFile: file, createdBy: by, content: text });
  sqlite.query('UPDATE oracle_documents SET created_at = ?1, updated_at = ?1, indexed_at = ?1 WHERE id = ?2').run(Date.now() - days * DAY, id);
}
const otherWords = async (id = HERS) => expect((await call('PATCH', `/api/doc/${id}`, { content: 'other words' }, headersOf('relic'))).status).toBe(200);
beforeEach(() => {
  clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic';
  dbMod.setSetting('private_handoffs_before', String(Date.now() - 3 * DAY));
});

for (const [when, days, takes] of [['of today', 0, false], ['from before', 5, true]] as const) {
  test(`a note ${when}, and a file no row names: ${takes ? 'closed' : 'open, and the move leaves it alone'}`, async () => {
    write(FILE, TEXT); hers(days);
    refreshClosed(sqlite, repoRoot);
    for (const who of ['default', undefined]) expect([who, await shownTo(who, FILE, [], WORD)]).toEqual([who, takes ? [] : expect.arrayContaining(['oracle_read by path', 'GET /api/file'])]);
    const { left, files } = plan();
    expect([...left, ...files.map(({ from }) => from)].includes(FILE)).toBe(takes);
  });
  test(`a note ${when}, and a vector without a row: ${takes ? 'taken out of the store' : 'it stays'}`, () => {
    hers(days);
    expect(judgeFor(sqlite, repoRoot)([{ id: 'page-of-his', text: TEXT }, { id: 'another', text: 'a page of his own, about something else, long enough to be one' }])).toEqual(takes ? ['page-of-his'] : []);
  });
  test(`a note ${when} whose row names the default space's own file: ${takes ? 'whose, nobody can say' : 'his'}`, () => {
    his('learning_2026-12-04_list', FILE, 'oracle_learn', 6); write(FILE, TEXT);
    hers(days, { id: 'taken-in-1', file: FILE, onDisk: false });
    const theirs = () => [...filesOfOtherSpaces(sqlite, [{ id: FILE, source_file: FILE }], 'default')];
    expect(theirs()).toEqual(takes ? [FILE] : []);
    fs.unlinkSync(at(FILE)); // and no file is there to ask
    expect(theirs()).toEqual(takes ? [FILE] : []);
  });
}

test('an old note with other words now, and its file is gone: a copy made later is known by the first ones, a row or a file from before the note is not', async () => {
  his('before-1', 'mine/attic/list.md', 'mine', 9); // in his index before her note was there
  write(FILE, TEXT); fs.utimesSync(at(FILE), new Date(Date.now() - 9 * DAY), new Date(Date.now() - 9 * DAY)); // his file is older than her note; a run read it late
  hers(5); await otherWords(); fs.unlinkSync(at(OWN));
  his('late-1', FILE, 'indexer'); his('copy-1', 'mine/attic/second.md', 'mine');
  refreshClosed(sqlite, repoRoot);
  expect([...closedAmong(sqlite, ['before-1', 'late-1', 'copy-1'])]).toEqual(['copy-1']);
});

test('a copy that one note proves stays certain when the first words of another note say the same: the move takes it out', async () => {
  hers(5); hers(5, { id: 'learning_2026-12-04_twin', file: 'ψ/tenants/relic/memory/learnings/2026-12-04_twin.md' });
  await otherWords('learning_2026-12-04_twin'); fs.unlinkSync(at('ψ/tenants/relic/memory/learnings/2026-12-04_twin.md'));
  his('copy-1', 'mine/attic/second.md', 'mine');
  const { sure, unsure } = strayCopies(sqlite, ask());
  expect([sure.map(({ row }) => row.id), unsure]).toEqual([['copy-1'], []]);
});

// Why a note was replaced is written into the head of its file as the caller put it (src/learn/mark-file.ts).
for (const [where, takes] of [['the head', false], ['the text', true]] as const) test(`an old note with somebody's words in ${where} of its file: ${takes ? 'they are its own' : 'his file stays open, his row and his vector stay'}`, async () => {
  const page = `# List\n\n${Array.from({ length: 30 }, (_, i) => `Line ${i} of the ${WORD} list is long enough to be known again by its words.`).join('\n')}\n`;
  hers(5, { text: '# Newt\n\nthe newt sleeps\n' });
  write(OWN, `---\narra_superseded_by: later\narra_superseded_at: 2026-12-05T10:00:00.000Z\narra_superseded_reason: ${JSON.stringify(takes ? 'none' : page)}\n---\n\n${takes ? page : '# Newt\n\nthe newt sleeps\n'}`);
  write(FILE, page); his('page-1', 'mine/attic/list.md', 'mine', 0, page);
  refreshClosed(sqlite, repoRoot);
  expect(await shownTo('default', FILE, [], WORD)).toEqual(takes ? [] : expect.arrayContaining(['oracle_read by path', 'GET /api/file', 'search', 'list']));
  expect(strayCopies(sqlite, ask()).sure.map(({ row }) => row.id)).toEqual(takes ? ['page-1'] : []);
  expect(judgeFor(sqlite, repoRoot)([{ id: 'page-of-his', text: page }])).toEqual(takes ? ['page-of-his'] : []);
});

test('a database without a settings table has the words its rows have', () => {
  const db = new Database(':memory:');
  db.exec("CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY, content TEXT); CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts); INSERT INTO oracle_fts VALUES ('a', 'some words', '')");
  expect([firstText(db, 'a'), firstText(db, 'b')]).toEqual(['some words', null]);
  db.close();
});
