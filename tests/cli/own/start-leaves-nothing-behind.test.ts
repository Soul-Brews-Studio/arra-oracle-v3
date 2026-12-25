/**
 * Looking costs nothing: until something is given to it, no file and no folder is made. The settings of the program create the data folder that is named when
 * they are read (src/config.ts), so they may only be read when it is known which arra is meant.
 */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('nothing-behind');
here.put('notes/a.md', 'The well is dry.\n');
/** Bun makes ~/Library/Caches on a Mac, for any program. */
const things = () => fs.readdirSync(here.home).filter((name) => name !== 'Library').sort();

const LINES = ['', 'help', '--help', '--version', 'where is the spare key', 'agian', 'remember', '~/nowhere', 'notes/a.md', 'pack ~/nowhere',
  'list', 'search key', 'config show', 'completions zsh', 'mcp --bogus', 'mcp notes/'];
test.each(LINES)('arra %s', async (line) => {
  await here.arra(line ? line.split(' ') : []);
  expect(things().filter((name) => name !== '.refused')).toEqual(['notes']);
});

test('arra pack ~/notes makes the one file, and no arra', async () => {
  expect((await here.arra(['pack', 'notes'])).code).toBe(0);
  const made = things().filter((name) => !['notes', '.refused'].includes(name));
  expect(made).toHaveLength(1);
  expect(made[0]).toEndWith('.arra-notes');
  expect(fs.readdirSync(path.join(here.home, 'notes'))).toEqual(['a.md']);
});
