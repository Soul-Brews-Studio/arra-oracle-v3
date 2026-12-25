// A row that names a project is made of a page in the project's folder, or of a file in the notes folder that a tool wrote for that project; both may have one name. The head of a file a tool
// wrote has the id of its note, and a run gives the rows of such a file that id. So a file with the id of somebody else's note is not the file of the page's row, whatever words it has; a file
// with the row's own id is, in every open space that reads the notes folder. The id of a private note in a head says nothing of that kind.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { asBefore, learnIn, oldRun, reindex, runWithTenant } from '@tests/_support/space-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { clear, count as counted, dbMod, longText, move, read, repoRoot, root, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, closedFiles, refreshClosed } from '@/indexer/closed-notes.ts';
import { fileReader, projectPlaces } from '@/indexer/row-source.ts';
import { runOracleReindex } from '@/indexer/runner.ts';
import { updateLearning } from '@/routes/learn/crud.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = 'github.com/acme/one', PAGE = 'ψ/memory/learnings/2026-12-03_hill.md', AT = path.join(ALL, PROJECT, PAGE), HILL = `${longText('hillmark')}\n`;
const LINES = ['the ferrymark leaves the pier before the sun is up, and nobody is on the road by then', 'its rope is wet and heavy in the cold of the morning, so two men carry it to the boat', 'the third one counts the crates and writes the number on the wall beside the gate'], NOTE = LINES.join('\n');
const run = (folder: string, space?: string) => runWithTenant(space, () => runOracleReindex({ repoRoot: folder, append: true, backup: false })), count = () => refreshClosed(sqlite, repoRoot);
const rowsOf = (space = 'default') => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND COALESCE(tenant_id, 'default') = ? ORDER BY id").all(PAGE, space) as Array<{ id: string }>).map(({ id }) => id);
const page = async () => { fs.mkdirSync(path.dirname(AT), { recursive: true }); fs.writeFileSync(AT, HILL); await run(path.join(ALL, PROJECT)); };
beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); process.env.ORACLE_PRIVATE_SPACES = 'relic'; });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

test('only the hash of a private note\'s first words is left, and somebody learns them under the name of a page that is gone: the rows of the page are not of that file', async () => {
  const note = asBefore(await learnIn('relic', NOTE)); await page(); const ids = rowsOf(); fs.unlinkSync(AT);
  const { status, body } = await call('POST', '/api/learn', { pattern: NOTE, sourceFile: PAGE });
  expect([ids.length > 0, status, (await call('PUT', `/api/learn/${encodeURIComponent(String(body.id))}`, { sourceFile: 'ψ/memory/learnings/elsewhere.md' })).status]).toEqual([true, 200, 200]);
  runWithTenant('relic', () => updateLearning(note, { pattern: 'other words since' } as never)); fs.unlinkSync(path.join(repoRoot, sourceOf(note)!)); count();
  expect([closedAmong(sqlite, ids).size, counted('relic').copies]).toEqual([0, 0]);
  await reindex(); count();
  expect([rowsOf().filter((id) => ids.includes(id)), closedAmong(sqlite, ids).size]).toEqual([ids, 0]);
});

