/** `forget <folder>`: its notes leave the index, its files stay as they are, and typing the printed line reads it again. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';
import { heardAs, look, notesIn, toType } from '@tests/_support/own-index.ts';

async function reading(name: string, folders: Record<string, Record<string, string>>): Promise<OwnArra> {
  const own = ownArra(name);
  for (const [folder, notes] of Object.entries(folders)) for (const [file, text] of Object.entries(notes)) own.put(`${folder}/${file}`, `${text}\n`);
  for (const folder of Object.keys(folders)) expect((await own.arra([folder])).code).toBe(0);
  return own;
}

const NAMESAKES = { 'a/notes': { 'kiln.md': 'The kiln fires at 1240 degrees.' }, 'b/notes': { 'boat.md': 'The boat is green.' } };

describe('forget a folder', () => {
  for (const folder of ['my notes', 'บันทึก ของฉัน']) {
    test(`${folder}: out, its files stay, and the printed line brings it back`, async () => {
      const own = await reading('forget-one', { [folder]: { 'rooster.md': 'The rooster is called Somsak.' } });
      const { code, out } = await own.type(`arra forget "${folder}"`);
      expect(out).toStartWith(`~/${folder} is out: 1 note less. Its files were not touched.\nTo bring it back:\n`);
      expect(code).toBe(0);
      expect(notesIn(own)).toEqual([]);
      expect(fs.readdirSync(path.join(own.home, folder))).toEqual(['rooster.md']);
      expect((await own.type(toType(out))).code).toBe(0);
      expect((await own.arra(['what', 'is', 'the', 'rooster', 'called'])).out).toContain('Somsak');
    });
  }

  test('two folders of one name: the one that was named goes, and the notes of the other are found, each once', async () => {
    const own = await reading('forget-namesake', NAMESAKES);
    expect((await own.arra(['forget', 'a/notes'])).out).toStartWith('~/a/notes is out: 1 note less.');
    expect(look<{ f: string }>(own, 'SELECT source_file AS f FROM oracle_documents')).toEqual([{ f: 'mine/b/notes/boat.md' }]); // its name stays what it was
    expect((await own.arra(['what', 'colour', 'is', 'the', 'boat'])).out).toContain('~/b/notes/boat.md');
    await own.arra(['a/notes']);
    expect((await own.arra(['how', 'hot', 'is', 'the', 'kiln'])).out).toContain('~/a/notes/kiln.md');
  });

  test('of two folders of one name the other is not there now: its notes stay', async () => {
    const own = await reading('forget-away-namesake', NAMESAKES);
    fs.renameSync(path.join(own.home, 'b'), path.join(own.home, 'unplugged'));
    expect((await own.arra(['forget', 'a/notes'])).out).toStartWith('~/a/notes is out: 1 note less.');
    expect(notesIn(own)).toEqual(['boat.md']);
  });

  test('a git clone that is read by itself, in a folder that passes clones over', async () => {
    const own = ownArra('forget-clone');
    own.put('code/well.md', 'The well is nine metres deep.\n');
    own.put('code/pump/.git/HEAD', 'ref: refs/heads/main\n');
    own.put('code/pump/pump.md', 'The pump runs at night.\n');
    for (const folder of ['code', 'code/pump']) expect((await own.arra([folder])).code).toBe(0);
    expect(notesIn(own)).toEqual(['pump.md', 'well.md']);
    expect((await own.arra(['forget', 'code/pump'])).out).toStartWith('~/code/pump is out: 1 note less.');
    expect(notesIn(own)).toEqual(['well.md']);
  });

  test('a folder inside a folder that is read whole: it says which one, and nothing goes', async () => {
    const own = await reading('forget-part', { big: { 'well.md': 'The well is nine metres deep.', 'old/roof.md': 'The old roof leaked in June.' } });
    const { code, out } = await own.arra(['forget', 'big/old']);
    expect(out).toBe('~/big/old lies in ~/big, which I read whole. Move it out, or leave out all of that:\n   arra forget ~/big\n');
    expect(code).toBe(1);
    expect(notesIn(own)).toEqual(['roof.md', 'well.md']);
  });

  test('a folder whose disk is not there: its words are kept as files, and the folder can come back', async () => {
    const own = await reading('forget-away', { stick: { 'well.md': 'The well is nine metres deep.' } });
    fs.renameSync(path.join(own.home, 'stick'), path.join(own.home, 'unplugged'));
    const { code, out } = await own.arra(['forget', path.join(own.home, 'stick')]);
    expect(out).toContain('~/stick is out: 1 note less. Its files were not touched.\n   1 file is not there now. I kept the words in ~/arra/.arra/put-aside/');
    expect(code).toBe(0);
    const [kept] = [...new Bun.Glob('*/stick/well.md').scanSync(path.join(own.root, '.arra/put-aside'))];
    expect(fs.readFileSync(path.join(own.root, '.arra/put-aside', kept!), 'utf8')).toBe('The well is nine metres deep.\n');
    fs.renameSync(path.join(own.home, 'unplugged'), path.join(own.home, 'stick'));
    await own.type(toType(out));
    expect((await own.arra(['how', 'deep', 'is', 'the', 'well'])).out).toContain('nine metres');
  });

  test.skipIf(!heardAs('forget ~/my stick', 'forget'))('a folder with a space in its name whose disk is not there', async () => {
    const own = await reading('forget-away-space', { 'my stick': { 'well.md': 'The well is nine metres deep.' } });
    fs.renameSync(path.join(own.home, 'my stick'), path.join(own.home, 'unplugged'));
    const { code, out } = await own.type('arra forget "$HOME/my stick"');
    expect(out).toContain('~/my stick is out: 1 note less. Its files were not touched.\n   1 file is not there now.');
    expect(code).toBe(0);
  });

  test('a folder that may not be opened now goes too, and none of its files is said to be missing', async () => {
    const own = await reading('forget-shut', { shed: { 'well.md': 'The well is nine metres deep.' } }), shed = path.join(own.home, 'shed');
    fs.chmodSync(shed, 0);
    const { out } = await own.arra(['forget', 'shed']);
    fs.chmodSync(shed, 0o700);
    expect(out).toBe('~/shed is out: 1 note less. Its files were not touched.\nTo bring it back:\n   arra ~/shed\n');
    expect(notesIn(own)).toEqual([]);
  });

  test('my own folder, and one I do not read', async () => {
    const own = await reading('forget-own', { notes: { 'well.md': 'The well is nine metres deep.' } });
    expect((await own.arra(['forget', 'arra'])).out).toStartWith('~/arra is where I keep what I am told, so I always read it.');
    const { code, out } = await own.arra(['forget', '~/nowhere']);
    expect(out).toBe('I do not read ~/nowhere. My folders: ~/arra, ~/notes.\n');
    expect(code).toBe(1);
    expect(notesIn(own)).toEqual(['well.md']);
  });
});
