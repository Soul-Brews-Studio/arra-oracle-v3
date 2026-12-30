// What the second review found beside the four rules: default's own twin of a private trace file, a name that stays in a
// trace of default, one file the disk refuses, two rows of one file, a set-aside file that was edited, a backup in a repo.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { found, reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, count, dbMod, exists, fileOf, move, oldNote, oldTrace, own, read, repoRoot, root, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { setAside } from '@/cli/notes/take-away.ts';
import { hiddenFiles } from '@/vault/space-files.ts';

const { sqlite } = dbMod, locked = path.join(repoRoot, 'ψ/memory/learnings/sub');
beforeEach(clear);
afterEach(() => { if (fs.existsSync(locked)) fs.chmodSync(locked, 0o755); });

test('the same question and finding in two spaces: after the move default still has its own trace file, also after an index run', async () => {
  const mine = 'ψ/memory/learnings/2026-12-05_trace-elm.md', theirs = 'ψ/memory/learnings/2026-12-05_trace-elm-2.md';
  oldTrace('own', 'default', [mine], { writes: mine, text: 'elm lantern' });
  oldTrace('other', 'relic', [theirs]);
  sqlite.query("UPDATE trace_log SET query = (SELECT query FROM trace_log WHERE trace_id = 'own')").run();
  write(theirs, read(mine));
  await reindex();
  expect(move()).toMatchObject({ moved: 1 });
  expect([exists(mine), exists(theirs)]).toEqual([true, false]);
  expect(hiddenFiles(sqlite, [mine], 'default').size).toBe(0);
  await reindex();
  expect(found('lantern', 'default').length).toBeGreaterThan(0);
});

test('a trace of default that found the file loses the entry, not the others; a trace of the note\'s space keeps it', () => {
  const file = oldNote('learning_2026-12-03_mossgate');
  oldTrace('d', 'default', []); oldTrace('r', 'relic', []);
  sqlite.query('UPDATE trace_log SET found_files = ?').run(JSON.stringify([{ path: file, type: 'learning' }, { path: 'ψ/memory/open.md', type: 'learning' }]));
  move();
  const files = (id: string) => JSON.parse((sqlite.query('SELECT found_files AS f FROM trace_log WHERE trace_id = ?').get(id) as { f: string }).f).length;
  expect([files('d'), files('r')]).toEqual([1, 2]);
});

test('a folder nobody may write to: its file is named as not moved, the others are moved, and the next run finishes it', () => {
  const id = 'learning_2026-12-02_first', file = 'ψ/memory/learnings/sub/2026-12-02_first.md';
  seed({ id, sourceFile: file, createdBy: 'oracle_learn', content: 'first words', file: true }); own(id);
  oldNote('learning_2026-12-09_later');
  fs.chmodSync(locked, 0o555);
  expect(move()).toMatchObject({ moved: 1, failed: [expect.stringContaining('EACCES')] });
  expect(exists(file)).toBe(true);
  expect(countPrivateLeft(sqlite, repoRoot).files).toBe(1);
  fs.chmodSync(locked, 0o755);
  expect(move()).toMatchObject({ finished: 1, failed: [] });
  expect(exists(file)).toBe(false);
});

test('two rows of the space name one file in two spellings: both follow it', () => {
  const dir = 'ψ/memory/learnings/', words = 'the elm words\n';
  seed({ id: 'learning_2026-12-03_Elm', sourceFile: `${dir}2026-12-03_Elm.md`, createdBy: 'oracle_learn', content: words, file: true }); own('learning_2026-12-03_Elm');
  if (!exists(`${dir}2026-12-03_elm.md`)) return; // this disk keeps the two apart
  seed({ id: 'learning_2026-12-03_elm', sourceFile: `${dir}2026-12-03_elm.md`, createdBy: 'oracle_learn', content: words }); own('learning_2026-12-03_elm');
  expect(move()).toMatchObject({ moved: 1, failed: [] });
  expect(sourceOf('learning_2026-12-03_elm')).toBe(sourceOf('learning_2026-12-03_Elm'));
  expect(exists(sourceOf('learning_2026-12-03_elm')!)).toBe(true);
});

test('a file that was kept aside and edited since is not taken for the same text', () => {
  const file = write('ψ/x.md', 'one\n'), kept = setAside(file);
  fs.writeFileSync(kept, 'one, edited\n');
  fs.writeFileSync(file, 'one\n');
  const second = setAside(file);
  expect([fs.readFileSync(kept, 'utf-8'), fs.readFileSync(second, 'utf-8')]).toEqual(['one, edited\n', 'one\n']);
  fs.unlinkSync(kept); fs.unlinkSync(second);
});

test('a backup in a git repo is refused: a later commit would take the private text along', () => {
  oldNote('learning_2026-12-03_mossgate');
  const repo = path.join(root, 'some-repo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  expect(() => move(undefined, { backup: path.join(repo, 'deep/backup') })).toThrow('git repo');
  expect(count().notes).toBe(1);
});

test('a private note another space\'s trace names too is not certain', () => {
  const file = 'ψ/memory/learnings/2026-12-05_trace-both.md';
  seed({ id: 'learning_2026-12-05_trace-both', sourceFile: file, createdBy: 'oracle_learn', content: 'the words', file: true }); own('learning_2026-12-05_trace-both');
  oldTrace('c', 'cedar', [file]);
  expect(count()).toMatchObject({ notes: 0, unsure: 1 });
});