const RETRO = 'ψ/memory/retrospectives/2026-12/05/10.00_hill.md';
const stored = (name: string) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND created_by = 'indexer' ORDER BY id").all(name) as Array<{ id: string }>).map(({ id }) => id);
/** The ids of the rows as an older build made them. */
function renamed(from: string, to: string): void {
  sqlite.exec('PRAGMA foreign_keys = OFF');
  for (const table of ['oracle_documents', 'oracle_fts']) sqlite.query(`UPDATE ${table} SET id = replace(id, ?, ?) WHERE id LIKE '%hill%' OR id LIKE '%another-machine%'`).run(from, to);
  sqlite.exec('PRAGMA foreign_keys = ON');
}
const HOWEVER: Record<string, { name: string; body: (words: string) => Record<string, unknown> }> = {
  'and more in its head than a reader looks at': { name: PAGE, body: (words) => ({ pattern: NOTE, source: `${words.replace(/\s+/g, ' ')} ${'x'.repeat(300_000)}` }) },
  'and as much in the head, for a page that is no learning': { name: RETRO, body: (words) => ({ pattern: `${NOTE}\n\n${words}`, source: `x ${'x'.repeat(300_000)}` }) },
  'under the id the rows of the page begin with': { name: PAGE, body: (words) => ({ pattern: `${NOTE}\n\n${words}`, id: 'learning_2026-12-03_hill' }) },
  'under such an id, for a page that is no learning': { name: 'ψ/memory/resonance/hill.md', body: (words) => ({ pattern: `${NOTE}\n\n${words}`, id: 'resonance_hill' }) },
};
for (const [how, { name, body }] of Object.entries(HOWEVER)) test(`a page of a project is gone, and somebody learns a private note and the words of the page under its name, ${how}: the rows of the page stay open`, async () => {
  asBefore(await learnIn('relic', NOTE)); const at = path.join(ALL, PROJECT, name); fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, `# Hill\n\n${longText('hillmark')}\n\n## Wall\n\n${longText('wallmark')}\n`); await run(path.join(ALL, PROJECT));
  if (body('').id) renamed(`${path.dirname(name)}/`, ''); // an older build named them so
  const ids = stored(name); fs.unlinkSync(at);
  const words = ids.map((id) => (sqlite.query('SELECT content FROM oracle_fts WHERE id = ?').get(id) as { content: string }).content).join('\n\n');
  const answer = await call('POST', '/api/learn', { ...body(words), sourceFile: name });
  expect([ids.length > 1, answer.status, (await call('PUT', `/api/learn/${encodeURIComponent(String(answer.body.id))}`, { sourceFile: 'ψ/memory/learnings/elsewhere.md' })).status]).toEqual([true, 200, 200]);
  count(); expect(closedAmong(sqlite, ids).size).toBe(0);
  await reindex(); count(); expect([stored(name).filter((id) => ids.includes(id)), closedAmong(sqlite, ids).size]).toEqual([ids, 0]);
});

test('the file of a note the owner learned is gone, and somebody learns a private note under its name: the row of the owner, all there is of his note, stays and is open, also after a run and the move', async () => {
  asBefore(await learnIn('relic', NOTE)); const own = await learnIn('default', longText('hillmark')), name = sourceOf(own)!; fs.unlinkSync(path.join(repoRoot, name));
  const { status, body } = await call('POST', '/api/learn', { pattern: NOTE, concepts: [], sourceFile: name });
  expect([status, (await call('PUT', `/api/learn/${encodeURIComponent(String(body.id))}`, { sourceFile: 'ψ/memory/learnings/elsewhere.md' })).status]).toEqual([200, 200]);
  const is = () => { count(); return [sourceOf(own), closedAmong(sqlite, [own]).size]; };
  expect(is()).toEqual([name, 0]); await reindex(); expect(is()).toEqual([name, 0]); move(); expect(is()).toEqual([name, 0]);
});

const HIS_ROW: Record<string, (id: string) => Promise<{ status: number }>> = {
  'takes his own row to another name': (id) => call('PUT', `/api/learn/${encodeURIComponent(id)}`, { sourceFile: 'ψ/memory/learnings/elsewhere.md' }), 'leaves his own row there': async () => ({ status: 200 }), 'deletes his own row': (id) => call('DELETE', `/api/learn/${encodeURIComponent(id)}`),
};
for (const [what, then] of Object.entries(HIS_ROW)) test(`a page the owner wrote by hand is gone, and somebody learns a private note under its name and ${what}: no run and no move takes the rows of the page out for that name`, async () => {
  asBefore(await learnIn('relic', NOTE)); write(PAGE, HILL); await run(repoRoot); const ids = stored(PAGE); fs.unlinkSync(path.join(repoRoot, PAGE));
  const { status, body } = await call('POST', '/api/learn', { pattern: NOTE, concepts: [], sourceFile: PAGE, source: HILL.replace(/\s+/g, ' ') }), his = String(body.id); // the words of the page stand in its head
  const there = () => { count(); return ids.filter((id) => sourceOf(id) === PAGE); };
  expect([ids.length > 0, status, (await then(his)).status, there(), closedAmong(sqlite, ids).size]).toEqual([true, 200, 200, ids, 0]);
  for (const step of [() => run(repoRoot), () => run(repoRoot), async () => { move(); }, () => run(repoRoot)]) { await step(); expect(there()).toEqual(ids); } // of a page that is gone a full run takes them out, for that alone
  expect(closedAmong(sqlite, ids).size).toBe(0);
});

