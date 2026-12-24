/**
 * What replaced a note, as its file says it, and the row an index run makes of the file (src/indexer/replaced-notes.ts). Only a row that is new takes
 * the mark: what a person has said since in the database stands. A mark that cannot be followed stops no run, and its note is not current again.
 */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import path from 'node:path';
import { clear, dbMod, repoRoot, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { call } from '@tests/_support/space-files-kit.ts';
import { emptyDatabase, headers, learn, learnHttp, privateList, replace, run } from '@tests/_support/rebuild-kit.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { indexLearnFile } from '@/plugins/sdk/documents-index.ts';

const { sqlite } = dbMod;
beforeEach(() => { clear(); emptyDatabase(); privateList('quokka'); });
afterAll(() => privateList('quokka'));

const mark = (id: string) => sqlite.query('SELECT superseded_by AS "by", superseded_at IS NOT NULL AS "at", superseded_reason AS reason FROM oracle_documents WHERE id = ?').get(id) as { by: string | null; at: number; reason: string | null } | null;
const NOT = { by: null, at: 0, reason: null };
const NOTE = (id: string, by?: string) => `---\narra_id: ${id}\n${by ? `arra_superseded_by: ${by}\n` : ''}---\n\n# ${id}\n\nthe made-up words of ${id}\n`;
const file = (id: string, by?: string) => write(`ψ/memory/learnings/2026-12-01_${id}.md`, NOTE(id, by));
const count = async () => (await run()).filter((line) => /replaced by one that is not here/.test(line)).map((line) => line.split(' ')[0]);

test('a mark set over REST has no time: it comes back without one', async () => {
  const old = await learnHttp('default', 'the old lamp'), by = await learnHttp('default', 'the new lamp');
  await call('PUT', `/api/learn/${old}`, { supersededBy: by, supersededReason: 'brighter' }, headers('default'));
  const before = mark(old);
  expect(before).toEqual({ by, at: 0, reason: 'brighter' });
  emptyDatabase();
  await run();
  expect(mark(old)).toEqual(before);
});

test('a row that is there already keeps what it has: a mark in the file does not come over it, and is not counted', async () => {
  const id = await learn('default', 'a lamp'), other = await learn('default', 'another lamp');
  await replace('default', id, other, 'brighter');
  sqlite.query('UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL WHERE id = ?').run(id); // taken away while the file could not be written
  expect(await count()).toEqual([]);
  expect(mark(id)).toEqual(NOT);
  file('hand'); await run();
  const row = (sqlite.query("SELECT id FROM oracle_documents WHERE source_file LIKE '%_hand.md'").get() as { id: string }).id;
  file('hand', other); // the same for a row a run made
  expect(await count()).toEqual([]);
  expect(mark(row)).toEqual(NOT);
});

test('a person has named another successor since, and that one is gone: the run does not put the file\'s in its place', async () => {
  const id = await learn('default', 'a lamp'), first = await learn('default', 'the second lamp');
  await replace('default', id, first);
  sqlite.query("UPDATE oracle_documents SET superseded_by = 'the_third_lamp' WHERE id = ?").run(id);
  await run();
  expect(mark(id)!.by).toBe('the_third_lamp');
});

test('files that replace each other in a circle, and one that replaces itself: every one is marked, and no circle comes into the database', async () => {
  for (const [id, by] of [['ebb', 'tide'], ['tide', 'ebb'], ['a', 'b'], ['b', 'c'], ['c', 'a'], ['self', 'self']] as const) file(id, by);
  const row = () => Object.fromEntries(['a', 'b', 'c', 'ebb', 'tide', 'self'].map((id) => [id, mark(id)!]));
  const last = { by: null, at: 1, reason: null }, to = (by: string) => ({ by, at: 0, reason: null });
  for (const _ of [1, 2]) {
    await run();
    expect(row()).toEqual({ a: to('b'), b: to('c'), c: last, ebb: to('tide'), tide: last, self: last }); // the pointer that would close it is left out
  }
  file('into', 'ebb');
  await run(); // SQLite's own guard follows the pointers of the note it comes to: in a circle it would never end
  expect(mark('into')).toEqual(to('ebb'));
});

test('a name another space has is no successor here: the note keeps the mark, and the pointer stays in its space', async () => {
  seed({ id: 'theirs', sourceFile: 'plugin/x/theirs', createdBy: 'plugin:x' });
  sqlite.exec("UPDATE oracle_documents SET tenant_id = 'blue' WHERE id = 'theirs'");
  file('mine', 'theirs');
  await run();
  expect(mark('mine')).toEqual({ by: null, at: 1, reason: null });
});

test('the successor has sections now: the old note points to the first of them, whichever file comes first', async () => {
  const long = `the long lamp\n\n${Array.from({ length: 30 }, (_, i) => `Line ${i}: ${'made-up words fill the line. '.repeat(4)}\n`).join('\n')}\n## What was found\n\nIt burns.\n`;
  const by = await learn('default', long), olds = [await learn('default', 'a short lamp'), await learn('default', 'zinc, a short lamp too')]; // read before and after it
  for (const old of olds) await replace('default', old, by, 'longer');
  emptyDatabase();
  for (const _ of [1, 2]) {
    expect(await count()).toEqual([]);
    const sections = (sqlite.query('SELECT id FROM oracle_documents WHERE source_file LIKE ? ORDER BY id').all('%the-long-lamp%') as Array<{ id: string }>).map((row) => row.id);
    expect(sections[0]).toEndWith('_0__chunk_0');
    expect(olds.map(mark)).toEqual(olds.map(() => ({ by: sections[0]!, at: 1, reason: 'longer' })));
  }
});

test('a file a plugin puts into the index alone (documents.index) brings its mark for a new row, and not for one that is there', async () => {
  const by = await learn('default', 'the new lamp'), name = 'ψ/learn/acme/lamp.md', at = path.join(repoRoot, name);
  const put = (marked: boolean) => write(name, `---\ntitle: Lamp\n${marked ? `arra_superseded_by: ${by}\n` : ''}---\n\n# Lamp\n\nthe words of the old lamp\n`);
  put(false);
  const { ids } = await indexLearnFile(at);
  put(true);
  await indexLearnFile(at);
  expect(ids.map(mark)).toEqual(ids.map(() => NOT));
  sqlite.query('DELETE FROM oracle_documents WHERE source_file = ?').run(name);
  await indexLearnFile(at);
  expect(ids.map(mark)).toEqual(ids.map(() => ({ by, at: 0, reason: null })));
  expect(sourceOf(ids[0]!)).toBe(name);

  const blues = await learn('blue', 'the new lamp of blue'); // a named space's run has its own ids, and its own successor
  write(name, `---\ntitle: Lamp\narra_superseded_by: ${blues}\n---\n\n# Lamp\n\nthe words of the old lamp\n`);
  const copy = await runWithTenant('blue', () => indexLearnFile(at));
  expect([copy.ids.length > 0 && copy.ids.every((id) => id.startsWith('blue:')), ...copy.ids.map(mark)]).toEqual([true, ...copy.ids.map(() => ({ by: blues, at: 0, reason: null }))]);
});
