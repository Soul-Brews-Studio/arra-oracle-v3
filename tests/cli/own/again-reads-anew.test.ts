/** `arra again` reads every file anew, prints numbers that are true, says what is not in the new index and why, and loses nothing that only the index knew. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { change, look, notesIn } from '@tests/_support/own-index.ts';

const here = ownArra('again');
for (let n = 1; n <= 7; n++) here.put(`notes/${n > 4 ? 'deep/' : ''}duck${n}.md`, `Duck ${n} lays ${n * 3} eggs.\n`);
here.put('notes/photo.png', 'x');
here.put('notes/program/.git/HEAD', 'x');
here.put('notes/program/README.md', 'A program of somebody.\n');
here.put('stick/bees.md', 'The bees live behind the barn.\n');
const files = (...folders: string[]) => folders.reduce((sum, one) => sum + [...new Bun.Glob('**/*.{md,txt}').scanSync(path.join(here.home, one))]
  .filter((file) => !file.startsWith('program/')).length, 0);
const COLUMNS = 'usage_count AS usage, created_at AS since, superseded_by AS by, superseded_reason AS why';
const known = (file: string) => look<{ usage: number; since: number; by: string | null; why: string | null }>(here,
  `SELECT ${COLUMNS} FROM oracle_documents WHERE source_file LIKE '%/${file}'`)[0];

describe('again', () => {
  test('all files are read anew: the numbers are the ones a person counts', async () => {
    await here.arra(['notes']);
    await here.arra(['stick']);
    await here.arra(['remember', 'The spare key is with Muai.']);
    const before = files('notes', 'stick', 'arra/told');
    expect(before).toBe(9);
    fs.renameSync(path.join(here.home, 'notes/duck1.md'), path.join(here.home, 'duck1.md'));
    here.put('notes/new.md', 'The new pond is deep.\n');
    here.put('notes/newer.md', 'The newer pond is not.\n');
    const { code, out } = await here.arra(['again']);
    expect(out).toStartWith(`I read your files again and made a new index: ${files('notes', 'stick', 'arra/told')} notes, ${before} before, in `);
    expect(code).toBe(0);
    expect(notesIn(here)).toHaveLength(files('notes', 'stick', 'arra/told'));
    expect((await here.arra(['how', 'deep', 'is', 'the', 'new', 'pond'])).out).toContain('The new pond is deep.');
  });

  test('what is not in the new index is said, each with its reason', async () => {
    fs.renameSync(path.join(here.home, 'notes/duck2.md'), path.join(here.home, 'duck2.md'));
    fs.writeFileSync(path.join(here.home, 'notes/duck3.md'), '');
    fs.renameSync(path.join(here.home, 'stick'), path.join(here.home, 'unplugged'));
    const { out } = await here.arra(['again']), lines = out.split('\n').filter((line) => /^ {3}(?!arra )/.test(line)).map((line) => line.trim());
    expect(lines).toEqual([
      expect.stringMatching(/^1 file is gone \(~\/notes\/duck2\.md\)\. I kept the words in ~\/arra\/\.arra\/put-aside\/\d{4}-\d\d-\d\d$/),
      '1 file is no note any more (~/notes/duck3.md). The index of before still has the words.',
      '~/stick is not there now. I still know its 1 note.',
    ]);
    const [kept] = [...new Bun.Glob('*/notes/duck2.md').scanSync(path.join(here.root, '.arra/put-aside'))];
    expect(fs.readFileSync(path.join(here.root, '.arra/put-aside', kept!), 'utf8')).toBe('Duck 2 lays 6 eggs.\n');
    expect((await here.arra(['where', 'do', 'the', 'bees', 'live'])).out).toContain('behind the barn');
    fs.renameSync(path.join(here.home, 'unplugged'), path.join(here.home, 'stick'));
  });

  test('a file that may not be opened now: its note stays as it was, and that is said', async () => {
    const file = path.join(here.home, 'notes/deep/duck6.md'), before = known('duck6.md');
    fs.chmodSync(file, 0o000);
    const { code, out } = await here.arra(['again']);
    fs.chmodSync(file, 0o644);
    expect(out).toContain('1 file or folder in ~/notes I do not read. Which, and why: arra ~/notes');
    expect(code).toBe(0);
    expect(known('duck6.md')).toEqual(before);
    expect((await here.arra(['what', 'does', 'duck', '6', 'lay'])).out).toContain('Duck 6 lays');
  });

  test('what no file knows comes back: how often a note was used, since when it is known, what took its place', async () => {
    const id = (file: string) => `(SELECT id FROM oracle_documents WHERE source_file LIKE '%/${file}')`;
    change(here, `UPDATE oracle_documents SET usage_count = 41, created_at = 1000 WHERE id = ${id('duck5.md')};
      UPDATE oracle_documents SET superseded_by = ${id('duck6.md')}, superseded_at = 2000, superseded_reason = 'counted again' WHERE id = ${id('duck7.md')}`);
    const before = [known('duck5.md'), known('duck7.md')];
    expect((await here.arra(['again'])).code).toBe(0);
    expect([known('duck5.md'), known('duck7.md')]).toEqual(before);
    expect(known('duck5.md')).toMatchObject({ usage: 41, since: 1000, by: null });
    expect(known('duck7.md')!.why).toBe('counted again');
  });

  test('a note that never had a file stays, and so does what an agent keeps in other tables', async () => {
    change(here, `INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by)
      VALUES ('learning_nowhere', 'learning', 'ψ/memory/learnings/nowhere.md', '[]', 1, 1, 1, 'an agent');
      INSERT INTO oracle_fts (id, content, concepts) VALUES ('learning_nowhere', 'The pump needs oil each May.', '');
      INSERT INTO forum_threads (title, status, created_at, updated_at) VALUES ('The boat', 'active', 1, 1)`);
    expect((await here.arra(['again'])).code).toBe(0);
    expect(look(here, "SELECT id FROM oracle_documents WHERE id = 'learning_nowhere'")).toHaveLength(1);
    expect(look(here, 'SELECT title FROM forum_threads')).toEqual([{ title: 'The boat' }]);
    expect((await here.arra(['what', 'does', 'the', 'pump', 'need'])).out).toContain('The pump needs oil each May.');
  });
});
