/** A reading that is killed goes on where it was, and two windows of arra do not read the same files twice. */
import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import path from 'node:path';
import { known, meant, stateOf } from '@tests/_support/notes-on-disk.ts';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const MANY = 1500, embedder = madeUpEmbedder(), here = ownArra('stopped', { embedder: embedder.url });
afterAll(() => embedder.stop());
for (let i = 1; i <= MANY; i++) here.put(`notes/${i % 9}/boat${i}.md`, `Boat number ${i} was painted by family ${i * 3} of the river.\n`);
const folder = path.join(here.home, 'notes');

/** `arra` runs itself once more for its own folder: both are ended, as when somebody pulls the plug. */
async function killWhen(words: string[], ready: () => boolean): Promise<void> {
  const run = here.start(words);
  while (!ready()) await Bun.sleep(3);
  const inner = Bun.spawnSync(['pgrep', '-P', String(run.pid)]).stdout.toString().split('\n').filter(Boolean).map(Number);
  for (const pid of [...inner, run.pid]) process.kill(pid, 'SIGKILL');
  await run.exited;
}
const rows = () => { try { return Object.keys(known(here.root)).length; } catch { return 0; } };

test('killed while it reads, and once more while it learns the meaning: the next one reads the rest, nothing twice', async () => {
  const before = stateOf(folder);
  await killWhen(['notes'], () => rows() >= 400);
  expect(rows()).toBeLessThan(MANY);
  embedder.slow = 60;
  await killWhen(['notes'], () => embedder.given.length >= 400);
  embedder.slow = 0;
  const { out } = await here.arra(['notes']);
  expect(out).toContain(`~/notes: ${MANY.toLocaleString('en-US')} notes`);
  expect(rows()).toBe(MANY);
  expect(new Set(await meant(here.root)).size).toBe(MANY);
  expect(await meant(here.root)).toHaveLength(MANY);
  expect(stateOf(folder)).toEqual(before);
}, 60_000);

test('while another window reads, a question is answered from what is known and says so; a reading waits for its turn', async () => {
  const turn = new Database(path.join(here.root, '.arra', 'own-reading.lock'));
  turn.exec('BEGIN EXCLUSIVE');
  here.put('notes/new.md', 'The heron nests on the old crane.\n');
  const { out } = await here.arra(['who', 'painted', 'boat', 'number', '17']);
  expect(out).toContain('(Another window of arra reads just now: what it has not read yet is missing here.)');
  expect(out).toContain('Boat number 17 was painted by family 51 of the river.');
  const reading = here.start(['notes']);
  await Bun.sleep(2500);
  expect(reading.exitCode).toBeNull();
  turn.close();
  expect(await new Response(reading.stdout).text()).toContain('(Another window of arra reads just now. I go on when it is done.)');
  expect(known(here.root)['mine/notes/new.md']).toBe('The heron nests on the old crane.');
}, 30_000);
