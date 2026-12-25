/** The road of notes from one machine to another: `arra pack` there, where no arra needs to be, `arra <file>` here. Byte for byte, each with its day. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { stateOf } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const there = ownArra('pack-there'), here = ownArra('pack-here'), code = path.join(there.home, 'Code'), DAY = new Date('2023-11-15T09:30:00Z');
const notes: Record<string, string | Buffer> = {
  'github.com/boats/ferry/ψ/memory/engine.md': 'The ferry engine needs oil every May.\n',
  'github.com/boats/harbour/ψ/tides.md': 'High tide is at nine.\r\nLow tide is at three.\r\n',
  'papers/café.txt': Buffer.from('Le café près du port ferme à minuit.\n', 'latin1'),
  ['papers/น้ำต้นไม้.md'.normalize('NFD')]: 'รดน้ำต้นไม้วันเว้นวัน\n',
  [`papers/${'a name that goes on and on '.repeat(6)}.md`]: 'The longest rope is on the pier.',
};
for (const [name, words] of Object.entries(notes)) {
  there.put(`Code/${name}`, '');
  fs.writeFileSync(path.join(code, name), words);
  fs.utimesSync(path.join(code, name), DAY, DAY);
}
for (const clone of ['ferry', 'harbour']) there.put(`Code/github.com/boats/${clone}/.git/HEAD`, 'ref\n');
let packed = '';

test('packed over there: one file, how to bring it, what to type here; nothing else is made and nothing is touched', async () => {
  const before = stateOf(code), { out, code: end } = await there.arra(['pack', 'Code']);
  const [, name] = /^~\/(\S+): 5 notes of ~\/Code, 1 KB\. Whoever has this file can read them\./m.exec(out)!;
  packed = path.join(there.home, name!);
  expect(out).toContain(`   scp ~/${name} other-mac:`);
  expect(out).toContain(`   arra ~/${name}`);
  expect(end).toBe(0);
  expect(stateOf(code)).toEqual(before);
  expect(fs.statSync(packed).mode & 0o777).toBe(0o600);
  expect(fs.existsSync(there.root)).toBe(false);
});

test('taken here: every note as it was, with its day, and found', async () => {
  const file = path.join(here.home, path.basename(packed));
  fs.copyFileSync(packed, file);
  const { out, code: end } = await here.arra([file]), [, folder] = /They lie in ~\/(\S+)\. With them I know 5 notes now\./.exec(out)!;
  expect(out).toContain(': 5 new.');
  expect(end).toBe(0);
  for (const [name, words] of Object.entries(notes)) {
    const at = path.join(here.home, folder!, name);
    expect(fs.readFileSync(at)).toEqual(Buffer.from(words));
    expect(fs.statSync(at).mtime).toEqual(DAY);
  }
  const answer = (await here.arra(['ferry', 'engine', 'oil'])).out;
  expect(answer).toContain('The ferry engine needs oil every May.');
  expect(answer).toContain('engine.md, 15 November 2023');
});

test('anybody opens it without arra: it is an ordinary archive', () => {
  const into = path.join(here.home, 'opened');
  fs.mkdirSync(into);
  expect(Bun.spawnSync(['tar', '-xzf', packed, '-C', into]).exitCode).toBe(0);
  for (const [name, words] of Object.entries(notes)) expect(fs.readFileSync(path.join(into, name))).toEqual(Buffer.from(words));
  expect(JSON.parse(fs.readFileSync(path.join(into, 'arra-notes.json'), 'utf8')).notes).toHaveLength(5);
});
