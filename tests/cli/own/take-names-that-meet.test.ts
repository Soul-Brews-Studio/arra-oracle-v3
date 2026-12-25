/** Names that another disk keeps apart and that of a Mac does not (capital letters, two spellings of one accent): every note has a file of its own. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { packFrom } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('meet');
const notes = {
  'Note.md': 'The big note.\n', 'note.md': 'The small note.\n', 'Sub/x.md': 'In the big folder.\n', 'sub/x.md': 'In the small folder.\n',
  ['café.md'.normalize('NFC')]: 'One spelling.\n', ['café.md'.normalize('NFD')]: 'The other spelling.\n',
};

test('each has a file of its own, and a second time all are known again', async () => {
  const file = await packFrom(path.join(here.home, 'meet.arra-notes'), { notes }), folder = path.join(here.root, 'from-m5/notes');
  const { out } = await here.arra([file]);
  expect(out).toContain('6 notes from m5: 6 new.');
  expect(out).toContain('3 notes got another name: for the disk of a Mac theirs is one that another note has, like note (2).md');
  const files = (fs.readdirSync(folder, { recursive: true }) as string[]).filter((name) => name.endsWith('.md'));
  expect(files.map((name) => fs.readFileSync(path.join(folder, name), 'utf8')).sort()).toEqual(Object.values(notes).sort());
  expect((await here.arra([file])).out).toContain('6 notes from m5: 6 already here.');
});
