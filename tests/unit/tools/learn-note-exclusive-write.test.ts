// writeLearnNote, the one write of an oracle_learn note (vault and repo folder alike): it creates the file or fails,
// never writes over what is there. A name taken since it was picked gives the next place, with the text rendered for the
// new id; a name the caller chose is `File already exists`.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { defaultLearnLocation, writeLearnNote } from '@/tools/learn-identity.ts';

const dir = tempDir('arra-learn-write-');
const at = (name: string) => ({ id: `learning_${name}`, filePath: path.join(dir, `${name}.md`), sourceFileRel: `ψ/memory/learnings/${name}.md` });

test('a file that appeared at the name is kept and the note goes to the next place', () => {
  fs.writeFileSync(at('a').filePath, 'the other writer');
  const out = writeLearnNote(at('a'), (id) => `note ${id}`, () => at('a-2'));
  expect(out).toMatchObject({ ...at('a-2'), text: 'note learning_a-2' });
  expect(fs.readFileSync(at('a').filePath, 'utf-8')).toBe('the other writer');
  expect(fs.readFileSync(at('a-2').filePath, 'utf-8')).toBe('note learning_a-2');
});

test('a link that leads nowhere at the name is not followed', () => {
  const target = path.join(dir, 'target.md');
  fs.symlinkSync(target, at('b').filePath);
  writeLearnNote(at('b'), (id) => `note ${id}`, () => at('b-2'));
  expect(fs.existsSync(target)).toBe(false);
  expect(fs.existsSync(at('b-2').filePath)).toBe(true);
});

test('a name the caller chose that is taken throws File already exists and writes nothing', () => {
  fs.writeFileSync(at('c').filePath, 'kept');
  expect(() => writeLearnNote(at('c'), () => 'new')).toThrow('File already exists: c.md');
  expect(fs.readFileSync(at('c').filePath, 'utf-8')).toBe('kept');
});

test('the free-name probe counts a link that leads nowhere as taken, with and without a vault', () => {
  const vault = path.join(dir, 'vault');
  const folder = path.join(vault, 'p', 'ψ', 'memory', 'learnings');
  fs.mkdirSync(folder, { recursive: true });
  fs.symlinkSync(path.join(dir, 'nowhere.md'), path.join(folder, '2026-12-22_slug.md'));
  const place = defaultLearnLocation({ vaultRoot: vault, projectDir: 'p', dateStr: '2026-12-22', slug: 'slug' });
  expect(path.basename(place.filePath)).toBe('2026-12-22_slug-2.md');
  expect(place.id).toBe('learning_2026-12-22_slug-2');
});
