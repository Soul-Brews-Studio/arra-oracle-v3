/** A long reading shows how far it is on one line, for a person at a terminal. In a file or a pipe nothing of it stands. */
import { afterAll, expect, test } from 'bun:test';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder(), here = ownArra('terminal', { embedder: embedder.url }), other = ownArra('no-terminal', { embedder: embedder.url });
afterAll(() => embedder.stop());
for (const { put } of [here, other]) for (let i = 1; i <= 900; i++) put(`notes/${i % 9}/boat${i}.md`, `Boat number ${i} was painted by family ${i * 3}.\n`);

test('at a terminal', async () => {
  let shown = '';
  const run = here.start(['notes'], { terminal: { cols: 120, rows: 30, data: (_, bytes) => { shown += new TextDecoder().decode(bytes); } } });
  while (!shown.includes('I search by words and by meaning')) await Bun.sleep(10);
  run.terminal!.write('\x04'); // the end of what somebody types
  await run.exited;
  expect(shown).toContain('\r400 of 900 notes read');
  expect(shown).toMatch(/\r\d+ % understood/);
});

test('in a pipe', async () => {
  const { out, err } = await other.arra(['notes']);
  expect(out).toContain('Read ~/notes: 900 notes.');
  expect(out + err).not.toMatch(/notes read|understood|\r/);
});
