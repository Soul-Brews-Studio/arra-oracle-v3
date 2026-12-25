/** A git clone is somebody's program: only its ψ is read, all of it when it is named; a folder of notes that becomes a clone goes on being read. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { known, linesBelow } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('clone'), names = () => Object.keys(known(here.root)).sort();
const clone = (at: string) => { here.put(`${at}/.git/HEAD`, 'ref\n'); here.put(`${at}/docs/start.md`, `How ${path.basename(at)} starts.\n`); };

test('of a clone only its ψ, also when that is a link into a vault, and each place once', async () => {
  clone('code/github.com/boats/ferry');
  here.put('code/github.com/boats/ferry/ψ/memory/engine.md', 'The engine needs oil every May.\n');
  clone('code/github.com/boats/vault');
  here.put('code/github.com/boats/vault/github.com/boats/canoe/ψ/memory/paddle.md', 'The paddle hangs in the shed.\n');
  clone('code/github.com/boats/canoe');
  fs.symlinkSync(path.join(here.home, 'code/github.com/boats/vault/github.com/boats/canoe/ψ'), path.join(here.home, 'code/github.com/boats/canoe/ψ'));
  const { out } = await here.arra(['code']);
  expect(out).toContain('Read ~/code: 2 notes.');
  expect(linesBelow(out, 'Not read:')).toEqual([
    '3 git clones, like github.com/boats/canoe (of a clone only its ψ, where notes lie; name one for all of it)',
  ]);
  const boats = 'mine/code/github.com/boats';
  expect(names()).toEqual([`${boats}/ferry/ψ/memory/engine.md`, `${boats}/vault/github.com/boats/canoe/ψ/memory/paddle.md`]);
});

test('one that is named is read as a whole', async () => {
  const { out } = await here.arra(['code/github.com/boats/ferry']);
  expect(out).toContain('Read ~/code/github.com/boats/ferry: 2 notes.');
  expect(names()).toContain('mine/ferry/ψ/memory/engine.md');
  expect(names()).not.toContain('mine/code/github.com/boats/ferry/ψ/memory/engine.md');
  expect((await here.arra(['how', 'ferry', 'starts'])).out).toContain('How ferry starts.');
});

test('a folder of notes whose versions somebody begins to keep goes on being read', async () => {
  here.put('notes/diary/one.md', 'The sea was calm.\n');
  await here.arra(['notes']);
  here.put('notes/diary/.git/HEAD', 'ref\n');
  here.put('notes/diary/two.md', 'The sea was wild.\n');
  const { out } = await here.arra(['sea', 'wild']);
  expect(out).toContain('(1 new or changed note in ~/notes)');
  expect(out).not.toContain('gone');
  expect(names()).toContain('mine/notes/diary/two.md');
});
