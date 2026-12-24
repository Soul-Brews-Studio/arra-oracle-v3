// The default space never loses what is its own: a public page a private note quotes, its own old file a private row names, and a
// new file or note under the name of a note that moved away.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, dbPath, fileOf, longText, move, oldNote, own, plan, read, repoRoot, root, runWithTenant, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { toolContext, toolJson } from '@tests/_support/note-writers-kit.ts';
import { found, reindex } from '@tests/_support/space-notes-kit.ts';
import { writeConfig, writeHubs } from '@/arra/state.ts';
import { giveBack } from '@/cli/notes/give-back.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { closedAmong, refreshClosed } from '@/indexer/closed-notes.ts';
import { noteMinedFolder } from '@/indexer/row-source.ts';
import { handleRead } from '@/tools/read.ts';
import { handleSearch } from '@/tools/search.ts';

const { sqlite } = dbMod, ID = 'learning_2026-12-03_mossgate', H = 3_600_000;
const QUOTE = 'Permission is granted to anyone to read the harbour timetable, at any time, free of charge.';
const HUB = 'hub:org:timetable.md_0', MINED = 'mine_t__chunk_3', vault = path.join(root, 'hub-org'), docs = path.join(root, 'mined', 'docs');
const left = () => countPrivateLeft(sqlite, repoRoot);
const search = async (query: string) => ((toolJson(await runWithTenant('default', () => handleSearch(toolContext(), { query, mode: 'fts', limit: 20 } as never))).out.results ?? []) as Array<{ id: string }>).map((hit) => hit.id).sort();
const readPath = async (file: string) => String(toolJson(await runWithTenant('default', () => handleRead(toolContext(), { file } as never))).out.content ?? '');
const put = (dir: string, text = QUOTE) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'timetable.md'), text); };
const hubs = (names: string[]) => writeHubs(names.map((name) => ({ name, url: 'http://hub.invalid', nodeId: 'n', token: 't', joinedAt: '2026-12-01', expiresAt: null })));

beforeEach(() => { clear(); sqlite.exec("DELETE FROM settings WHERE key = 'mine_folders'"); for (const dir of [vault, docs]) fs.rmSync(dir, { recursive: true, force: true }); writeConfig({ version: 1, name: 'n', createdAt: '2026-12-01', vaults: [] }); hubs([]); write('ψ/memory/learnings/open.md', 'open words of default\n'); });
afterAll(() => hubs([]));
function quoted(): void {
  oldNote(ID, `My private view on the timetable, with a word of my own.\n\n${QUOTE}\n\nI think it is wrong, and I will say so to the keeper.\n`);
  seed({ id: HUB, sourceFile: 'hub:org/timetable.md', createdBy: 'someone', content: QUOTE });
  seed({ id: MINED, sourceFile: 'mine/docs/timetable.md', createdBy: 'mine', content: QUOTE });
}

test('a public page a private note quotes, with a source to show: open, kept by the move and the index run, and counted by itself', async () => {
  quoted();
  put(vault); writeConfig({ version: 1, name: 'n', createdAt: '2026-12-01', vaults: [{ name: 'org', path: vault }] });
  put(docs); noteMinedFolder(sqlite, docs);
  expect(plan().quotes.sort()).toEqual([HUB, MINED]);
  expect([left().quotes, left().unsure]).toEqual([2, 0]);
  for (const act of [() => {}, () => { move(); }, () => reindex()]) { await act(); expect(await search('harbour')).toEqual([HUB, MINED]); }
  expect(left()).toMatchObject({ quotes: 2, unsure: 0, copies: 0, files: 0 });
});

test('the same rows with no source to show: not certain, so closed and counted, and still there', async () => {
  quoted();
  expect(plan()).toMatchObject({ quotes: [], alike: expect.arrayContaining([HUB, MINED]) });
  move();
  expect([await search('harbour'), left().unsure, left().quotes]).toEqual([[], 2, 0]);
  expect([sourceOf(HUB), sourceOf(MINED)]).toEqual(['hub:org/timetable.md', 'mine/docs/timetable.md']);
});

test('a joined hub shows a page until the sync marks it as gone; a mined file until it is gone', async () => {
  quoted(); hubs(['org']); put(docs); noteMinedFolder(sqlite, docs);
  expect(await search('harbour')).toEqual([HUB, MINED]);
  sqlite.query("UPDATE oracle_documents SET superseded_by = '_vault_removed' WHERE id = ?").run(HUB);
  fs.unlinkSync(path.join(docs, 'timetable.md'));
  refreshClosed(sqlite, repoRoot);
  expect([...closedAmong(sqlite, [HUB, MINED])].sort()).toEqual([HUB, MINED]);
});

