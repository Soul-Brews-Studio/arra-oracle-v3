/** A page with many things on it: the one that was asked for is said, as if it were a note of its own, also when it is asked in the other language. */
import { afterAll, describe, expect, test } from 'bun:test';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';

const PAGE = `# House

- The plumber is Khun Sak, he comes on weekdays before noon and wants cash.
- The spare key is with Auntie Muai next door, she is up early.
- The dentist wants the old picture back when Ton goes there in May.
- The water meter stands behind the shed, the number is on its lid.
- The gate squeaks since the rain, oil it before the guests arrive.
- The mango tree belongs to the neighbour, but we may eat what falls down.
- The electrician said the old fuse box has to go this year.
`;
const embedder = madeUpEmbedder(), byMeaning = ownArra('page', { embedder: embedder.url }), byWords = ownArra('page-words');
afterAll(() => embedder.stop());

describe.each([['with an embedder', byMeaning], ['by words alone', byWords]] as const)('%s', (_, here) => {
  test('the line that says it, and only that', async () => {
    here.put('notes/2026-03-22 house.md', PAGE);
    here.put('notes/2026-03-23.md', 'The cat sleeps in the car when it rains.\n');
    await here.arra(['notes']);
    const { out } = await here.arra(['where is the spare key']);
    expect(out).toStartWith('The spare key is with Auntie Muai next door, she is up early.\n   ~/notes/2026-03-22 house.md, 22 March');
  });
});

test('a later page that says the same again in other words does not go before it', async () => {
  const again = 'The spare key: Auntie Muai next door showed Ton and Nid the hook where it hangs.';
  byMeaning.put('notes/2026-05-01 visit.md', `# Visit\n\n- ${again}\n- The bins go out on Monday evening, the blue one first.\n`);
  await byMeaning.arra(['notes']);
  const { out } = await byMeaning.arra(['where is the spare key']);
  expect(out).toStartWith('The spare key is with Auntie Muai next door, she is up early.\n   ~/notes/2026-03-22 house.md, 22 March');
  expect(out).not.toContain('Before that');
});

test('asked in Thai it is found on the English page', async () => {
  const { out } = await byMeaning.arra(['กุญแจสำรองอยู่ไหน']);
  expect(out).not.toContain('I found no note');
  expect(out.split('\n').find((line) => line.includes('The '))).toContain('The spare key is with Auntie Muai next door');
});
