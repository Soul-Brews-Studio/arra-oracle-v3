// The other side of a-row-under-another-name.test.ts. A copy of an old private note is closed, row and file. A caller without a token puts a row of his own under its name, in every way he has:
// that row says nothing of the copy, which stays closed, also when its file was edited since or is gone.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { learnBefore, reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { runOracleReindex } from '@/indexer/runner.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/one', LEARNINGS = 'ψ/memory/learnings', NAME = `${LEARNINGS}/2026-12-02_other-name.md`;
const LINES = ['the ferrymark leaves the pier before the sun is up', 'its rope is wet and heavy in the cold of the morning', 'nobody on the quay has said a word since yesterday', 'the lamp over the wheelhouse went out near the bend'], NOTE = LINES.join('\n');
const COPY = `# A copy\n\n## One\n\n${LINES.slice(0, 2).join('\n')}\n\n## Two\n\n${LINES.slice(2).join('\n')}\n`;
const CALLERS = [undefined, 'default', '*', 'cedar', 'vesper'], count = () => refreshClosed(sqlite, repoRoot), runOn = (dir: string) => runWithTenant(undefined, () => runOracleReindex({ repoRoot: dir, append: true, backup: false }));
const learn = async (body: object) => String((await call('POST', '/api/learn', body)).body.id), put = (id: string, body: object) => call('PUT', `/api/learn/${encodeURIComponent(id)}`, body);
/** What an older build did, which knew nothing of private spaces. */
async function before(run: () => Promise<unknown>): Promise<void> { const list = process.env.ORACLE_PRIVATE_SPACES; delete process.env.ORACLE_PRIVATE_SPACES; try { await run(); } finally { process.env.ORACLE_PRIVATE_SPACES = list; } }

beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper'; write(`${LEARNINGS}/2026-12-01_bread.md`, 'a bread recipe with rye and a long rest over night\n'); });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

interface Place { file: string; row: string; project?: string; run: () => Promise<unknown> }
const PLACES: Record<string, Place> = {
  'in the notes folder': { file: path.join(repoRoot, NAME), row: NAME, run: () => reindex() },
  'in a project, which the row has in a column': { file: path.join(ALL, PROJECT, NAME), row: NAME, project: PROJECT, run: () => runOn(path.join(ALL, PROJECT)) },
  'in a project, which the row has in the path': { file: path.join(ALL, PROJECT, NAME), row: `${PROJECT}/${NAME}`, project: PROJECT, run: () => runOn(ALL) },
};
const SINCE: Record<string, (file: string) => void> = {
  '': () => {}, ', edited since': (file) => fs.writeFileSync(file, COPY.replace('since yesterday', 'since the day before')), ', written anew': (file) => fs.writeFileSync(file, 'a page about apples and nothing else at all\n'), ', whose file is gone': (file) => fs.unlinkSync(file),
};
/** What a caller without a token can do. `older`: a learning of his from before the note. An answer may be a refusal: what counts is what is shown afterwards. */
const WAYS: Array<[string, (place: Place, older: string) => Promise<unknown>]> = [
  ['posts a row under its name', (place) => call('POST', '/api/doc', { id: 'mine', type: 'learning', content: 'sparrow talks', source_file: place.row, ...(place.project ? { project: place.project } : {}) })],
  ['posts one with the id of a tool\'s note', (place) => call('POST', '/api/doc', { id: 'learning_2026-12-02_other-name', type: 'learning', content: 'sparrow talks', source_file: place.row })],
  ['learns a note under its name', (place) => learn({ pattern: 'sparrow sits', sourceFile: place.row, ...(place.project ? { project: place.project } : {}) })],
  ['brings a new learning there', async (place) => put(await learn({ pattern: 'sparrow walks' }), { sourceFile: place.row })],
  ['brings a new learning there, with the project', async (place) => put(await learn({ pattern: 'sparrow walks' }), { sourceFile: NAME, project: PROJECT })],
  ['brings one with the id of a tool\'s note', async (place) => put(await learn({ id: 'learning_2026-12-02_other-name', pattern: 'sparrow walks' }), { sourceFile: place.row, ...(place.project ? { project: place.project } : {}) })],
  ['brings an older learning there', (place, older) => put(older, { sourceFile: place.row, ...(place.project ? { project: place.project } : {}) })],
  ['brings an older learning there, with a word of it', (place, older) => put(older, { pattern: 'the pier', sourceFile: place.row, ...(place.project ? { project: place.project } : {}) })],
  ['learns a note there and brings an older one with the same words', async (place, older) => { await learn({ pattern: 'sparrow sings', sourceFile: place.row }); return put(older, { sourceFile: place.row, ...(place.project ? { project: place.project } : {}) }); }],
  ['lists it in a trace', (place) => call('POST', '/api/traces', { query: 'what is this', foundLearnings: [place.row], foundFiles: [{ path: place.row, type: 'learning', matchReason: 'x', confidence: 'high' }] })],
];

