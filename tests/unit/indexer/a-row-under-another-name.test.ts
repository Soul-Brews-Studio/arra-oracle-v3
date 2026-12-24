// A row says which file it is of, and a caller can change that: PUT /api/learn/:id gives a learning of the default space another file, POST /api/doc posts a row under any name, and
// an id may look like the one an index run makes. Such a row counts for itself alone: it closes neither the file it names nor the rows of that file.
// That it opens nothing either is asked in a-copy-under-a-callers-row.test.ts.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { learnBefore, reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { shownTo } from '@tests/_support/shown-to.ts';
import { clear, dbMod, dbPath, repoRoot, root, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { mineFolder } from '@/indexer/mine.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { updateLearning } from '@/routes/learn/crud.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/one', LEARNINGS = 'ψ/memory/learnings', PAGE = `${LEARNINGS}/2026-12-03_hill.md`;
const LINES = ['the ferrymark leaves the pier before the sun is up', 'its rope is wet and heavy in the cold of the morning', 'nobody on the quay has said a word since yesterday', 'the lamp over the wheelhouse went out near the bend'], NOTE = LINES.join('\n');
const HILL = '# The hill\n\n## Above\n\nthe hillmark stands above the harbour, and the wind is never still there\n\n## Below\n\nthe path goes round it twice before it comes to the gate\n';
const count = () => refreshClosed(sqlite, repoRoot), at = (project: string | null) => path.join(project ? path.join(ALL, project) : repoRoot, PAGE), of = (project: string | null) => (project ? { project } : {});
const page = (project: string | null, text = HILL) => { fs.mkdirSync(path.dirname(at(project)), { recursive: true }); fs.writeFileSync(at(project), text); };
const rowsOn = (file: string, project: string | null = null) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND project IS ? AND created_by = 'indexer' AND superseded_at IS NULL ORDER BY id").all(file, project) as Array<{ id: string }>).map(({ id }) => id);
const ok = async (answer: Promise<{ status: number }>) => expect((await answer).status).toBe(200);
const learn = async (pattern: string) => String((await call('POST', '/api/learn', { pattern })).body.id), put = (id: string, body: object) => ok(call('PUT', `/api/learn/${encodeURIComponent(id)}`, body)), post = (body: object) => ok(call('POST', '/api/doc', { type: 'learning', source_file: PAGE, ...body }));
/** A row an index run made of a page that has nothing to do with the note. */
const BREAD = `${LEARNINGS}/2026-12-01_bread.md`, otherRow = () => rowsOn(BREAD)[0]!;

beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); process.env.ORACLE_PRIVATE_SPACES = 'relic,vesper'; write(BREAD, 'a bread recipe with rye and a long rest over night\n'); });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

/** Where the owner has a page, and how his index reads it. */
const PLACES: Array<[string, string | null, () => Promise<unknown>]> = [
  ['in the notes folder', null, () => reindex()],
  ['in the folder of a project', PROJECT, () => runWithTenant(undefined, () => runOracleReindex({ repoRoot: path.join(ALL, PROJECT), append: true, backup: false }))],
];
/** What became of it since. */
const SINCE: Record<string, (project: string | null) => void> = {
  '': () => {}, ', edited since,': (project) => page(project, HILL.replace('is never still there', 'has gone down')), ', with a line of the note in it since,': (project) => page(project, `${HILL}\n${LINES[1]}\n`), ', gone since,': (project) => fs.unlinkSync(at(project)),
};
/** Ways to bring a row with words of an old private note, or with its id, to the name of that page. */
const WAYS: Array<[string, (note: string, project: string | null) => Promise<void>]> = [
  ['a posted row with the id of a run and the words of the note', (_, project) => post({ id: 'default:zz', content: NOTE, ...of(project) })],
  ['a posted row with half of the note', (_, project) => post({ id: 'default:half', content: LINES.slice(0, 2).join('\n'), ...of(project) })],
  ['a posted row with the id of a part of the note, and words of its own', (note, project) => post({ id: `${note}_1`, content: 'sparrow walks home', ...of(project) })],
  ['a learning with the words of the note, brought there', async (_, project) => put(await learn(NOTE), { sourceFile: PAGE, ...of(project) })],
  ['a row a run made of another page, given the words of the note and brought there', async (_, project) => put(otherRow(), { pattern: NOTE, sourceFile: PAGE, ...of(project) })],
  ['the same with one from before the runs signed their rows', async (_, project) => { const id = otherRow(); sqlite.query('UPDATE oracle_documents SET index_hash = NULL WHERE id = ?').run(id); await put(id, { pattern: NOTE, sourceFile: PAGE, ...of(project) }); }],
  ['a posted row with those words, after the private space gave its note others', async (note, project) => { expect((runWithTenant('relic', () => updateLearning(note, { pattern: 'other words since' } as never)) as { status: number }).status).toBe(200); await post({ id: 'default:zz', content: NOTE, ...of(project) }); }],
];

