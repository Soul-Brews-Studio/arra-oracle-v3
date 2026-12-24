/**
 * #3466: page 1 of a relevance search can come out short of its own pool (the as-of filter takes a note away after the cut).
 * The next best notes fill it, in their order; a note that is linked to the question does not jump in from further down.
 */
import { expect, test } from 'bun:test';
import { SURFACES, control, others, putAll } from '@tests/_support/thai-words-kit.ts';

putAll({
  best: 'Cooling tip one.',
  later: { text: 'Cooling tip two.', validTime: Date.parse('2030-01-01') },
  third: 'Cooling tip three.', fourth: 'Cooling tip four.',
  linked: { text: 'Cooling tip five.', entities: ['fresh'] },
  ...others(5),
});
control.hits = [['best', 0.8], ['later', 0.7], ['third', 0.42], ['fourth', 0.415], ['linked', 0.41]]; // close: the link lifts the last over the third

test('the gap on page 1 is filled by the next best note', async () => {
  const page = async (offset: number) => (await SURFACES.http('keep room fresh', { asOf: '2026-01-01', limit: 2, offset })).ids;
  expect(await page(0)).toEqual(['best', 'third']);
  expect(await page(2)).toEqual(['linked', 'fourth']); // the link counts among the rest
  expect(await page(4)).toEqual([]);
});
