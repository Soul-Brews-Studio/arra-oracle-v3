/** A taking that is killed goes on when the same line is typed again: every note is laid down whole, none twice. */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { known, packFrom } from '@tests/_support/notes-on-disk.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const here = ownArra('take-stopped'), folder = path.join(here.root, 'from-m5/notes'), MANY = 4000;
const notes = Object.fromEntries(Array.from({ length: MANY }, (_, i) => [`${i % 10}/boat${i}.md`, `Boat number ${i} was painted by family ${i * 3}.\n`]));
const laid = () => (fs.existsSync(folder) ? (fs.readdirSync(folder, { recursive: true }) as string[]).filter((name) => name.endsWith('.md')) : []);

test('killed while the notes are laid down', async () => {
  const file = await packFrom(path.join(here.home, 'many.arra-notes'), { notes }), run = here.start([file]);
  while (!fs.existsSync(folder)) await Bun.sleep(1);
  const inner = Bun.spawnSync(['pgrep', '-P', String(run.pid)]).stdout.toString().split('\n').filter(Boolean).map(Number);
  for (const pid of [...inner, run.pid]) process.kill(pid, 'SIGKILL');
  await run.exited;
  for (const name of laid()) expect(fs.readFileSync(path.join(folder, name), 'utf8')).toBe(notes[name]!);
  expect((await here.arra([file])).out).toContain(`${MANY.toLocaleString('en-US')} notes from m5:`);
  expect(laid()).toHaveLength(MANY);
  expect(Object.keys(known(here.root))).toHaveLength(MANY);
  expect(fs.existsSync(path.join(here.root, '.arra/coming'))).toBe(false);
}, 60_000);