for (const [where, project, run] of PLACES) for (const [since, change] of Object.entries(SINCE)) for (const [how, bring] of WAYS)
  test(`the owner's page ${where}${since} and ${how}: the page and its rows stay open`, async () => {
    const note = await learnBefore('relic', NOTE); count();
    page(project); await reindex(); if (project) await run(); change(project); count();
    const ids = rowsOn(PAGE, project), other = otherRow(), open = async () => [ids.length, closedAmong(sqlite, ids).size, closedFiles(sqlite, [PAGE], 'default').size, (await shownTo(undefined, PAGE, ids, 'hillmark')).filter((door) => door !== 'oracle_verify')], before = await open(); // verify counts by the newest row of a name
    expect(before.slice(0, 3)).toEqual([2, 0, 0]);
    expect(before[3]).toEqual(expect.arrayContaining(['read by id', 'search', 'list']));
    await bring(note, project); count();
    expect(await open()).toEqual(before);
    if (since !== ', gone since,') await run();
    count();
    expect([closedAmong(sqlite, rowsOn(PAGE, project).filter((id) => id !== other)).size, closedFiles(sqlite, [PAGE], 'default').size]).toEqual([0, 0]);
  });

for (const [where, project, run] of PLACES) test(`one row of the owner's page ${where} is given the words of the note: whoever wrote them had them, and this is his word, like a note he posts; the row, the page and the rest of it stay open`, async () => {
  await learnBefore('relic', NOTE); count(); page(project); await run();
  const [one, two] = rowsOn(PAGE, project) as [string, string];
  process.env.ORACLE_MCP_HTTP_TOKEN = 'made-up-owner';
  try { await ok(call('PATCH', `/api/doc/${encodeURIComponent(one)}`, { content: NOTE }, { authorization: 'Bearer made-up-owner' })); } finally { delete process.env.ORACLE_MCP_HTTP_TOKEN; }
  count();
  expect([closedAmong(sqlite, [one, two]).size, closedFiles(sqlite, [PAGE], 'default').size]).toEqual([0, 0]);
});

test('one row of a page `mine` read is given the words of the note: nobody can tell from here what the folder has, but these words are a caller\'s, so the page stays open', async () => {
  await learnBefore('relic', NOTE); count();
  const dir = path.join(root, 'quay-notes'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'hill.md'), `${HILL.replace('is never still there', `is never still there, and ${LINES[1]}`)}\n## Far off\n\n${'the hillmark is seen from the sea and from the road, in rain and in snow. '.repeat(12)}\n`);
  await mineFolder({ dir, dbPath }); count();
  const ids = (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = 'mine/quay-notes/hill.md' ORDER BY id").all() as Array<{ id: string }>).map(({ id }) => id);
  expect([ids.length, closedAmong(sqlite, ids).size]).toEqual([3, 0]);
  await put(ids[0]!, { pattern: NOTE }); count();
  expect(closedAmong(sqlite, ids).size).toBe(0);
  await mineFolder({ dir, dbPath });
  expect(closedAmong(sqlite, ids).size).toBe(0);
});

/** A file of that name in the notes folder is closed: its name is that of a page in a project too. */
for (const since of ['as read', 'edited since', 'gone since'] as const) test(`somebody learns the words of a note under the name of a project's page, and brings his row away: the rows of the page, ${since}, stay open`, async () => {
  await learnBefore('relic', NOTE); count(); page(PROJECT); await PLACES[1]![2]();
  if (since === 'edited since') page(PROJECT, HILL.replace(/hillmark|the path/g, 'something')); else if (since === 'gone since') fs.unlinkSync(at(PROJECT));
  const ids = rowsOn(PAGE, PROJECT), { status, body } = await call('POST', '/api/learn', { pattern: NOTE, sourceFile: PAGE });
  expect([status, fs.existsSync(at(null))]).toEqual([200, true]);
  await call('PUT', `/api/learn/${encodeURIComponent(String(body.id))}`, { sourceFile: `${LEARNINGS}/elsewhere.md` }); count();
  expect([ids.length, closedAmong(sqlite, ids).size]).toEqual([2, 0]);
});

test('a note an older build distilled from a private trace, brought to the page of the owner: the note stays closed, the page open', async () => {
  page(null); await reindex(); const ids = rowsOn(PAGE), note = await learn('the reedmark of a private trace\n\nnobody but its owner has ever read this line');
  dbMod.db.insert(dbMod.traceLog).values({ traceId: 't-reed', tenantId: 'relic', query: 'q', status: 'distilled', distilledToId: note, distilledAt: Date.now(), createdAt: Date.now() - 5000, updatedAt: Date.now() }).run();
  sqlite.query('UPDATE oracle_documents SET source_file = ? WHERE id = ?').run(PAGE, note); count();
  expect([closedAmong(sqlite, [note, ...ids]).size, closedAmong(sqlite, [note]).size, closedFiles(sqlite, [PAGE], 'default').size]).toEqual([1, 1, 0]);
  expect(await shownTo(undefined, PAGE, ids, 'hillmark')).toEqual(expect.arrayContaining(['oracle_read by path', 'read by id', 'search', 'list']));
});
