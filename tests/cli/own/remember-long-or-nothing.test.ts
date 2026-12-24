/** Words that are easily lost before they are a file: a text longer than any name on a disk may be, and none at all. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { heardAs } from '@tests/_support/own-index.ts';

const LONG = 'The long letter speaks of ducks, geese and barns. '.repeat(400).trim();

test.skipIf(!heardAs(`remember ${LONG}`, 'tell'))('20,000 letters: all of them are kept, and found', async () => {
  const own = ownArra('long'), { code, out } = await own.arra(['remember', LONG]);
  const [, file] = /Kept\.\n {3}~\/(.+)\n/.exec(out) ?? [];
  expect(fs.readFileSync(path.join(own.home, file!), 'utf8')).toBe(`${LONG}\n`);
  expect(code).toBe(0);
  expect((await own.arra(['what', 'does', 'the', 'long', 'letter', 'speak', 'of'])).out).toContain('ducks, geese and barns');
});

test.skipIf(!heardAs('remember', 'tell'))('no words: it says how to type it, and keeps nothing', async () => {
  const own = ownArra('nothing-told');
  await own.arra(['remember', 'The ladder is red.']);
  for (const words of [[], ['   ']]) {
    const { code, out } = await own.arra(['remember', ...words]);
    expect(out).toBe('There were no words to keep. Type it like this: arra remember "The spare key is with Muai."\n');
    expect(code).toBe(1);
  }
  expect(fs.readdirSync(path.join(own.root, 'told'))).toHaveLength(1);
});
