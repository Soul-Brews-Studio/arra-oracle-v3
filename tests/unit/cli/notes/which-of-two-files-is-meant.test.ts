// A page in the folder of a project and a file among the server's notes may have one name, and a row says only the name. Each rule here has to know which of the two is meant: what is
// true of one of them says nothing about the other, neither whose it is, nor since when, nor whether it is closed.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { call, READERS } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, oldNote, own, plan, read, repoRoot, root, runWithTenant, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, found, headersOf, learnIn, oldRun, reindex } from '@tests/_support/space-notes-kit.ts';
import { giveBack } from '@/cli/notes/give-back.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { readLearningDocuments, storeSqliteDocuments } from '@/indexer/learn-doc-source.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { countPrivateNotes } from '@/server/private-notes-left.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), GHQ = process.env.GHQ_ROOT!, PROJECT = 'github.com/acme/app', DAY = 86_400_000, NAME = 'ψ/memory/learnings/2026-12-20_the-tide-at-the-pier.md';
const lines = (what: string, n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the ${what} page tells how the tide of ${what} day ${i} was, and the keeper of the ${what} wrote it down with care.`);
const NOTE = lines('harbour', 8), OWN = lines('garden', 6), page = (...parts: string[][]) => `# A page\n\n${parts.map((part, i) => `## Part ${i}\n\n${part.join('\n')}`).join('\n\n')}\n`;
const runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const SHAPES = {
  'the project in a column': { row: NAME, run: () => runOn(path.join(ALL, PROJECT)) },
  'the project in the path': { row: `${PROJECT}/${NAME}`, run: () => runOn(ALL) },
} as const;
type Shape = (typeof SHAPES)[keyof typeof SHAPES];
const put = (text: string, days = 0, file = path.join(ALL, PROJECT, NAME)) => { const at = new Date(Date.now() - days * DAY); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); fs.utimesSync(file, at, at); };
/** As an older build read it, which knew nothing of private spaces. */
const without = async (run: () => Promise<unknown>) => { const list = process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_PRIVATE_SPACES; try { await run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; } };
/** A private note as an older build left it: nothing in its file says whose it is. */
const learnNote = async () => { const id = asBefore(await learnIn('relic', NOTE.join('\n')), NAME); write(NAME, read(NAME).replace(/^arra_(?:space|private): .*\n/gm, '')); return id; };
const rows = ({ row }: Shape) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' AND created_by = 'indexer' ORDER BY id").all(row) as Array<{ id: string }>).map(({ id }) => id);
const state = (shape: Shape) => { const ids = rows(shape), shut = closedAmong(sqlite, ids).size; return !ids.length ? 'no rows' : shut === 0 ? 'open' : shut === ids.length ? 'closed' : 'some closed'; };
/** Who reads the file of this name among the server's notes, and finds the word in it. */
const readers = async (word: string, name = NAME) => (await Promise.all(['oracle_read by path', 'GET /api/file'].map(async (door) => ((await READERS[door]!(undefined, name)).includes(word) ? [door] : [])))).flat();

