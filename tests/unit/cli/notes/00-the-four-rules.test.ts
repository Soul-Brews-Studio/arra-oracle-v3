// The rules the move is accepted by. Certain and private: moved. Not certain: closed to every other space, counted, left where
// it is. Never 0 when it is not 0. Never a file of another space on its name alone, on any file system.
import { beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { oneFileForTwoSpellings } from '@tests/_support/disk.ts';
import { found, longText, reindex } from '@tests/_support/space-notes-kit.ts';
import { clear, count, dbMod, exists, fileOf, move, oldNote, oldTrace, own, plan, read, readFrom, readIn, repoRoot, seed, sourceOf, write } from '@tests/_support/move-notes-kit.ts';
import { countPrivateLeft } from '@/cli/notes/left-count.ts';
import { hiddenFiles } from '@/vault/space-files.ts';

const ID = 'learning_2026-12-03_mossgate', FILE = fileOf(ID);
const left = () => { const { copies, files, unsure = 0 } = countPrivateLeft(dbMod.sqlite, repoRoot); return copies + files + unsure; };
const closed = (file: string) => [undefined, 'default', 'cedar'].map((space) => hiddenFiles(dbMod.sqlite, [file], space).has(file));
const lastRow = (sql: string, ...params: Array<string | number>) => dbMod.sqlite.query(sql).run(...params);
beforeEach(clear);

test('1. certain and private is moved: a note with its text, one with its id in it, a trace\'s file', () => {
  oldNote(ID, 'the mossgate words\n');
  oldNote('learning_2026-12-04_edited', 'the first words\n');
  write(fileOf('learning_2026-12-04_edited'), '---\narra_id: learning_2026-12-04_edited\n---\n\nall new words, by hand\n');
  const trace = 'ψ/memory/learnings/2026-12-05_trace-elm.md';
  oldTrace('elm', 'relic', [trace], { writes: trace });
  expect(move()).toMatchObject({ moved: 3 });
  for (const file of [FILE, fileOf('learning_2026-12-04_edited'), trace]) expect([file, exists(file)]).toEqual([file, false]);
  expect(read(sourceOf('learning_2026-12-04_edited')!)).toContain('all new words, by hand');
  expect(left()).toBe(0);
});

const UNCERTAIN: Record<string, () => string> = {
  'edited by hand, no id in it': () => { oldNote(ID, longText('mossgate')); write(FILE, `${longText('mossgate')}\n\nmossgate again\n`); return FILE; },
  'a chosen id, edited': () => { const file = 'ψ/memory/learnings/plan.md'; seed({ id: 'my-plan', sourceFile: file, createdBy: 'plugin:x', content: 'mossgate plan' }); own('my-plan'); write(file, `${longText('mossgate')}`); return file; },
  'older than its row': () => { oldNote(ID, longText('mossgate')); lastRow('UPDATE oracle_documents SET created_at = ?', Date.now()); const old = new Date(Date.now() - 3_600_000); fs.utimesSync(path.join(repoRoot, FILE), old, old); return FILE; },
};
test.each(Object.entries(UNCERTAIN))('2. not certain (%s): closed to other spaces, not indexed, counted, left', async (_name, make) => {
  const file = make(), text = read(file);
  seed({ id: 'copy_0', sourceFile: file, createdBy: 'indexer', content: 'mossgate copy' }); // an old index run read it before
  expect(closed(file)).toEqual([true, true, true]);
  expect((await readFrom('default', 'copy_0')).content ?? '').not.toContain('lantern');
  await reindex();
  expect(found('mossgate', 'default')).toEqual([]);
  expect(count()).toMatchObject({ notes: 0, unsure: 1 });
  move();
  expect(read(file)).toBe(text);
  expect(left()).toBeGreaterThan(0);
});

const NOT_ZERO: Record<string, () => void> = {
  'a line of the journal that was cut': () => { write('ψ/tenants/relic/.moved-files.jsonl', '{"from":"ψ/memory/lear'); },
  'a cut line with a whole entry behind it': () => {
    oldNote(ID, 'the mossgate words\n');
    expect(() => move((step) => { if (step === 'remove') throw new Error('killed'); })).toThrow('killed');
    const file = 'ψ/tenants/relic/.moved-files.jsonl';
    write(file, `{"from":"ψ/memory/lear${read(file)}`);
    expect(count().finish).toBe(1); // the entry behind it is read
  },
  'a copy whose words are not all the note\'s': () => { oldNote(ID, 'the first mossgate line is long enough\nand more\n'); move(); seed({ id: `${ID}_0`, sourceFile: FILE, createdBy: 'indexer', content: 'the first mossgate line is long enough\nsomething else there\n' }); },
  'a folder that cannot be written': () => { oldNote(ID, 'the mossgate words\n'); },
};
test.each(Object.entries(NOT_ZERO))('3. never 0 when it is not 0: %s', (_name, make) => {
  expect(left()).toBe(0);
  make();
  expect(left()).toBeGreaterThan(0);
});

test('4a. never on the name alone: default wrote a new file under the name of a private note that is gone', () => {
  oldNote(ID, 'the mossgate words\n');
  write(FILE, 'default\'s own words, written by hand\n');
  expect(move().moved).toBe(0);
  expect(read(FILE)).toBe('default\'s own words, written by hand\n');
  expect(sourceOf(ID)).toBe(FILE);
});

test.skipIf(!oneFileForTwoSpellings).each([
  ['letter case', '2026-12-03_Elm.md', '2026-12-03_elm.md'],
  ['an accent in two spellings', '2026-12-03_caf\u00e9.md', '2026-12-03_cafe\u0301.md'],
])('4b. never on the name alone, on a disk that takes two spellings for one (%s)', async (_name, theirs, mine) => {
  const dir = 'ψ/memory/learnings/', id = `learning_${theirs.replace('.md', '')}`, ownId = `learning_${mine.replace('.md', '')}`;
  seed({ id, sourceFile: dir + theirs, createdBy: 'oracle_learn', content: 'the mossgate words\n' }); own(id); // its file is gone
  write(dir + mine, 'the mossgate words\n'); // written by hand, the very same words, no row yet
  expect(plan().files).toEqual([]);
  move();
  expect(fs.readdirSync(path.join(repoRoot, dir))).toEqual([mine]);
  seed({ id: ownId, sourceFile: dir + mine, createdBy: 'oracle_learn', content: 'the mossgate words\n', file: true }); // also with the very same words
  expect(plan().files).toEqual([]);
  move();
  expect(fs.readdirSync(path.join(repoRoot, dir))).toEqual([mine]);
  expect(sourceOf(ownId)).toBe(dir + mine);
  // One file on this disk, and a private tool's row names it: nothing proves it is default's. It stays where it is, closed and counted.
  expect([await readIn('default', ownId), await readIn('relic', id), plan().left.length]).toEqual(['', expect.stringContaining('mossgate'), 1]);
});
