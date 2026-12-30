/** What arra prints for a person to type is typed as it stands: whatever a folder is called, the shell and arra's own prompt hear that folder. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import path from 'node:path';
import { placeOf } from '@/own/hear.ts';
import { typed } from '@/own/say.ts';

const HOME = '/Users/me', before = process.env.HOME;
beforeAll(() => { process.env.HOME = HOME; });
afterAll(() => { if (before === undefined) delete process.env.HOME; else process.env.HOME = before; });

const NAMES = ['notes', 'บันทึก', 'My Notes', "It's mine", 'He said "no"', '100$', '$HOME', 'a`date`b', 'back\\slash', 'wow!', 'a;b & (c) #1 *', 'Mobile Documents/com~apple~CloudDocs',
  'com~apple~CloudDocs', `both ' and " and $`, 'บันทึก "ของฉัน"', '~', '-notes'];
const SHELLS = ['sh', 'bash', 'zsh'].map((name) => Bun.which(name)).filter((shell) => shell !== null);

for (const shell of SHELLS) {
  test(`${path.basename(shell)} hears the folder that was meant`, () => {
    for (const name of NAMES) {
      for (const place of [path.join(HOME, name), path.join('/Volumes/A disk', name)]) {
        const { stdout } = Bun.spawnSync([shell, '-c', `printf %s ${typed(place)}`], { env: { HOME, PATH: process.env.PATH } });
        expect(stdout.toString()).toBe(place);
      }
    }
  });
}

test('and so does the prompt of arra', () => {
  for (const name of NAMES) {
    for (const place of [path.join(HOME, name), path.join('/Volumes/A disk', name)]) expect(placeOf(typed(place), '/', HOME)).toBe(place);
  }
});

test('a plain name stays plain', () => {
  expect(['notes', 'บันทึก', 'My Notes', '100$'].map((name) => typed(path.join(HOME, name)))).toEqual(['~/notes', '~/บันทึก', '"/Users/me/My Notes"', '~/100\\$']);
});
