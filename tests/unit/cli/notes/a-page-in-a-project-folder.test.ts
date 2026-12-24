// Most pages of the owner lie in project folders, copies of vaults below <data>/all-vaults which the vault ingest reads, or below the ghq root. A page there is judged like
// the same page in the notes folder: the row may say `github.com/<owner>/<repo>/ψ/…`, or `ψ/…` with the project in a column of its own.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { call, READERS } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, move, read, repoRoot, root, runWithTenant, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';
import { asBefore, headersOf, learnIn, reindex } from '@tests/_support/space-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { firstText } from '@/indexer/note-words.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { handleSearch } from '@/tools/search.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), GHQ = process.env.GHQ_ROOT!, PROJECT = 'github.com/acme/app', DAY = 86_400_000, NAME = '2026-12-20_page.md';
const line = (i: number, what = 'harbour') => `Line ${i} of the ${what} page tells how the tide of day ${i} was, and the keeper wrote it down with care.`;
const lines = (from: number, to: number, what?: string) => Array.from({ length: to - from }, (_, i) => line(from + i, what));
const NOTE = lines(0, 20), OWN = lines(0, 5, 'garden');
const page = (...parts: Array<string[] | [heading: string, body: string[]]>) => `# A page\n\n${parts.map((part) => (Array.isArray(part[1]) ? `## ${part[0]}\n\n${part[1].join('\n')}` : (part as string[]).join('\n'))).join('\n\n')}\n`;

const runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const below = (dir: string) => path.join(dir, 'ψ/memory/learnings');
/** In these areas the project a row names is not the folder its page lies in: it is made from the path. */
const AREAS = { 'the inbox': 'ψ/inbox', 'the hand-offs': 'ψ/inbox/handoff', 'the inbox of an agent': 'ψ/inbox/omar', 'the notes on a repo': 'ψ/learn/acme/three', 'the folder of a crew': 'ψ/crew/omar/notes' };
const PLACES = {
  'the notes folder': { dir: below(repoRoot), row: `ψ/memory/learnings/${NAME}`, run: () => reindex() },
  'a project folder, the project in a column': { dir: below(path.join(ALL, PROJECT)), row: `ψ/memory/learnings/${NAME}`, run: () => runOn(path.join(ALL, PROJECT)) },
  'a project folder, the project in the path': { dir: below(path.join(ALL, PROJECT)), row: `${PROJECT}/ψ/memory/learnings/${NAME}`, run: () => runOn(ALL) },
  'a project below the ghq root': { dir: below(path.join(GHQ, PROJECT)), row: `${PROJECT}/ψ/memory/learnings/${NAME}`, run: () => runOn(GHQ) },
  ...Object.fromEntries(Object.entries(AREAS).map(([what, area]) => [`${what} of a project`, { dir: path.join(ALL, PROJECT, area), row: `${area}/${NAME}`, run: () => runOn(path.join(ALL, PROJECT)) }])),
} as const;
type Place = (typeof PLACES)[keyof typeof PLACES];
const put = (place: Place, text: string, days = 0) => { const file = path.join(place.dir, NAME), at = new Date(Date.now() - days * DAY); fs.mkdirSync(place.dir, { recursive: true }); fs.writeFileSync(file, text); fs.utimesSync(file, at, at); };
const rowsOf = (place: Place) => (sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = ?').all(place.row, 'default') as Array<{ id: string }>).map(({ id }) => id);
const left = () => { const { copies, unsure, quotes } = countPrivateLeft(sqlite, repoRoot); return { copies, unsure: unsure > 0, quotes: quotes > 0 }; };
/** The page is read, a run at the notes root follows, and the server counts: what is closed of it, whether the owner finds it, and what is counted. */
async function judged(place: Place): Promise<{ closed: 'all' | 'none' | 'some'; found: boolean; copies: number; unsure: boolean; quotes: boolean }> {
  await place.run();
  const made = rowsOf(place).length; // none of a page in the notes folder that has the whole note: the run there leaves it out
  await reindex(); refreshClosed(sqlite, repoRoot);
  const ids = rowsOf(place), shut = closedAmong(sqlite, ids).size;
  expect(ids.length).toBe(made); // no run takes a row of it out
  const { results } = toolJson(await runWithTenant('default', () => handleSearch(toolContext(), { query: 'keeper', mode: 'fts', limit: 50 } as never))).out as { results: Array<{ source_file: string }> };
  return { closed: ids.length && !shut ? 'none' : shut === ids.length ? 'all' : 'some', found: results.some((hit) => hit.source_file === place.row), ...left() };
}
const OPEN = { closed: 'none', found: true, copies: 0, unsure: false } as const, SHUT = { closed: 'all', found: false, copies: 0, unsure: true, quotes: false } as const;

let note = '';
beforeEach(async () => {
  clear(); for (const dir of [ALL, path.join(GHQ, 'github.com')]) fs.rmSync(dir, { recursive: true, force: true });
  write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n');
  note = asBefore(await learnIn('relic', NOTE.join('\n')));
});
afterAll(() => { for (const dir of [ALL, path.join(GHQ, 'github.com')]) fs.rmSync(dir, { recursive: true, force: true }); });

const PAGES: Record<string, { first: string; then: string; is: object }> = {
  'no word of the note': { first: page(OWN), then: page(['First', OWN]), is: { ...OPEN, quotes: false } },
  'one line of the note in a section of its own': { first: page(['Mine', OWN], ['Said there', [line(3)]]), then: page(['First', lines(5, 7, 'garden')], ['Mine', OWN], ['Said there', [line(3)]]), is: { ...OPEN, quotes: true } },
  '12 of its 20 lines among his own': { first: page([...OWN, ...lines(0, 12)]), then: page(['Mine', OWN], ['Said', lines(0, 7)], ['And', lines(7, 12)]), is: { ...OPEN, quotes: true } },
  '12 of its 20 lines in a section of their own': { first: page(['Mine', OWN], ['Said there', lines(0, 12)]), then: page(['Said', lines(0, 7)], ['Mine', OWN], ['And', lines(7, 12)]), is: { ...OPEN, quotes: true } },
  'all its words and no others': { first: `${NOTE.join('\n')}\n`, then: page(['One', lines(0, 9)], ['Two', lines(9, 20)]), is: SHUT },
};
for (const [where, place] of Object.entries(PLACES)) for (const [what, { first, then, is }] of Object.entries(PAGES)) for (const moved of [false, true])
  test(`a page of the owner in ${where} with ${what}${moved ? ', the note in its own folder' : ''}: ${is === SHUT ? 'closed, counted and kept' : 'open'}, also with other headings`, async () => {
    if (moved) move();
    put(place, first);
    expect(await judged(place)).toEqual(is as never);
    if (is === SHUT) { expect(rowsOf(place).length > 0).toBe(place !== HOME); return; } // of a page in a project they are stored, closed
    put(place, then);
    expect(await judged(place)).toEqual(is as never);
  });

for (const [where, place] of Object.entries(PLACES)) if (place !== PLACES['the notes folder']) test(`a page in ${where} is the file of the note without its head: closed, and its rows are stored`, async () => {
  put(place, read(sourceOf(note)!).replace(/^---\n[\s\S]*?\n---\n+/, ''));
  expect(await judged(place)).toEqual(SHUT);
  expect(rowsOf(place).length).toBeGreaterThan(0);
});

for (const [where, place] of Object.entries(PLACES)) test(`a page in ${where} from before the note, with all its words, read late: open`, async () => {
  put(place, `${NOTE.join('\n')}\n`, 9);
  expect(await judged(place)).toEqual({ ...OPEN, quotes: false });
  for (const door of ['oracle_read by path', 'GET /api/file']) if (place === PLACES['the notes folder']) expect(await READERS[door]!('default', place.row)).toContain('harbour page');
});

// Two pages may have one name, one in the notes folder and one in a project: what is said of a row is said of the file that has its words.
const [HOME, AWAY] = [PLACES['the notes folder'], PLACES['a project folder, the project in a column']];
const row = (text: string, id = 'learning_2026-12-20_page_0') => { seed({ id, sourceFile: HOME.row, createdBy: 'indexer', content: text, project: PROJECT }); sqlite.query('UPDATE oracle_documents SET indexed_at = ?1 WHERE id = ?2').run(Date.now(), id); refreshClosed(sqlite, repoRoot); return [...closedAmong(sqlite, [id])].length === 1 ? 'closed' : 'open'; };
for (const [older, newer] of [[HOME, AWAY], [AWAY, HOME]] as const) test(`an older page of the same name ${older === HOME ? 'in the notes folder' : 'in the project'} does not make the new one older than the note`, () => {
  put(older, page(OWN), 9); put(newer, `${NOTE.join('\n')}\n`);
  expect(row(NOTE.join('\n'))).toBe('closed');
});
for (const [has, is] of [[line(3), 'open'], [line(3, 'garden'), 'closed']] as const) test(`the page of a row is gone, and one of the same name in a project ${is === 'open' ? 'has' : 'does not have'} the line of the note: ${is}`, () => {
  put(AWAY, page(['Said there', [has]]));
  expect(row(line(3))).toBe(is);
});

for (const copied of ['the whole file', 'its words alone']) test(`a note whose row was made again after ${copied === 'the whole file' ? 'an old copy of its file' : 'somebody copied its words'}: the copy is not older for that`, async () => {
  dbMod.setSetting('private_handoffs_before', String(Date.now() - 3 * DAY)); // the spaces have folders of their own since then
  const id = await learnIn('relic', NOTE.join('\n')), file = sourceOf(id)!, copy = path.join(AWAY.dir, path.basename(file)), at = new Date(Date.now() - 9 * DAY);
  fs.mkdirSync(AWAY.dir, { recursive: true }); fs.copyFileSync(path.join(repoRoot, file), copy);
  if (copied === 'its words alone') fs.writeFileSync(copy, `${NOTE.join('\n')}\n`);
  fs.utimesSync(copy, at, at);
  seed({ id: 'learning_copied', sourceFile: `${PROJECT}/ψ/memory/learnings/${path.basename(file)}`, createdBy: 'indexer', content: NOTE.join('\n') });
  sqlite.query('UPDATE oracle_documents SET indexed_at = ?1 WHERE id = ?2').run(Date.now(), 'learning_copied'); refreshClosed(sqlite, repoRoot);
  expect([...closedAmong(sqlite, ['learning_copied'])]).toEqual(['learning_copied']);
});

test('of the first words of a note only a hash is left: a project page with them is closed whole, and its rows stay closed when the file has other words since', async () => {
  const words = firstText(sqlite, note)!, file = sourceOf(note)!;
  expect((await call('PATCH', `/api/doc/${note}`, { content: 'other words' }, headersOf('relic'))).status).toBe(200);
  fs.unlinkSync(path.join(repoRoot, file));
  const place = PLACES['a project folder, the project in the path'];
  put(place, `${words}\n`);
  const list = process.env.ORACLE_PRIVATE_SPACES;
  delete process.env.ORACLE_PRIVATE_SPACES; // an older build read it: this one leaves such a file out
  try { await place.run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; }
  expect(rowsOf(place).length).toBeGreaterThan(1);
  expect(await judged(place)).toMatchObject({ closed: 'all', found: false, unsure: true });
  seed({ id: 'one-row', sourceFile: `${PROJECT}/ψ/memory/learnings/2026-12-21_one.md`, createdBy: 'indexer', content: words });
  sqlite.query("UPDATE oracle_documents SET indexed_at = ? WHERE id = 'one-row'").run(Date.now());
  fs.writeFileSync(path.join(place.dir, '2026-12-21_one.md'), 'written anew\n'); refreshClosed(sqlite, repoRoot);
  expect([...closedAmong(sqlite, ['one-row'])]).toEqual(['one-row']);
});
