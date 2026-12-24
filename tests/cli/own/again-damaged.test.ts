/** A damaged index costs no note: it is put aside as it is, and a new one is made from the files, those an agent wrote too. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { change, dataDir, goBack, indexFile, look, notesIn } from '@tests/_support/own-index.ts';

function spoilPages(file: string, from: number, to: number): void {
  const open = fs.openSync(file, 'r+'), page = Buffer.alloc(4096, 'x');
  for (let n = from; n < to; n++) fs.writeSync(open, page, 0, page.length, n * page.length);
  fs.closeSync(open);
}
const KINDS: Array<[what: string, spoil: (file: string) => void]> = [
  ['the first page', (file) => spoilPages(file, 0, 1)],
  ['pages in the middle', (file) => spoilPages(file, 30, 60)], // nothing complains when it is opened: only a check of the whole file sees it
  ['cut short', (file) => fs.truncateSync(file, Math.floor(fs.statSync(file).size / 8192) * 4096)],
  ['empty', (file) => fs.truncateSync(file, 0)],
  ['no database at all', (file) => fs.writeFileSync(file, 'A letter to a friend, and no database at all.\n'.repeat(20))],
];

describe('a damaged index', () => {
  for (const [what, spoil] of KINDS) {
    test(`${what}: every note comes back from its file, and the damaged one is kept as it is`, async () => {
      const own = ownArra('damaged');
      own.put('notes/key.md', 'The spare key is with Muai.\n');
      await own.arra(['notes']);
      own.put('arra/ψ/memory/learnings/2026-12-20_pump.md', 'The pump needs oil each May.\n');
      await own.arra(['remember', 'The gate code is 4711.']);
      spoil(indexFile(own));
      const spoilt = fs.readFileSync(indexFile(own));

      const { code, out } = await own.type('arra again');
      expect(out).toStartWith('My index was damaged. I made a new one from your files: 3 notes, in ');
      const [, place] = /The damaged one lies in ~\/(\S+-damaged)\.\n$/.exec(out) ?? [];
      expect(code).toBe(0);
      if (spoilt.length) expect(fs.readFileSync(path.join(own.home, place!, 'oracle.db')).equals(spoilt)).toBe(true); // to look into an empty one fills it
      expect(notesIn(own)).toHaveLength(3);
      expect(look(own, 'PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }]);
      expect((await own.arra(['what', 'does', 'the', 'pump', 'need'])).out).toContain('The pump needs oil each May.');
      expect((await own.arra(['what', 'is', 'the', 'gate', 'code'])).out).toContain('The gate code is 4711.');
    });
  }

  // SQLite finds nothing wrong with these, and yet no question can be asked.
  const UNUSABLE = { 'a table is missing': 'DROP TABLE oracle_fts', 'it cannot be brought up to date': 'DELETE FROM __drizzle_migrations' };
  for (const [what, sql] of Object.entries(UNUSABLE)) {
    test(`${what}: a new one is made from the files too`, async () => {
      const own = ownArra('unusable');
      own.put('notes/key.md', 'The spare key is with Muai.\n');
      await own.arra(['notes']);
      change(own, sql);
      const { code, out } = await own.arra(['again']);
      expect(out).toStartWith('My index was damaged. I made a new one from your files: 1 note, in ');
      expect(code).toBe(0);
      expect((await own.arra(['who', 'has', 'the', 'spare', 'key'])).out).toContain('Muai');
    });
  }

  test('whoever meets such an index first is told of the way out', async () => {
    const own = ownArra('unusable-told');
    await own.arra(['remember', 'The spare key is with Muai.']);
    change(own, 'DROP TABLE oracle_fts');
    const { out } = await own.arra(['remember', 'The gate code is 4711.']);
    expect(out).toMatch(/^Kept\.\n.+\n\(I do not find it yet\. .+ If that stays so, type: arra again\)\n$/);
    expect((await own.arra(['again'])).code).toBe(0);
    expect((await own.arra(['what', 'is', 'the', 'gate', 'code'])).out).toContain('4711');
  });

  test('there is none any more: a new one is made, and nothing is said of an old one', async () => {
    const own = ownArra('no-index');
    own.put('notes/key.md', 'The spare key is with Muai.\n');
    await own.arra(['notes']);
    fs.renameSync(indexFile(own), path.join(own.home, 'taken.db'));
    const { out } = await own.arra(['again']);
    expect(out).toMatch(/^There was no index\. I made one from your files: 1 note, in \d+\.\d s\.\n$/);
    expect(fs.readdirSync(path.join(dataDir(own), 'before'))).toEqual([]);
  });

  test('going back never takes a damaged one, and works when the one in use is damaged', async () => {
    const own = ownArra('back-from-damage');
    own.put('notes/key.md', 'The spare key is with Muai.\n');
    await own.arra(['notes']);
    await own.arra(['again']);
    spoilPages(indexFile(own), 0, 1);
    const { code, out } = await goBack(own);
    expect(out).toMatch(/^I went back to the index I put aside .+: 1 note\.\n.+\nThe damaged one lies in ~\/arra\/\.arra\/before\/\S+-damaged\.\n$/);
    expect(code).toBe(0);
    expect((await own.arra(['who', 'has', 'the', 'spare', 'key'])).out).toContain('Muai');
    expect((await goBack(own)).out).toBe('I changed nothing. There is no index of before to go back to.\n');
  });

  test('going back to one that cannot be opened any more: it says which, and takes an older one when that is moved away', async () => {
    const own = ownArra('back-to-unusable'), before = path.join(dataDir(own), 'before');
    own.put('notes/key.md', 'The spare key is with Muai.\n');
    for (const words of [['notes'], ['again'], ['again']]) await own.arra(words);
    const [, newest] = fs.readdirSync(before).sort(), file = path.join(before, newest!);
    change(own, 'DROP TABLE oracle_fts', path.join(file, 'oracle.db'));
    const { code, out } = await goBack(own);
    expect(out).toBe(`I changed nothing. I cannot open ~/arra/.arra/before/${newest} any more. Move it away, and type this again for an older one.\n`);
    expect(code).toBe(1);
    fs.renameSync(file, path.join(own.home, 'moved-away'));
    expect((await goBack(own)).out).toStartWith('I went back to the index I put aside ');
  });
});
