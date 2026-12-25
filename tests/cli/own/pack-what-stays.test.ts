/** What does not travel: what says that it is private, what seems to hold a key, links, and what is not read either. Each is said, with how many and why. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { linesBelow, wordsIn } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('stays'), packs = () => fs.readdirSync(here.home).filter((name) => name.endsWith('.arra-notes'));
const PRIVATE = {
  'afraid.md': '---\nprivate: true\n---\nI am afraid of the sea.\n',
  'love.md': '---\ntitle: x\ntags: [diary, private]\n---\nI am in love with the captain.\n',
  'thai.md': '---\nvisibility: ส่วนตัว\n---\nฉันกลัวทะเล\n',
};
const KEYS = {
  'weather.md': `The key of the weather service: sk-${'abcdefghij'.repeat(3)}\n`,
  'cloud.md': `aws_secret_access_key = ${'wJalrXUtnFEMI'}\n`,
  'login.md': `-----BEGIN OPENSSH ${'PRIVATE'} KEY-----\nabc\n`,
};
for (const [name, words] of Object.entries({ ...PRIVATE, ...KEYS })) here.put(`notes/${name}`, words);
here.put('notes/party.md', '---\nprivate: false\n---\nThe boat party is on Friday.\n');
here.put('notes/word.md', 'A private lesson costs 300 baht.\n');
here.put('notes/empty.md', '');
fs.symlinkSync(path.join(here.home, 'notes/word.md'), path.join(here.home, 'notes/linked.md'));

test('it says what stays, and none of it is in the file', async () => {
  const { out } = await here.arra(['pack', 'notes']), file = path.join(here.home, packs()[0]!);
  expect(out).toContain('2 notes of ~/notes');
  expect(linesBelow(out, 'Stays here:')).toEqual([
    '1 empty file: empty.md',
    '1 link: linked.md (I do not follow links: name the folder one leads to)',
    '3 notes that seem to hold a key, like cloud.md',
    '3 notes or folders that are private or of another space',
  ]);
  expect(wordsIn(file, ['boat party', 'private lesson'])).toHaveLength(2);
  expect(wordsIn(file, ['afraid', 'love', 'ฉันกลัวทะเล', 'thai.md', 'sk-abc', 'wJalr', 'OPENSSH', 'weather', 'linked', 'or of another space'])).toEqual([]);
});

test('a second one gets a name of its own, and what is left of one that was killed days ago goes', async () => {
  const half = path.join(here.home, 'notes-from-here-2026-01-02.arra-notes.part'), mine = path.join(here.home, 'mine.arra-notes.part');
  for (const place of [half, mine]) { fs.writeFileSync(place, 'half'); fs.utimesSync(place, 1_700_000_000, 1_700_000_000); }
  await here.arra(['pack', 'notes']);
  expect(packs()).toHaveLength(2);
  expect([fs.existsSync(half), fs.existsSync(mine)]).toEqual([false, true]);
});

test('what came from another machine is not sent on', async () => {
  await here.arra(['remember', 'the', 'lamp', 'is', 'green']);
  here.put('arra/from-m5/notes/far.md', 'Far away.\n');
  const { out } = await here.arra(['pack', here.root]);
  expect(out).toContain('1 note of ~/arra');
  expect(out).toContain('1 folder from another machine: from-m5 (what came from there is not sent on)');
});

test('nothing to pack, a file, the whole disk, no such folder: said, and nothing is made', async () => {
  here.put('empty/x.jpg', 'x');
  const before = packs().length, said = {
    empty: 'There is no note in ~/empty that can be packed.', 'notes/word.md': 'I pack folders, and ~/notes/word.md is a file. The folder it lies in: arra pack ~/notes\n',
    '/': 'That is the whole disk. Name a folder of notes, or your home: arra pack ~', './nowhere': 'There is no folder ~/nowhere.',
  };
  for (const [place, sentence] of Object.entries(said)) {
    const { out, code } = await here.arra(['pack', place]);
    expect(out).toContain(sentence);
    expect(code).toBe(1);
  }
  expect(packs()).toHaveLength(before);
});
