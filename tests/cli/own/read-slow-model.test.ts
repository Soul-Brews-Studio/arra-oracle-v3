/** A question does not wait long for a slow model: it goes by words, says so, and the note gets its meaning when the model is quick again. */
import { afterAll, expect, test } from 'bun:test';
import { meant } from '@tests/_support/notes-on-disk.ts';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder(), here = ownArra('slow', { embedder: embedder.url });
afterAll(() => embedder.stop());
here.put('notes/key.md', 'The spare key hangs behind the ladder.\n');
const WAITS = '(1 note I find by the words only, so far. To read it for its meaning now: arra)';

test('a new note and a model that takes 20 s for each request', async () => {
  await here.arra(['notes']);
  embedder.slow = 20_000;
  here.put('notes/heron.md', 'The heron nests on the old crane.\n');
  for (let i = 0; i < 2; i++) {
    const start = performance.now(), { out } = await here.arra(['where', 'does', 'the', 'heron', 'nest']);
    expect(performance.now() - start).toBeLessThan(6000);
    expect(out).toContain(WAITS);
    expect(out).toContain('The heron nests on the old crane.');
  }
}, 30_000);

test('it is quick again: the next question gives the note its meaning, without `arra`', async () => {
  embedder.slow = 0;
  expect((await here.arra(['where', 'does', 'the', 'heron', 'nest'])).out).not.toContain('by the words only');
  expect(await meant(here.root)).toHaveLength(2);
});
