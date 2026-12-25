/** `arra again` says of a note that it is gone when it is, and never of one that is still known: under another name, or behind a door that is shut now. */
import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';
import { change, dataDir, notesIn } from '@tests/_support/own-index.ts';

async function reading(name: string, ...folders: Array<[folder: string, ducks: number]>): Promise<OwnArra> {
  const own = ownArra(`gone-${name}`);
  for (const [folder, ducks] of folders) {
    for (let n = 1; n <= ducks; n++) own.put(`${folder}/${folder}${n}.md`, `Duck ${n} of ${folder} lays ${n + 3} eggs.\n`);
    await own.arra([folder]);
  }
  return own;
}
/** Runs it, and gives the lines below the first one: what is not in the new index, or not as it could be. */
async function reasons(own: OwnArra): Promise<string[]> {
  const { code, out } = await own.arra(['again']);
  expect([code, out.split('\n')[0]]).toEqual([0, expect.stringMatching(/^I read your files again and made a new index: /)]);
  return out.split('\n').filter((line) => /^ {3}(?!arra )/.test(line)).map((line) => line.trim());
}
const putAside = (own: OwnArra) => [...new Bun.Glob('put-aside/*/**').scanSync(dataDir(own))].map((file) => path.basename(file));

describe('nothing is gone when', () => {
  test('a file has another place now', async () => {
    const own = await reading('moved', ['notes', 4]);
    fs.mkdirSync(path.join(own.home, 'notes/deep'));
    fs.renameSync(path.join(own.home, 'notes/notes2.md'), path.join(own.home, 'notes/deep/second.md'));
    expect(await reasons(own)).toEqual([]);
    expect(notesIn(own)).toEqual(['notes1.md', 'notes3.md', 'notes4.md', 'second.md']);
  });

  test('the person wrote in a file that an agent made', async () => {
    const own = await reading('edited', ['notes', 1]), name = 'ψ/memory/learnings/2026-12-20_boat.md', file = own.put(`arra/${name}`, 'The boat is blue.\n');
    await own.arra([]);
    change(own, `UPDATE oracle_documents SET created_by = 'oracle_learn', source_file = '${name}', indexed_at = 1000 WHERE source_file LIKE '%/${name}'`);
    fs.writeFileSync(file, 'The boat is blue and has a new sail.\n');
    expect(await reasons(own)).toEqual([]);
    expect((await own.arra(['what', 'has', 'a', 'new', 'sail'])).out).toContain('The boat is blue and has a new sail.');
  });

  test('a ψ got a folder of a private space that this shell does not name: what was read there before stays known', async () => {
    const own = await reading('closed', ['notes', 2]);
    own.put('notes/boats/ψ/boat.md', 'The boat is blue.\n');
    await own.arra([]);
    own.put('notes/boats/ψ/tenants/hers/.gitignore', '*\n');
    expect(await reasons(own)).toEqual(['1 file or folder in ~/notes I do not read. Which, and why: arra ~/notes']);
    expect(notesIn(own)).toEqual(['boat.md', 'notes1.md', 'notes2.md']);
  });

  for (const [what, ducks] of [['few', 2], ['most', 9]] as const) {
    test(`${what} of the notes lie in a folder that may not be opened now: they stay known, and that is said`, async () => {
      const own = await reading(`shut-${what}`, ['notes', 4], ['shed', ducks]), shed = path.join(own.home, 'shed');
      fs.chmodSync(shed, 0);
      const said = [`I may not open ~/shed now. I still know its ${ducks} notes. What helps: arra ~/shed`];
      try { expect(await reasons(own)).toEqual(said); } finally { fs.chmodSync(shed, 0o700); }
      expect(notesIn(own)).toHaveLength(4 + ducks);
      expect(putAside(own)).toEqual([]);
    });
  }
});

test('two said the same: one moved, the other is gone', async () => {
  const own = await reading('same', ['notes', 5]), at = (name: string) => path.join(own.home, name);
  own.put('notes/twin.md', 'Duck 1 of notes lays 4 eggs.\n');
  await own.arra([]);
  fs.renameSync(at('notes/notes1.md'), at('notes/first.md'));
  fs.renameSync(at('notes/twin.md'), at('twin.md'));
  expect(await reasons(own)).toEqual([expect.stringMatching(/^1 file is gone \(~\/notes\/(?:notes1|twin)\.md\)\. I kept the words in ~\/arra\//)]);
  expect(putAside(own)).toHaveLength(1);
});
