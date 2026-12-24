// The list of what is closed (src/indexer/closed-notes.ts): what a run made of a closed file is closed with it, a file that only quotes a private note is not
// on it, and whoever reads the list has the newest one: after an index run, `mine` and a hub's sync, and when two are made in one moment. Made-up notes.
import { beforeEach, expect, spyOn, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { oldRun, reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, dbMod, dbPath, fileOf, longText, oldNote, repoRoot, root, seed, write } from '@tests/_support/move-notes-kit.ts';
import { closedAmong, closedFiles, closedSince, findClosed, refreshClosed, storeClosed } from '@/indexer/closed-notes.ts';
import { indexVaultFiles } from '@/arra/vault-index.ts';
import { noteInPrivateSpace } from '@/arra/share-owner.ts';
import { strayCopies } from '@/cli/notes/strays.ts';
import { tracesNaming } from '@/cli/notes/traces.ts';
import { map3dBody } from '@/db/cached-inventory.ts';
import { map3dKept } from '@/db/map3d-disk.ts';
import { mineFolder } from '@/indexer/mine.ts';

const { sqlite } = dbMod, KEEPER = 'the kelp wharf opens at the second bell, and the keeper counts his lanterns twice before he leaves for the night';
const rowsOn = (file: string, space = 'default') => (sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = ? ORDER BY id').all(file, space) as Array<{ id: string }>).map(({ id }) => id);
const textOf = (id: string) => (sqlite.query('SELECT content AS c FROM oracle_fts WHERE id = ?').get(id) as { c: string }).c;
const isClosed = (file: string) => closedFiles(sqlite, [file], 'default').has(file);
beforeEach(() => { clear(); process.env.ORACLE_PRIVATE_SPACES = 'relic'; write('ψ/memory/learnings/2026-11-01_other.md', '# Other\n\nmy own note about something else\n'); });

test('a file that quotes a line of a private note between more words of its own stays open, and its space\'s run reads it', async () => {
  oldNote('learning_2026-12-01_kelp', `${KEEPER}\nthe third lantern hangs on the north side of the wharf, where nobody but him ever thinks of looking for it\n`);
  const file = 'ψ/memory/learnings/2026-12-05_tides.md';
  write(file, `# Tides\n\n${KEEPER}\n\nThat is what I was told. My own page is about tides, and it is much longer than the few words it quotes from somebody else.\nThe water comes twice a day, the second time higher than the first when the moon is new.\n`);
  refreshClosed(sqlite, repoRoot);
  expect(isClosed(file)).toBe(false);
  await reindex();
  expect(rowsOn(file).length).toBeGreaterThan(0);
  expect([isClosed(file), closedAmong(sqlite, rowsOn(file)).size]).toEqual([false, 0]);
});

test('every row a run made of a closed file is closed, also one whose few words say nothing', async () => {
  const text = `${longText('reef')}\n\n## The word at the door\n\nzebrafinch 7\n`, copy = 'ψ/memory/learnings/2026-12-03_copy.md';
  oldNote('learning_2026-12-01_reef', text); write(copy, text);
  await oldRun('default');
  const rows = rowsOn(copy), few = rows.filter((id) => textOf(id).includes('zebrafinch') && textOf(id).length < 80);
  expect([rows.length > 1, few.length]).toEqual([true, 1]);
  refreshClosed(sqlite, repoRoot);
  expect([isClosed(copy), [...closedAmong(sqlite, rows)].sort()]).toEqual([true, rows]);
});

test('a copy put there after the list was made: the run asks again before it reads, and makes no row of it', async () => {
  oldNote('learning_2026-12-01_kelp', `${KEEPER}\n`);
  refreshClosed(sqlite, repoRoot);
  const copy = 'ψ/memory/learnings/2026-12-06_kelp-again.md';
  write(copy, `${KEEPER}\nand a line of mine\n`);
  await reindex();
  expect([rowsOn(copy), isClosed(copy)]).toEqual([[], true]);
});

test('mined and synced pages with the words of a private note are closed the moment they are stored; a page that such a note quotes is not', async () => {
  const page = 'Low water comes twice a day on this coast, and the board at the harbor says when.\nThe second one is the lower of the two when the moon is new, so go then.';
  oldNote('learning_2026-12-01_kelp', `${KEEPER}\n`);
  oldNote('learning_2026-12-01_tide', `${page}\n\nWhat I keep to myself: I go there only on the days when nobody else has a boat out, and I tell no one about the cove.\nThe key hangs behind the third board.\n`);
  const folder = path.join(root, 'quay-pages'); fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'kelp.md'), `${KEEPER}\nand a line of mine\n`); fs.writeFileSync(path.join(folder, 'tide.md'), `${page}\n`);
  refreshClosed(sqlite, repoRoot); expect(isClosed('none')).toBe(false); // the list is read, and kept in memory
  await mineFolder({ dir: folder, dbPath });
  const mined = (name: string) => rowsOn(`mine/quay-pages/${name}`);
  expect([mined('kelp.md').length, mined('tide.md').length]).toEqual([1, 1]);
  expect([closedAmong(sqlite, mined('kelp.md')).size, closedAmong(sqlite, mined('tide.md')).size]).toEqual([1, 0]);
  indexVaultFiles(sqlite, 'org', [{ rel: 'learnings/kelp-page.md', content: `${KEEPER}\nand a line of the hub\n` }] as never);
  const synced = rowsOn('hub:org/learnings/kelp-page.md');
  expect([synced.length, closedAmong(sqlite, synced).size]).toEqual([1, 1]);
});

