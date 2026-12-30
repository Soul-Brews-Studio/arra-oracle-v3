/** A file that did not arrive whole, was changed, or wants to write elsewhere is refused before anything is laid down. */
import { beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { known, packFrom, type Sent } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('bad'), at = (name: string) => path.join(here.home, `${name}.arra-notes`);
const good: Sent = {
  notes: { 'a.md': 'The harbour master is Wichai.\n', 'b.md': 'The bakery opens at five.\n' }, list: { madeAt: '2026-12-22T10:00:00.000Z' },
};
const words = (place: string) => (fs.statSync(place).isFile() ? fs.readFileSync(place, 'utf8') : '');
/** Every file that is there, but for the index itself, its lock and the packs, and what the index knows. */
const all = () => {
  const names = (fs.readdirSync(here.home, { recursive: true }) as string[]).sort();
  const files = names.filter((name) => !/\.arra-notes$|\.arra\/(?:oracle|own-reading)|\.refused$/.test(name));
  return { known: known(here.root), files: files.map((name) => [name, words(path.join(here.home, name))]) };
};
beforeAll(async () => {
  await here.arra([await packFrom(at('first'), { notes: { 'a.md': 'The harbour master is Somsak.\n', 'c.md': 'The cinema burned down.\n' } })]);
});

async function refused(file: string, why: string): Promise<void> {
  const before = all(), { out, code } = await here.arra([file]);
  expect(out).toContain(why);
  expect(out).toContain('Nothing was changed.');
  expect(code).toBe(1);
  expect(all()).toEqual(before);
}

test('cut off, wherever', async () => {
  const whole = fs.readFileSync(await packFrom(at('good'), good));
  for (const missing of [1, 8, 9, 60, Math.floor(whole.length / 2)]) {
    fs.writeFileSync(at('cut'), whole.subarray(0, whole.length - missing));
    await refused(at('cut'), 'That file did not arrive whole. Bring it here once more.');
  }
});

test('a note is not the one that was packed', async () => {
  await refused(await packFrom(at('spoiled'), { ...good, spoiled: ['b.md'] }), 'b.md is not as it was packed. Bring the file here once more.');
});

test('a name in it leads out of the folder, or to a hidden place', async () => {
  for (const name of ['../../../outside.md', '/tmp/outside.md', 'x/../../../../outside.md', '.arra/arra.md', 'x/.hidden.md', 'x//y.md']) {
    await refused(await packFrom(at('out'), { ...good, notes: { ...good.notes, [name]: 'Out.\n' } }), `A name in that file leads out of its folder: ${name}.`);
  }
});

test('something in it is no note', async () => {
  for (const name of ['run.sh', 'constructor', 'sub/Install.app']) {
    await refused(await packFrom(at('program'), { ...good, notes: { ...good.notes, [name]: 'echo\n' } }), 'That is no file of arra notes.');
  }
});

test('it was packed by a newer arra, or it is something else', async () => {
  await refused(await packFrom(at('newer'), { ...good, list: { format: 'arra-notes 2' as 'arra-notes 1' } }), 'That file was packed by a newer arra.');
  fs.writeFileSync(at('text'), 'I am a text.\n');
  await refused(at('text'), 'That is no file of arra notes.');
});

test('a machine or a folder with an odd name gets a plain one', async () => {
  const odd = { machine: '../../outside', folder: '../../outside', from: 'cccccccccccccccc' };
  const { out } = await here.arra([await packFrom(at('odd'), { ...good, list: odd })]), [, place] = /They lie in ~\/(\S+)\./.exec(out)!;
  expect(path.join(here.home, place!)).toStartWith(`${here.root}/from-`);
  expect(fs.readFileSync(path.join(here.home, place!, 'a.md'), 'utf8')).toBe(good.notes['a.md']!);
});

test('the good one is taken', async () => {
  expect((await here.arra([at('good')])).out).toContain('2 notes from m5: 1 new, 1 changed on m5.');
});
