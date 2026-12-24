// `realPlace` says where a path really is, and every guard of a read by path judges that place. The read itself opens the place the kernel finds. For a link the two
// are one place only when the link's words are read as the kernel reads them: a folder is entered before `..` leaves it again, so `d/..` is the folder ABOVE WHAT `d`
// LEADS TO and not the folder the link lies in. One row per way such words can be written.
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { mayOpen, realPlace } from '@/util/state-file.ts';

const box = fs.realpathSync.native(tempDir('real-place-'));
const here = path.join(box, 'served/notes'), far = path.join(box, 'elsewhere/deep'), kept = path.join(box, 'elsewhere/kept.md');
for (const dir of [here, far]) fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(kept, 'kept'); // the page the kernel opens
fs.writeFileSync(path.join(here, 'harmless.md'), 'harmless');
fs.symlinkSync(far, path.join(here, 'd')); // a folder link that leads out of the folder the link lies in
fs.symlinkSync('d', path.join(here, 'd2'));
fs.symlinkSync('harmless.md', path.join(here, 'kept.md')); // what the words name once `d/..` is taken away as text
let made = 0;
const link = (words: string): string => { const file = path.join(here, `link-${made += 1}.md`); fs.symlinkSync(words, file); return file; };

const OVER_A_FOLDER_LINK = ['d/../kept.md', './d/../kept.md', 'd//..//kept.md', 'd/./../kept.md', 'd2/../kept.md', '../notes/d/../kept.md', `${here}/d/../kept.md`, 'd/../deep/../kept.md', 'd/../../elsewhere/kept.md'];
test.each(OVER_A_FOLDER_LINK)('a link with the words %s is where the kernel opens it', (words) => {
  const file = link(words);
  expect(fs.readFileSync(file, 'utf-8')).toBe('kept');
  expect([realPlace(file), fs.realpathSync.native(file)]).toEqual([kept, kept]);
});

test('a link to such a link is that place too, and so is a path that is written with `d/..` in it', () => {
  expect(realPlace(link(path.basename(link('d/../kept.md'))))).toBe(kept);
  expect(realPlace(`${here}/d/../kept.md`)).toBe(kept);
  expect(realPlace(`${here}/d/../kept.md`)).toBe(fs.realpathSync.native(`${here}/d/../kept.md`));
});

test('words that name a folder are that folder', () => {
  for (const words of ['d/..', 'd/../', 'd/.', 'd', 'd2/../deep', '..', '.']) {
    const file = link(words);
    expect([words, realPlace(file)]).toEqual([words, fs.realpathSync.native(file)]);
  }
});

test('a link that stays where it is, is read as before', () => {
  for (const words of ['harmless.md', './harmless.md', '../notes/harmless.md', path.join(here, 'harmless.md'), 'kept.md']) {
    const file = link(words);
    expect([words, realPlace(file)]).toEqual([words, path.join(here, 'harmless.md')]);
  }
});

test('a state file behind such words is found by its folder, is not a page, and a name that only looks like the words is none', () => {
  const db = path.join(box, 'elsewhere/oracle.db');
  fs.writeFileSync(db, 'not a page');
  fs.symlinkSync('harmless.md', path.join(here, 'oracle.db'));
  const file = link('d/../oracle.db');
  expect(realPlace(file)).toBe(db);
  expect(realPlace(`${here}/d/../oracle.db`)).toBe(db);
  expect(mayOpen(file)).toBe(false);
  expect(mayOpen(link('harmless.md'))).toBe(true);
});

test('nothing there, or round and round: it throws, as before', () => {
  expect(() => realPlace(link('d/../not-there.md'))).toThrow();
  fs.symlinkSync('round-b.md', path.join(here, 'round-a.md')); fs.symlinkSync('round-a.md', path.join(here, 'round-b.md'));
  expect(() => realPlace(path.join(here, 'round-a.md'))).toThrow();
});