test('a long note the default space had in its index first is its own, though each of its rows has only a part of the text', async () => {
  const file = 'ψ/memory/learnings/2026-12-02_larch.md';
  write(file, longText('larch'));
  await oldRun('default'); await oldRun('relic');
  expect([rowsOn(file).length > 1, rowsOn(file, 'relic').length > 0]).toEqual([true, true]);
  refreshClosed(sqlite, repoRoot);
  expect([isClosed(file), closedAmong(sqlite, rowsOn(file)).size]).toEqual([false, 0]);
});

test('a row that is only pointed at a private note\'s file does not keep the copies that lie there', () => {
  const file = oldNote('learning_2026-12-01_reef', longText('reef')), copies = ['learning_2026-12-01_reef_0', 'learning_2026-12-01_reef_1'];
  for (const id of copies) seed({ id, sourceFile: file, createdBy: 'indexer', content: `The reef lantern lesson\n\nThe reef lantern burns longest at low tide.` });
  const sure = () => strayCopies(sqlite, { root: repoRoot, traces: tracesNaming(sqlite), give: [], doubt: new Set() }).sure.map(({ row }) => row.id).sort();
  expect(sure()).toEqual(copies);
  seed({ id: 'learning_pointed', sourceFile: file, createdBy: 'oracle_learn', content: 'a note of somebody else' });
  expect(sure()).toEqual(copies);
});

test('rows of a private space\'s folder are closed also when the file is gone', () => {
  const file = 'ψ/tenants/relic/memory/learnings/2026-12-01_gone.md';
  seed({ id: 'learning_gone', sourceFile: file, createdBy: 'indexer', content: 'words nobody else may read' });
  expect(findClosed(sqlite, repoRoot)).toMatchObject({ rows: ['learning_gone'], files: { [file]: 'relic!' } });
});

test('a row on the list is not shared, whatever its file is', () => {
  seed({ id: 'learning_page', sourceFile: 'ψ/memory/learnings/2026-12-02_page.md', createdBy: 'indexer', content: 'a page' });
  storeClosed(sqlite, { rows: [], files: {} }); expect(noteInPrivateSpace(sqlite, 'learning_page')).toBe(false);
  storeClosed(sqlite, { rows: ['learning_page'], files: {} }); expect(noteInPrivateSpace(sqlite, 'learning_page')).toBe(true);
});

test('another list, and the kept globe goes; a list that took long does not replace a newer one; two in one moment are two', async () => {
  seed({ id: 'learning_rowanword', sourceFile: 'ψ/memory/learnings/rowanword.md', createdBy: 'indexer' });
  storeClosed(sqlite, { rows: [], files: {} });
  expect(await map3dBody('default')).toContain('rowanword');
  for (let i = 0; i < 100 && !map3dKept(sqlite.filename, 'default'); i++) await Bun.sleep(20);
  const since = closedSince(sqlite);
  storeClosed(sqlite, { rows: ['learning_rowanword'], files: { 'ψ/memory/learnings/rowanword.md': '' } });
  expect([map3dKept(sqlite.filename, 'default'), (await map3dBody('default')).includes('rowanword')]).toEqual([false, false]);
  storeClosed(sqlite, { rows: [], files: {} }, since); // looked before the one above was stored
  expect(isClosed('ψ/memory/learnings/rowanword.md')).toBe(true);
  storeClosed(sqlite, { rows: [], files: {} }, closedSince(sqlite));
  expect(isClosed('ψ/memory/learnings/rowanword.md')).toBe(false);

  const clock = spyOn(Date, 'now').mockReturnValue(closedSince(sqlite) + 5), other = new Database(dbPath), there = () => [...closedFiles(other, [fileOf('learning_a'), fileOf('learning_b')], 'default')];
  try {
    storeClosed(sqlite, { rows: [], files: { [fileOf('learning_a')]: '' } }); expect(isClosed(fileOf('learning_a'))).toBe(true);
    sqlite.exec("DELETE FROM settings WHERE key = 'private_closed_notes'");
    storeClosed(sqlite, { rows: [], files: { [fileOf('learning_b')]: '' } });
    expect([isClosed(fileOf('learning_a')), isClosed(fileOf('learning_b'))]).toEqual([false, true]);
    expect(there()).toEqual([fileOf('learning_b')]); // another process has read this one
    storeClosed(sqlite, { rows: [], files: { [fileOf('learning_a')]: '' } });
    expect(there()).toEqual([fileOf('learning_a')]);
  } finally { clock.mockRestore(); other.close(); }
});
