/** Is a place gone, or can it only not be seen? */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { isGone } from '@/own/note-places.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

test('a place is gone when nothing has its name, or its folder is a file now, and not when its folder may not be opened', () => {
  const dir = tempDir('is-gone-'), at = (name: string) => path.join(dir, name);
  fs.mkdirSync(at('shut'));
  for (const name of ['there.md', 'shut/in.md', 'file']) fs.writeFileSync(at(name), 'x');
  fs.chmodSync(at('shut'), 0);
  const said = ['there.md', 'away.md', 'file/in.md', 'shut/in.md'].map((name) => isGone(at(name)));
  fs.chmodSync(at('shut'), 0o700);
  expect(said).toEqual([false, true, true, false]);
});
