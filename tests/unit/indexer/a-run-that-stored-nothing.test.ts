// To make the list of closed notes all rows are looked at. An appending run that took out and stored nothing leaves the list as it is, unless a row of its own is on it: the
// private note that closed that row may be gone since, and the owner who presses the button again does not wait for the next count.
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { call } from '@tests/_support/space-files-kit.ts';
import { clear, dbMod, read, repoRoot, root, runWithTenant, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { asBefore, headersOf, learnIn } from '@tests/_support/space-notes-kit.ts';
import { closedAmong, closedSince, findClosed, refreshClosed } from '@/indexer/closed-notes.ts';
import { removeDocuments } from '@/indexer/remove-documents.ts';
import { runOracleReindex } from '@/indexer/runner.ts';

const { sqlite } = dbMod, ALL = path.join(root, 'data/all-vaults'), PROJECT = path.join(ALL, 'github.com/acme/app'), NAME = 'ψ/memory/learnings/2026-12-20_page.md';
const lines = (what: string, n: number) => Array.from({ length: n }, (_, i) => `Line ${i} of the ${what} page tells how the tide of day ${i} was, and the keeper wrote it down with care.`).join('\n');
const put = (file: string, text: string, days = 0) => { const at = path.join(PROJECT, file), old = new Date(Date.now() - days * 86_400_000); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text); fs.utimesSync(at, old, old); };
const press = () => runWithTenant(undefined, () => runOracleReindex({ repoRoot: PROJECT, append: true, backup: false }));
const rows = (file = NAME) => (sqlite.query("SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = 'default' ORDER BY id").all(file) as Array<{ id: string }>).map(({ id }) => id);

beforeEach(() => { clear(); fs.rmSync(ALL, { recursive: true, force: true }); write('ψ/memory/learnings/2026-12-01_bread.md', 'a bread recipe\n'); });
afterAll(() => fs.rmSync(ALL, { recursive: true, force: true }));

test('a run of a project that has nothing new makes no new list, one that stores a page does', async () => {
  asBefore(await learnIn('relic', lines('harbour', 8)));
  put(NAME, `# A page\n\n${lines('garden', 5)}\n`);
  await press();
  const made = closedSince(sqlite);
  expect(made).toBeGreaterThan(0);
  await press(); await press();
  expect(closedSince(sqlite)).toBe(made);
  put(NAME, `# A page\n\n${lines('garden', 6)}\n`); await press();
  expect(closedSince(sqlite)).toBeGreaterThan(made);
});

test('a run of a project that has nothing new, and takes out what an older build made of a copy of a private note: the list it leaves names no row that is gone', async () => {
  const note = asBefore(await learnIn('relic', lines('harbour', 8))), copy = 'ψ/memory/learnings/2026-12-02_second.md';
  const onList = () => (JSON.parse((sqlite.query("SELECT value FROM settings WHERE key = 'private_closed_notes'").get() as { value: string }).value) as { rows: string[] }).rows;
  put(NAME, `# A page\n\n${lines('garden', 5)}\n`); await press();
  write(copy, read(sourceOf(note)!)); seed({ id: 'learning_2026-12-02_second', sourceFile: copy, createdBy: 'indexer', content: lines('harbour', 8) });
  sqlite.query('UPDATE oracle_documents SET created_at = ?1, updated_at = ?1, indexed_at = ?1 WHERE source_file = ?2').run(Date.now(), copy); // after the note
  refreshClosed(sqlite, repoRoot);
  const made = rows(copy);
  expect([made.length > 0, made.every((id) => onList().includes(id))]).toEqual([true, true]);
  await press();
  expect([rows(copy), onList().filter((id) => made.includes(id))]).toEqual([[], []]);
});

const relic = headersOf('relic'), other = 'the keeper of relic said something else altogether that day';
const GOES: Record<string, { act: (note: string) => Promise<unknown>; open: boolean }> = {
  'deleted with its tool, which keeps the row and the file': { act: (note) => call('DELETE', `/api/learn/${note}`, undefined, relic), open: false },
  'given other words, and its file still has them': { act: (note) => call('PATCH', `/api/doc/${note}`, { content: other }, relic), open: false },
  'given other words, and its file too': { act: async (note) => { write(sourceOf(note)!, `${other}\n`); return call('PATCH', `/api/doc/${note}`, { content: other }, relic); }, open: true },
  'replaced by another note': { act: async (note) => call('POST', '/api/supersede/document', { oldId: note, newId: await learnIn('relic', 'a newer note about the tides'), reason: 'newer' }, relic), open: false },
  'taken out, the row and the file': { act: async (note) => { fs.unlinkSync(path.join(repoRoot, sourceOf(note)!)); removeDocuments(dbMod, [note]); return { status: 200 }; }, open: true },
};
for (const [how, { act, open }] of Object.entries(GOES)) test(`the private note that closed a page is ${how}: the owner presses the button without touching the page, and it is ${open ? 'open' : 'still closed'}, as a full look says`, async () => {
  const note = asBefore(await learnIn('relic', lines('harbour', 8)));
  put(NAME, `# A page\n\n## Mine\n\n${lines('garden', 5)}\n\n## Said there\n\n${lines('harbour', 8)}\n`);
  await press();
  const ids = rows();
  expect([ids.length > 1, closedAmong(sqlite, ids).size]).toEqual([true, ids.length]);
  expect(await act(note)).toMatchObject({ status: 200 });
  await press();
  const full = findClosed(sqlite, repoRoot).rows.filter((id) => ids.includes(id)).sort();
  expect([rows(), [...closedAmong(sqlite, ids)].sort(), full]).toEqual([ids, open ? [] : ids, open ? [] : ids]);
});

test('what is closed by its name lies in the notes folder, also when a project has a link to it: a run of the project asks about an old hand-off that came since the last list', async () => {
  const file = 'ψ/inbox/handoff/2026-01-05_10-30_lantern.md', at = path.join(repoRoot, file), old = new Date('2026-02-01');
  write('ψ/inbox/handoff/2026-01-04_10-30_first.md', 'the first hand-off, which nobody has put a name on\n'); fs.utimesSync(path.join(repoRoot, 'ψ/inbox/handoff/2026-01-04_10-30_first.md'), old, old);
  put('ψ/memory/learnings/2026-12-21_plain.md', `# A page\n\n${lines('garden', 5)}\n`);
  fs.symlinkSync(path.join(repoRoot, 'ψ/inbox'), path.join(PROJECT, 'ψ/inbox'));
  refreshClosed(sqlite, repoRoot);
  write(file, 'an old hand-off about the lantern, which nobody has put a name on\n'); fs.utimesSync(at, old, old);
  await press();
  expect([rows(file).length, rows('ψ/memory/learnings/2026-12-21_plain.md').length > 0]).toEqual([0, true]);
});
