/** On a long page some passage comes a little near to every question. It counts when it is really near, or when some piece of a note is. */
import { afterAll, expect, test } from 'bun:test';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const embedder = madeUpEmbedder();
afterAll(() => embedder.stop());
const PAGE = ['Copper lantern beside window broken since April.', 'Painters bring brushes, rollers, tape.', 'Nobody ordered bricks, gravel, cement.', 'Harbour ferries leave every morning.',
  'Uncle repairs bicycles behind school.', 'Farmers sell mangoes, papaya, garlic.', 'Musicians practise drums upstairs.', 'Students borrow maps, compasses, tents.'].join('\n\n');

test.each([
  ['copper lantern price receipt', 'I found no note about that.'],
  ['copper lantern window price receipt', 'I am not sure.'],
])('%s: %s', async (question, begins) => {
  const own = ownArra('far-page', { embedder: embedder.url });
  own.put('notes/things.md', `${PAGE}\n`);
  await own.arra(['notes']);
  const { out } = await own.arra([question]);
  expect(out).toContain('lantern');
  expect(out.startsWith(begins)).toBe(true);
}, 30_000);