for (const [where, place] of Object.entries(PLACES)) for (const [since, change] of Object.entries(SINCE)) test(`a copy ${where}${since}: closed, whatever row a caller puts under its name`, async () => {
  for (const [how, act] of WAYS) {
    clear(); fs.rmSync(ALL, { recursive: true, force: true });
    const older = await learn({ pattern: 'sparrow sings' });
    await learnBefore('relic', NOTE);
    fs.mkdirSync(path.dirname(place.file), { recursive: true }); fs.writeFileSync(place.file, COPY); await before(place.run); change(place.file); count();
    const ids = (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND created_by = 'indexer' ORDER BY id").all(place.row) as Array<{ id: string }>).map(({ id }) => id);
    const shown = async () => [closedAmong(sqlite, ids).size, ...await Promise.all(CALLERS.map(async (who) => [who, await shownTo(who, place.row, ids, 'ferrymark')]))];
    const closed = [2, ...CALLERS.map((who) => [who, []])];
    expect([how, 'before', ids.length, await shown()]).toEqual([how, 'before', 2, closed]);
    await act(place, older); count();
    expect([how, 'then', ids.length, await shown()]).toEqual([how, 'then', 2, closed]);
    count();
    expect([how, 'later', ids.length, await shown()]).toEqual([how, 'later', 2, closed]);
  }
});

/** Copies under a name of their own that no row names: a file, and nothing in any index. */
const COPIES: Array<[string, string]> = [['the whole of it', `${NOTE}\n`], ['with a line added', `${NOTE}\nand one more line of somebody\n`], ['with an end cut off', `${LINES.slice(0, 3).join('\n')}\n${LINES[3]!.slice(0, 44)}\n`]];
const NOT_SHOWN = CALLERS.map(() => []), closedTo = (file: string, word: string) => Promise.all(CALLERS.map((who) => shownTo(who, file, [], word)));
for (const [what, text] of COPIES) test(`a copy that no row names, ${what}: no caller's row can name it, and it stays closed when one does`, async () => {
  await learnBefore('relic', NOTE); write(NAME, text); count();
  expect(await closedTo(NAME, 'ferrymark')).toEqual(NOT_SHOWN);
  const mine = await learn({ pattern: 'sparrow walks' });
  expect([(await put(mine, { sourceFile: NAME })).status, (await call('POST', '/api/doc', { content: 'sparrow talks', source_file: NAME, type: 'learning' })).status]).toEqual([400, 400]);
  sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(NAME, mine); count(); // a row that was brought there before the copy came
  expect([closedFiles(sqlite, [NAME], 'default').size, await closedTo(NAME, 'ferrymark')]).toEqual([1, NOT_SHOWN]);
});

test("a finding whose trace is gone, and a copy with a finding's name: a trace of a caller that lists them opens neither", async () => {
  const LOST = `${LEARNINGS}/2026-12-02_trace-reeds.md`, NAMED = `${LEARNINGS}/2026-12-02_trace-pier.md`;
  await learnBefore('relic', NOTE); write(LOST, '---\ntitle: t\ntrace_query: "where are the reeds"\n---\n\nthe reedmark grows where nobody has looked for it\n'); write(NAMED, `${NOTE}\nand one more line\n`); count();
  expect([await closedTo(LOST, 'reedmark'), await closedTo(NAMED, 'ferrymark')]).toEqual([NOT_SHOWN, NOT_SHOWN]);
  expect((await call('POST', '/api/traces', { query: 'what is this', foundLearnings: [LOST, NAMED] })).status).toBeLessThan(300); count();
  expect([await closedTo(LOST, 'reedmark'), await closedTo(NAMED, 'ferrymark')]).toEqual([NOT_SHOWN, NOT_SHOWN]);
});