/** `old`: the rows have the ids an older build gave them, with no folder in them, and his is one of those. */
const TAKEN: Array<{ what: string; name: string; project: string | null; his: string; old?: true }> = [
  { what: 'of a project', name: PAGE, project: PROJECT, his: 'learning_2026-12-03_hill_7' }, { what: 'of a project, that is no learning,', name: RETRO, project: PROJECT, his: 'retro_10.00_hill_7' },
  { what: 'the owner wrote by hand', name: PAGE, project: null, his: 'learning_2026-12-03_hill_7' }, { what: 'an older build stored', name: PAGE, project: PROJECT, his: 'learning_2026-12-03_hill_0', old: true },
  { what: 'an older build stored, that is no learning,', name: RETRO, project: PROJECT, his: 'retro_10.00_hill', old: true },
];
for (const { what, name, project, his, old } of TAKEN) test(`a page ${what} is gone, and somebody learns a private note under its name and an id that looks like a run's: the next run takes his row for a copy, and the rows of the page are still not of the file that is left`, async () => {
  asBefore(await learnIn('relic', NOTE)); const folder = project ? path.join(ALL, project) : repoRoot, at = path.join(folder, name);
  fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, HILL); await run(folder); if (old) { renamed(`${path.dirname(name)}/`, ''); renamed(`${project}/`, ''); } const ids = stored(name);
  if (project) fs.rmSync(folder, { recursive: true }); else fs.unlinkSync(at); // the folder of the project is on another machine, or nobody said where such folders lie
  const { status, body } = await call('POST', '/api/learn', { pattern: NOTE, concepts: [], sourceFile: name, id: his, source: HILL.replace(/\s+/g, ' ') });
  const is = () => { count(); return [ids.filter((id) => sourceOf(id) === name), closedAmong(sqlite, [...ids, ...ids.map((id) => `${id}:entity:pier`)]).size]; }; // the vectors of its entities are asked by such ids
  expect([ids.length > 0, status, body.id, is()]).toEqual([true, 200, his, [ids, 0]]);
  for (const step of [() => run(repoRoot), () => run(repoRoot), async () => { move(); }, () => run(repoRoot)]) { await step(); expect(is()).toEqual([ids, 0]); }
  expect([sourceOf(his), closedFiles(sqlite, [name], 'default').size]).toEqual([undefined, 1]); // what is left there has a whole private note, and no row of its own
});

test('the head of a file names a private space, and its note was stored on another machine: the rows an older build made of the file are of that file, whatever id stands over it', async () => {
  const head = (more: string) => write(PAGE, `---\narra_id: learning_from-another-machine\n${more}---\n\n${HILL}`);
  head(''); await oldRun('default'); renamed('learning_from-another-machine', 'learning_2026-12-03_hill'); // before the head id was the id of the rows
  const ids = stored(PAGE), is = () => { count(); return [ids.length > 0, closedAmong(sqlite, ids).size]; };
  for (const more of ['arra_space: relic\n', 'arra_private: true\n', 'arra_space: relic\narra_private: true\n']) { head(''); expect(is()).toEqual([true, 0]); head(more); expect([more, is()]).toEqual([more, [true, ids.length]]); }
});

test('the id in the head of a file in the notes folder says which rows are not of it: one of a project with another id, and with no note of that id left every row that has not got its own from it', async () => {
  const id = asBefore(await learnIn('default', longText('hillmark'))), name = sourceOf(id)!, near = path.join(repoRoot, name), far = path.join(ALL, PROJECT, name), LEFT = 'learning_from-another-machine';
  fs.mkdirSync(path.dirname(far), { recursive: true }); fs.copyFileSync(near, far);
  const isAnothers = (file: string, row: string, project: string | null = null) => fileReader(sqlite, [repoRoot], projectPlaces(repoRoot)).isAnothers(file, { id: row, source_file: name, project });
  expect([isAnothers(near, 'learning_hill_0'), isAnothers(near, 'learning_hill_0', PROJECT), isAnothers(far, 'learning_hill_0', PROJECT)]).toEqual([false, true, false]);
  expect([id, `${id}_1`, `${id}__chunk_0`, `cedar:${id}_1`].map((row) => isAnothers(near, row, PROJECT))).toEqual([false, false, false, false]);
  write(name, `---\narra_id: ${LEFT}\n---\n\n${HILL}`); // no row has that id
  expect([isAnothers(near, 'learning_hill_0'), isAnothers(near, `${LEFT}_1`), isAnothers(near, `${LEFT}_1`, PROJECT)]).toEqual([true, false, false]);
});

