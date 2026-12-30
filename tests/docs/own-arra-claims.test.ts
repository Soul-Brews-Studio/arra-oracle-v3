/** docs/OWN-ARRA.md is true: every line of its table of words is heard as what its row says, and the files it names for programmers are there. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { hear, PACKED } from '@/own/hear.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const page = fs.readFileSync('docs/OWN-ARRA.md', 'utf8');
const section = (title: string) => page.split(/^## /m).find((part) => part.startsWith(`${title}\n`))!;
const rowsOf = (title: string) => section(title).split('\n').filter((line) => line.startsWith('| `')).map((line) => line.split(' | ')[0]!);
const inTicks = (text: string) => [...text.matchAll(/`([^`]+)`/g)].map((one) => one[1]!);

/** What each row of the table is about, from top to bottom. */
const ROWS = ['state', 'read', 'ask', 'tell', 'forget that', 'forget', 'again', 'pack', 'friend', 'help'];

test('the table of words', () => {
  const home = tempDir('own-arra-claims-'), brought = path.join(home, `notes${PACKED}`);
  fs.mkdirSync(path.join(home, 'notes'));
  fs.writeFileSync(brought, 'x');
  const heard = rowsOf('The words').map((row) => inTicks(row).map((line) => {
    const words = Bun.spawnSync(['sh', '-c', `printf '%s ' ${line.replace('<file>', brought).replace(/^arra ?/, '')}`], { env: { HOME: home } });
    return hear(words.stdout.toString(), { cwd: home, home }).do;
  }));
  expect(heard.map((all) => all[0]!)).toEqual(ROWS);
  for (const all of heard) expect([['pack', 'take'], [all[0]]].map(String)).toContain(String([...new Set(all)]));
});

test('the files for programmers', () => {
  let folder = ''; // a name without one lies beside the name before it
  const files = rowsOf('For programmers').flatMap(inTicks).map((name) => {
    if (name.includes('/')) folder = path.dirname(name);
    return name.includes('/') ? name : `${folder}/${name}`;
  });
  expect(files.length).toBeGreaterThan(25);
  expect(files.filter((file) => !fs.existsSync(file))).toEqual([]);
});
