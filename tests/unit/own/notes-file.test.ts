/** The file of a pack: what goes in comes out, name, day and bytes; and cut anywhere, it is refused. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { NotWhole, readNotesFile, writeNotesFile } from '@/own/notes-file.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const dir = tempDir('notes-file-'), file = path.join(dir, 'pack');
const notes = [
  { name: 'plain.md', bytes: Buffer.from('Plain.\n') },
  { name: 'nothing.md', bytes: Buffer.alloc(0) },
  { name: 'ψ/ทะเล/a name\nwith a line end.md', bytes: Buffer.from([0, 255, 10, 13, 0]) },
  { name: `${'long/'.repeat(60)}end.md`, bytes: Buffer.alloc(200_000, 'x') },
  { name: 'just 512.md', bytes: Buffer.alloc(512, 'y') },
];
async function read(place: string) {
  const out: Array<{ name: string; bytes: Buffer }> = [];
  for await (const { name, bytes } of readNotesFile(place)) out.push({ name, bytes: Buffer.from(bytes) });
  return out;
}

test('what goes in comes out', async () => {
  const out = writeNotesFile(file);
  for (const { name, bytes } of notes) await out.add(name, bytes, Date.UTC(2024, 4, 6));
  await out.end();
  expect(await read(file)).toEqual(notes);
});

test('cut after any byte it is not whole', async () => {
  const whole = fs.readFileSync(file), cut = path.join(dir, 'cut');
  for (let length = 2; length < whole.length; length++) {
    fs.writeFileSync(cut, whole.subarray(0, length));
    expect(await read(cut).then(() => 'taken', (error) => error)).toBeInstanceOf(NotWhole);
  }
});

test('one bit that changed on the way is seen', async () => {
  const whole = fs.readFileSync(file), spoiled = path.join(dir, 'spoiled');
  for (let i = 20; i < whole.length; i += 7) {
    const bytes = Buffer.from(whole);
    bytes[i]! ^= 1;
    fs.writeFileSync(spoiled, bytes);
    expect(await read(spoiled).then(() => 'taken', () => 'refused')).toBe('refused');
  }
});