for (const how of ['other words', 'words a caller gave the row']) test(`a page of an inbox is gone, and another project has one of that name with ${how}, which its owner closed by hand: the row is not of that page, and stays open`, async () => {
  const name = 'ψ/inbox/2026-12-03_focus.md', at = path.join(ALL, PROJECT, name), other = path.join(ALL, 'github.com/acme/other', name), text = `${longText('handmark')}\n`;
  for (const file of [at, other]) fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(at, HILL); await run(path.join(ALL, PROJECT)); const ids = stored(name); fs.unlinkSync(at); fs.writeFileSync(other, `---\narra_private: true\n---\n\n${text}`);
  if (how !== 'other words') for (const id of ids) expect((await call('PUT', `/api/learn/${encodeURIComponent(id)}`, { pattern: text })).status).toBe(200);
  count(); expect([ids.length > 0, closedAmong(sqlite, ids).size]).toEqual([true, 0]);
  const { fileOf } = fileReader(sqlite, [repoRoot], projectPlaces(repoRoot)); expect(ids.map((id) => fileOf({ id, source_file: name, project: 'inbox' }))).toEqual(ids.map(() => null));
});

test('a page in the folder of a private space\'s project is one of its own rows: of a row of everybody only when that names the project, and a page everybody has counts too then. No page there is of a row that names no project', async () => {
  const name = 'ψ/inbox/2026-12-03_hill.md', put = (dir: string) => { const file = path.join(ALL, dir, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, HILL); return file; };
  const theirs = put('github.com/acme/relic'), one = put(PROJECT); await run(path.join(ALL, PROJECT)); const { id } = sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ? LIMIT 1').get(name) as { id: string };
  const files = (tenant_id: string, project: string | null) => fileReader(sqlite, [repoRoot], projectPlaces(repoRoot)).filesOf({ id, source_file: name, tenant_id, project }).sort();
  expect([files('default', 'inbox'), files('relic', 'inbox'), files('default', 'github.com/acme/relic'), files('default', null)]).toEqual([[one], [one, theirs], [one, theirs], []]);
  write(name, HILL); expect(files('default', 'inbox')).toEqual([path.join(repoRoot, name)]); // with its words in the notes folder it is of that file, and no copy elsewhere counts
});

const OF_THE_SPACE = { 'with its name in the head': `---\narra_space: relic\narra_private: true\n---\n\n${longText('handmark')}\n`, 'without a head': `${NOTE}\n` };
for (const [how, text] of Object.entries(OF_THE_SPACE)) test(`a project has a page in its inbox, and the shared inbox a page of a private space of the same name, ${how}: the row is of the page that has its words, and stays open`, async () => {
  asBefore(await learnIn('relic', NOTE)); const name = 'ψ/inbox/2026-12-03_focus.md', folder = path.join(ALL, PROJECT), at = path.join(folder, name);
  fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, HILL); await run(folder); const ids = stored(name); write(name, text);
  for (const step of [async () => {}, () => run(repoRoot)]) { await step(); count(); expect([ids.length > 0, stored(name), closedAmong(sqlite, ids).size]).toEqual([true, ids, 0]); }
});

test('the id of a private note is typed into the head of a page a run has read for a project: the page has its own words still, and is the file of its rows as before', async () => {
  const id = asBefore(await learnIn('relic', NOTE)); write(PAGE, `---\ntitle: Hill\nproject: ${PROJECT}\n---\n\n${HILL}`); await reindex(); count();
  const ids = rowsOf(), open = () => [ids.length > 0, closedAmong(sqlite, ids).size, closedFiles(sqlite, [PAGE], 'default').size];
  expect([open(), sqlite.query('SELECT DISTINCT project FROM oracle_documents WHERE source_file = ?').all(PAGE) as unknown]).toEqual([[true, 0, 0], [{ project: PROJECT }]]);
  write(PAGE, read(PAGE).replace('---\n', `---\narra_id: ${id}\n`)); count();
  expect(open()).toEqual([true, 0, 0]);
});

test('a tool wrote a note for a project, and one part of it is most of a private note: the rows runs make of its file, for its own space and for another open one, show where they come from', async () => {
  asBefore(await learnIn('relic', NOTE));
  const { status, body } = await call('POST', '/api/learn', { pattern: `# Hill\n\n${longText('hillmark')}\n\n## Rope\n\n${LINES[0]}\n${LINES[1]}\n`, sourceFile: PAGE, project: PROJECT });
  await reindex(); await run(repoRoot, 'cedar'); count();
  const own = rowsOf(), cedar = rowsOf('cedar');
  expect([status, own.includes(String(body.id)), cedar.length > 0, closedAmong(sqlite, [...own, ...cedar]).size]).toEqual([200, true, true, 0]);
  await reindex(); await run(repoRoot, 'cedar'); count();
  expect([rowsOf(), rowsOf('cedar'), closedAmong(sqlite, [...own, ...cedar]).size]).toEqual([own, cedar, 0]);
});