beforeEach(() => { clear(); for (const dir of [ALL, path.join(GHQ, 'github.com')]) fs.rmSync(dir, { recursive: true, force: true }); write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n'); });
afterAll(() => { for (const dir of [ALL, path.join(GHQ, 'github.com')]) fs.rmSync(dir, { recursive: true, force: true }); });

for (const [what, shape] of Object.entries(SHAPES)) {
  test(`the page was there before the note of its name, and its owner puts the words of the note in later, ${what}: open`, async () => {
    put(page(OWN), 9); await without(shape.run);
    await learnNote();
    put(page(OWN, NOTE));
    for (const next of [shape.run, countPrivateNotes, () => reindex(), shape.run]) { await next(); expect(state(shape)).toBe('open'); }
  });

  test(`the page was there before the note, and of the first words of the note only a hash is left, ${what}: open`, async () => {
    put(page(OWN), 9); await without(shape.run);
    const note = await learnNote();
    expect((await call('PATCH', `/api/doc/${note}`, { content: 'the keeper said other words' }, headersOf('relic'))).status).toBe(200); fs.unlinkSync(path.join(repoRoot, NAME));
    for (const next of [countPrivateNotes, shape.run, countPrivateNotes]) { await next(); expect(state(shape)).toBe('open'); }
    put(page(OWN, lines('orchard', 5), lines('meadow', 5))); // rows that are younger than the note
    for (const next of [shape.run, countPrivateNotes]) { await next(); expect([rows(shape).length > 1, state(shape)]).toEqual([true, 'open']); }
  });

  test(`an index had the page long before the note, ${what}: the file of the note is the note's all the same, and is moved`, async () => {
    put(page(OWN), 9); await without(shape.run);
    sqlite.query('UPDATE oracle_documents SET indexed_at = ?, created_at = ?').run(Date.now() - 9 * DAY, Date.now() - 9 * DAY);
    await learnNote();
    expect([plan().files.map(({ from }) => from), plan().left]).toEqual([[NAME], []]);
  });

  test(`a page has all words of an old note whose id is made of that name, ${what}: its rows are stored, closed, so that its owner finds it in the count`, async () => {
    oldNote('learning_2026-12-20_the-tide-at-the-pier', `# A page\n\n${NOTE.join('\n')}\n`); put(`# A page\n\n${NOTE.join('\n')}\n`);
    for (const next of [shape.run, countPrivateNotes, shape.run]) { await next(); expect(state(shape)).toBe('closed'); }
  });

  test(`the file among the notes is a private note word for word, under a name of its own, and the page of that name says other things, ${what}: only the first is closed`, async () => {
    asBefore(await learnIn('relic', NOTE.join('\n'))); put(page(OWN, lines('orchard', 6))); await without(shape.run);
    write(NAME, `${NOTE.join('\n')}\n`);
    for (const next of [countPrivateNotes, shape.run, countPrivateNotes]) { await next(); expect([state(shape), await readers('harbour')]).toEqual(['open', []]); }
  });

  test(`a private tool's row points at a file among the notes, and the default space had the page of that name before, ${what}: nobody else reads the file, and no run takes it`, async () => {
    put(page(OWN), 9); await without(shape.run);
    seed({ id: 'my-guide', sourceFile: NAME, createdBy: 'plugin:x', content: 'a private remark on the pier\n' }); own('my-guide');
    write(NAME, 'the keeper wrote it anew, by the light of a lantern\n');
    for (const next of [() => refreshClosed(sqlite, repoRoot), shape.run, () => reindex(), countPrivateNotes]) { await next(); expect([state(shape), await readers('lantern'), found('lantern', 'default')]).toEqual(['open', [], []]); }
  });
}

test('a page of a project below the ghq root has a whole private note: it is not read by its path either', async () => {
  const file = path.join(GHQ, PROJECT, NAME), ask = async (route: string) => JSON.stringify((await call('GET', route)).body);
  asBefore(await learnIn('relic', NOTE.join('\n'))); put(page(OWN), 0, file);
  const doors = [`/api/file?path=${NAME}&project=${PROJECT}`, `/api/file?path=${PROJECT}/${NAME}&project=${PROJECT}`];
  await runOn(GHQ);
  for (const door of doors) expect(await ask(door)).toContain('garden');
  put(page(OWN, NOTE), 0, file); await runOn(GHQ);
  for (const next of [() => undefined, countPrivateNotes]) { await next(); for (const door of doors) expect([door, (await ask(door)).includes('garden')]).toEqual([door, false]); }
});

for (const [id, learn] of Object.entries({ 'made of the name': async () => { oldNote('learning_2026-12-20_the-tide-at-the-pier', NOTE.join('\n')); }, 'of its own': learnNote })) test(`a scan of the project finds the page, though a private note with an id ${id} has the same name`, async () => {
  await learn(); put(page(OWN));
  const { body } = await call('POST', '/api/indexer/scan', { sourcePath: path.join(ALL, PROJECT) });
  expect((body.files as Array<{ path: string }>).map((file) => path.basename(file.path))).toEqual([path.basename(NAME)]);
});

test('the default space learned a note for the project, somebody edited its file, and a private index read it: its row is one of that file, and its owner gives both back', async () => {
  const id = await learnIn('default', NOTE.join('\n')), file = sourceOf(id)!;
  sqlite.query('UPDATE oracle_documents SET project = ? WHERE id = ?').run(PROJECT, id);
  await oldRun('relic');
  put(read(file), 0, path.join(ALL, PROJECT, file)); // a copy of the file as it was, with the words of the row
  write(file, 'the keeper wrote it anew, by the light of a lantern\n');
  refreshClosed(sqlite, repoRoot);
  expect([closedAmong(sqlite, [id]).size, await readers('lantern', file)]).toEqual([1, []]);
  giveBack(sqlite, { root: repoRoot, file, by: 'ann', apply: true });
  expect([closedAmong(sqlite, [id]).size, await readers('lantern', file)]).toEqual([0, ['oracle_read by path', 'GET /api/file']]);
});

test("a file with the head and the name of the note lies in another folder of the notes, with other words: a plugin that reads this one file before the next count stores nothing", async () => {
  await learnNote(); await countPrivateNotes(); // the list is there before the file
  const file = `ψ/memory/learnings/app/${path.basename(NAME)}`, head = read(NAME).slice(0, read(NAME).indexOf('\n---\n', 4) + 5);
  write(file, `${head}\n${page(OWN)}`);
  expect(head).toContain('arra_id: ');
  expect(storeSqliteDocuments(dbMod.db, readLearningDocuments(repoRoot, path.join(repoRoot, file)))).toEqual([]);
  expect(found('garden', 'default')).toEqual([]);
});