test('a source that is the private note itself shows nothing', () => {
  quoted(); noteMinedFolder(sqlite, docs);
  fs.mkdirSync(docs, { recursive: true }); fs.linkSync(path.join(repoRoot, fileOf(ID)), path.join(docs, 'timetable.md'));
  expect(plan().quotes).toEqual([]);
});

for (const words of ['the same words', 'other words']) test(`default edits its own old file that a private row names, with ${words}: closed, counted and kept, through runs and a move${words === 'other words' ? '; given back it is found and read' : ''}`, async () => {
  const file = 'ψ/memory/learnings/guide.md', old = new Date(Date.now() - 5 * H);
  write(file, longText('harbour')); fs.utimesSync(path.join(repoRoot, file), old, old);
  await reindex();
  sqlite.query('UPDATE oracle_documents SET indexed_at = ?').run(Date.now() - 4 * H);
  seed({ id: 'my-guide', sourceFile: file, createdBy: 'plugin:x', content: words === 'the same words' ? longText('harbour') : 'my own private remark on the guide' }); own('my-guide');
  sqlite.query("UPDATE oracle_documents SET created_at = ?1, updated_at = ?1, indexed_at = ?1 WHERE id = 'my-guide'").run(Date.now() - 2 * H);
  write(file, `${longText('harbour')}\nan edit by default: quartz\n`);
  for (let run = 0; run < 3; run += 1) {
    await reindex();
    expect([run, found('harbour', 'default').length > 0, await search('harbour'), await search('quartz')]).toEqual([run, true, [], []]); // no row is lost
    expect(await readPath(file)).not.toContain('quartz');
    expect([plan().named, plan().left]).toEqual([[file], [file]]);
  }
  move();
  expect([read(file).includes('quartz'), found('harbour', 'default').length > 0]).toEqual([true, true]);
  const give = () => giveBack(sqlite, { root: repoRoot, file, by: 'ann', apply: true });
  if (words === 'the same words') { expect(give).toThrow('words of a private note'); return; }
  give(); await reindex();
  expect([await search('quartz'), await readPath(file)]).toEqual([[expect.anything()], expect.stringContaining('quartz')]);
});

test('default writes a note of its own under the name of a note that moved away: found, read, and no later move or index run takes it', async () => {
  oldNote(ID, 'the private mossgate words\n'); move();
  seed({ id: 'bread', sourceFile: fileOf(ID), createdBy: 'oracle_learn', content: 'a bread recipe of default\n', file: true });
  for (const act of [() => {}, () => { move(); }, () => reindex()]) {
    await act();
    expect(await search('bread')).toHaveLength(1);
    expect(await readPath(fileOf(ID))).toContain('a bread recipe');
  }
});

test('default writes a file by hand under that name: it stays as it is, closed and counted, and under a name of its own it is open', async () => {
  oldNote(ID, 'the private mossgate words\n'); move();
  write(fileOf(ID), 'a bread recipe of default\n');
  await reindex(); move();
  expect(read(fileOf(ID))).toBe('a bread recipe of default\n');
  expect(left().unsure).toBe(1);
  fs.renameSync(path.join(repoRoot, fileOf(ID)), path.join(repoRoot, 'ψ/memory/learnings/bread.md'));
  await reindex();
  expect((await search('bread')).length).toBe(1);
  expect(await readPath('ψ/memory/learnings/bread.md')).toContain('a bread recipe');
  expect(left().unsure).toBe(0);
});

test('the dry run gives the ids of rows that quote, and no word of them; a file that quotes is a number until --names', () => {
  quoted(); put(docs); noteMinedFolder(sqlite, docs); hubs(['org']);
  write('ψ/memory/learnings/harbour-page.md', `${QUOTE}\n`);
  const run = (...args: string[]) => {
    const child = Bun.spawnSync([process.execPath, 'run', path.resolve(import.meta.dir, '../../../../src/cli/index.ts'), 'notes', 'move-private-files', ...args], { env: { ...process.env, NODE_ENV: 'test', ORACLE_DB_PATH: dbPath } });
    return child.stdout.toString() + child.stderr.toString();
  };
  const text = run();
  for (const line of ['2 row(s) with a source of their own have some words of a private note', `  ${HUB}`, `  ${MINED}`, '1 file(s) in a shared folder that no row names have some words']) expect(text).toContain(line);
  expect(text).not.toMatch(/timetable at|Permission|harbour-page/);
  expect(run('--names')).toContain('  ψ/memory/learnings/harbour-page.md');
  expect(left().quotes).toBe(3);
});
